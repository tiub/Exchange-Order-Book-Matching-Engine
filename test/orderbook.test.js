const redisClient = require('../src/utils/redis');
const OrderBook = require('../src/orderbook/orderbook');

describe('OrderBook', () => {
  let orderBook;

  beforeAll(async () => {
    await redisClient.connect();
    orderBook = new OrderBook('BTC/USDT');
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
  });

  test('should add a buy order', async () => {
    const order = {
      id: 'test_order_1',
      price: 10000,
      quantity: 1,
      side: 'buy',
      userId: 'user1',
      timestamp: Date.now()
    };

    const result = await orderBook.addOrder(order);
    expect(result.success).toBe(true);
    expect(result.orderId).toBe('test_order_1');

    const savedOrder = await orderBook.getOrder('test_order_1');
    expect(savedOrder).toEqual(order);
  });

  test('should add a sell order', async () => {
    const order = {
      id: 'test_order_2',
      price: 10100,
      quantity: 1,
      side: 'sell',
      userId: 'user2',
      timestamp: Date.now()
    };

    const result = await orderBook.addOrder(order);
    expect(result.success).toBe(true);
    expect(result.orderId).toBe('test_order_2');

    const savedOrder = await orderBook.getOrder('test_order_2');
    expect(savedOrder).toEqual(order);
  });

  test('should cancel an order', async () => {
    const order = {
      id: 'test_order_3',
      price: 10000,
      quantity: 1,
      side: 'buy',
      userId: 'user1',
      timestamp: Date.now()
    };

    await orderBook.addOrder(order);
    const cancelResult = await orderBook.cancelOrder('test_order_3');
    expect(cancelResult.success).toBe(true);
    expect(cancelResult.orderId).toBe('test_order_3');

    const savedOrder = await orderBook.getOrder('test_order_3');
    expect(savedOrder).toBeNull();
  });

  test('should get order book with depth', async () => {
    // 添加多个买单
    await orderBook.addOrder({
      id: 'buy1',
      price: 10000,
      quantity: 1,
      side: 'buy',
      userId: 'user1',
      timestamp: Date.now() - 2000
    });

    await orderBook.addOrder({
      id: 'buy2',
      price: 9900,
      quantity: 1,
      side: 'buy',
      userId: 'user2',
      timestamp: Date.now() - 1000
    });

    // 添加多个卖单
    await orderBook.addOrder({
      id: 'sell1',
      price: 10100,
      quantity: 1,
      side: 'sell',
      userId: 'user3',
      timestamp: Date.now() - 2000
    });

    await orderBook.addOrder({
      id: 'sell2',
      price: 10200,
      quantity: 1,
      side: 'sell',
      userId: 'user4',
      timestamp: Date.now() - 1000
    });

    const orderBookData = await orderBook.getOrderBook(2);
    expect(orderBookData.symbol).toBe('BTC/USDT');
    expect(orderBookData.buys.length).toBe(2);
    expect(orderBookData.sells.length).toBe(2);
    // 验证买单按价格从高到低排序
    expect(orderBookData.buys[0].price).toBeGreaterThanOrEqual(orderBookData.buys[1].price);
    // 验证卖单按价格从低到高排序
    expect(orderBookData.sells[0].price).toBeLessThanOrEqual(orderBookData.sells[1].price);
  });

  test('should validate order', () => {
    const validOrder = {
      id: 'valid_order',
      price: 10000,
      quantity: 1,
      side: 'buy',
      userId: 'user1',
      timestamp: Date.now()
    };

    const invalidOrder = {
      id: 'invalid_order',
      price: -10000, // 无效价格
      quantity: 1,
      side: 'buy',
      userId: 'user1',
      timestamp: Date.now()
    };

    expect(orderBook.validateOrder(validOrder)).toBe(true);
    expect(orderBook.validateOrder(invalidOrder)).toBe(false);
  });

  test('should generate order id', () => {
    const orderId = orderBook.generateOrderId();
    expect(typeof orderId).toBe('string');
    expect(orderId.startsWith('order_')).toBe(true);
  });
});