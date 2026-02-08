const redisClient = require('../utils/redis');

class OrderBook {
  constructor(symbol = 'BTC/USDT') {
    this.symbol = symbol;
    this.buyOrdersKey = `orderbook:${symbol}:buys`;
    this.sellOrdersKey = `orderbook:${symbol}:sells`;
    this.orderDetailsKey = `orderbook:${symbol}:orders`;
  }

  async addOrder(order) {
    const { id, price, quantity, side, userId, timestamp } = order;

    // 验证订单
    if (!this.validateOrder(order)) {
      throw new Error('Invalid order');
    }

    const client = redisClient.getClient();

    // 存储订单详情
    await client.hset(this.orderDetailsKey, id, JSON.stringify(order));

    // 根据订单方向存储到对应队列
    if (side === 'buy') {
      // 买单按价格从高到低排序（价格优先），同一价格按时间从早到晚排序（时间优先）
      await client.zadd(this.buyOrdersKey, -price, `${price}:${timestamp}:${id}`);
    } else if (side === 'sell') {
      // 卖单按价格从低到高排序（价格优先），同一价格按时间从早到晚排序（时间优先）
      await client.zadd(this.sellOrdersKey, price, `${price}:${timestamp}:${id}`);
    }

    return { success: true, orderId: id };
  }

  async cancelOrder(orderId) {
    const client = redisClient.getClient();

    // 获取订单详情
    const orderStr = await client.hget(this.orderDetailsKey, orderId);
    if (!orderStr) {
      throw new Error('Order not found');
    }

    const order = JSON.parse(orderStr);
    const { price, timestamp, side } = order;

    // 从对应队列中移除
    const key = side === 'buy' ? this.buyOrdersKey : this.sellOrdersKey;
    const score = side === 'buy' ? -price : price;
    const member = `${price}:${timestamp}:${orderId}`;

    await client.zrem(key, member);
    await client.hdel(this.orderDetailsKey, orderId);

    return { success: true, orderId };
  }

  async getOrder(orderId) {
    const client = redisClient.getClient();
    const orderStr = await client.hget(this.orderDetailsKey, orderId);
    return orderStr ? JSON.parse(orderStr) : null;
  }

  async getOrderBook(depth = 10) {
    const client = redisClient.getClient();

    // 获取买单（价格从高到低）
    const buyOrders = await client.zrange(this.buyOrdersKey, 0, depth - 1);
    const buys = await Promise.all(
      buyOrders.map(async (member) => {
        const [price, timestamp, orderId] = member.split(':');
        const orderStr = await client.hget(this.orderDetailsKey, orderId);
        return orderStr ? JSON.parse(orderStr) : null;
      })
    );

    // 获取卖单（价格从低到高）
    const sellOrders = await client.zrange(this.sellOrdersKey, 0, depth - 1);
    const sells = await Promise.all(
      sellOrders.map(async (member) => {
        const [price, timestamp, orderId] = member.split(':');
        const orderStr = await client.hget(this.orderDetailsKey, orderId);
        return orderStr ? JSON.parse(orderStr) : null;
      })
    );

    return {
      symbol: this.symbol,
      buys: buys.filter(Boolean),
      sells: sells.filter(Boolean),
      timestamp: Date.now()
    };
  }

  async getAllOrders() {
    const client = redisClient.getClient();
    const orders = [];

    // 获取所有买单
    const buyOrders = await client.zrange(this.buyOrdersKey, 0, -1);
    for (const member of buyOrders) {
      const [price, timestamp, orderId] = member.split(':');
      const orderStr = await client.hget(this.orderDetailsKey, orderId);
      if (orderStr) {
        const order = JSON.parse(orderStr);
        // 确保订单数量大于0
        if (order.quantity > 0) {
          orders.push(order);
        }
      }
    }

    // 获取所有卖单
    const sellOrders = await client.zrange(this.sellOrdersKey, 0, -1);
    for (const member of sellOrders) {
      const [price, timestamp, orderId] = member.split(':');
      const orderStr = await client.hget(this.orderDetailsKey, orderId);
      if (orderStr) {
        const order = JSON.parse(orderStr);
        // 确保订单数量大于0
        if (order.quantity > 0) {
          orders.push(order);
        }
      }
    }

    return orders;
  }

  async getOrdersByUserId(userId) {
    const allOrders = await this.getAllOrders();
    return allOrders.filter(order => order.userId === userId);
  }

  validateOrder(order) {
    const { id, price, quantity, side, userId } = order;
    const minQuantity = 0.001;
    return (
      id &&
      typeof price === 'number' && price > 0 &&
      typeof quantity === 'number' && quantity >= minQuantity &&
      (side === 'buy' || side === 'sell') &&
      userId
    );
  }

  generateOrderId() {
    return `order_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }
}

module.exports = OrderBook;