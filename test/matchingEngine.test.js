const redisClient = require('../src/utils/redis');
const MatchingEngine = require('../src/matching/matchingEngine');

describe('MatchingEngine', () => {
  let matchingEngine;

  beforeAll(async () => {
    await redisClient.connect();
    matchingEngine = new MatchingEngine('BTC/USDT');
  });

  afterAll(async () => {
    await redisClient.disconnect();
  });

  beforeEach(async () => {
    // 清空测试数据
    const client = redisClient.getClient();
    await client.del('orderbook:BTC/USDT:buys');
    await client.del('orderbook:BTC/USDT:sells');
    await client.del('orderbook:BTC/USDT:orders');
    await client.del('trades:BTC/USDT');
  });

  test('should match a buy order with a sell order', async () => {
    // 添加卖单
    await matchingEngine.orderBook.addOrder({
      id: 'sell_order_1',
      price: 10000,
      quantity: 1,
      side: 'sell',
      userId: 'user2',
      timestamp: Date.now() - 1000
    });

    // 添加买单
    const buyOrder = {
      id: 'buy_order_1',
      price: 10000,
      quantity: 1,
      side: 'buy',
      userId: 'user1',
      timestamp: Date.now()
    };

    const result = await matchingEngine.processNewOrder(buyOrder);
    expect(result.matched).toBe(true);
    expect(result.trades.length).toBe(1);

    const trade = result.trades[0];
    expect(trade.price).toBe(10000);
    expect(trade.quantity).toBe(1);
    expect(trade.buyerOrderId).toBe('buy_order_1');
    expect(trade.sellerOrderId).toBe('sell_order_1');
    expect(trade.buyerUserId).toBe('user1');
    expect(trade.sellerUserId).toBe('user2');
  });

  test('should handle partial fill', async () => {
    // 添加卖单
    await matchingEngine.orderBook.addOrder({
      id: 'sell_order_2',
      price: 10000,
      quantity: 2,
      side: 'sell',
      userId: 'user2',
      timestamp: Date.now() - 1000
    });

    // 添加买单（数量小于卖单）
    const buyOrder = {
      id: 'buy_order_2',
      price: 10000,
      quantity: 1,
      side: 'buy',
      userId: 'user1',
      timestamp: Date.now()
    };

    const result = await matchingEngine.processNewOrder(buyOrder);
    expect(result.matched).toBe(true);
    expect(result.trades.length).toBe(1);

    const trade = result.trades[0];
    expect(trade.quantity).toBe(1);

    // 检查卖单是否部分成交
    const remainingSellOrder = await matchingEngine.orderBook.getOrder('sell_order_2');
    expect(remainingSellOrder).not.toBeNull();
    expect(remainingSellOrder.quantity).toBe(1);
    expect(remainingSellOrder.status).toBe('partially_filled');
  });

  test('should not match if prices do not overlap', async () => {
    // 添加卖单
    await matchingEngine.orderBook.addOrder({
      id: 'sell_order_3',
      price: 10100,
      quantity: 1,
      side: 'sell',
      userId: 'user2',
      timestamp: Date.now() - 1000
    });

    // 添加买单（价格低于卖单）
    const buyOrder = {
      id: 'buy_order_3',
      price: 9900,
      quantity: 1,
      side: 'buy',
      userId: 'user1',
      timestamp: Date.now()
    };

    const result = await matchingEngine.processNewOrder(buyOrder);
    expect(result.matched).toBe(false);
    expect(result.trades.length).toBe(0);

    // 检查订单是否仍在订单簿中
    const savedBuyOrder = await matchingEngine.orderBook.getOrder('buy_order_3');
    const savedSellOrder = await matchingEngine.orderBook.getOrder('sell_order_3');
    expect(savedBuyOrder).not.toBeNull();
    expect(savedSellOrder).not.toBeNull();
  });

  test('should match orders by price priority', async () => {
    // 添加两个卖单，价格不同
    await matchingEngine.orderBook.addOrder({
      id: 'sell_order_4',
      price: 10100,
      quantity: 1,
      side: 'sell',
      userId: 'user3',
      timestamp: Date.now() - 2000
    });

    await matchingEngine.orderBook.addOrder({
      id: 'sell_order_5',
      price: 10000, // 更低的价格，应该优先匹配
      quantity: 1,
      side: 'sell',
      userId: 'user2',
      timestamp: Date.now() - 1000
    });

    // 添加买单
    const buyOrder = {
      id: 'buy_order_4',
      price: 10100,
      quantity: 1,
      side: 'buy',
      userId: 'user1',
      timestamp: Date.now()
    };

    const result = await matchingEngine.processNewOrder(buyOrder);
    expect(result.matched).toBe(true);
    expect(result.trades.length).toBe(1);

    const trade = result.trades[0];
    expect(trade.sellerOrderId).toBe('sell_order_5'); // 应该匹配价格更低的卖单
  });

  test('should match orders by time priority', async () => {
    // 添加两个卖单，价格相同
    await matchingEngine.orderBook.addOrder({
      id: 'sell_order_6',
      price: 10000,
      quantity: 1,
      side: 'sell',
      userId: 'user2',
      timestamp: Date.now() - 2000 // 更早的时间
    });

    await matchingEngine.orderBook.addOrder({
      id: 'sell_order_7',
      price: 10000,
      quantity: 1,
      side: 'sell',
      userId: 'user3',
      timestamp: Date.now() - 1000 // 更晚的时间
    });

    // 添加买单
    const buyOrder = {
      id: 'buy_order_5',
      price: 10000,
      quantity: 1,
      side: 'buy',
      userId: 'user1',
      timestamp: Date.now()
    };

    const result = await matchingEngine.processNewOrder(buyOrder);
    expect(result.matched).toBe(true);
    expect(result.trades.length).toBe(1);

    const trade = result.trades[0];
    expect(trade.sellerOrderId).toBe('sell_order_6'); // 应该匹配更早的卖单
  });
});