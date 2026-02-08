const redisClient = require('../utils/redis');

class Clearing {
  constructor() {
    this.accountsKey = 'accounts';
  }

  async processTrade(trade) {
    const { buyerUserId, sellerUserId, price, quantity, symbol } = trade;
    const asset = symbol.split('/')[0]; // 如 BTC/USDT 中的 BTC
    const currency = symbol.split('/')[1]; // 如 BTC/USDT 中的 USDT
    const totalAmount = price * quantity;

    try {
      // 开始原子操作
      const client = redisClient.getClient();
      // 由于使用hget，不需要watch具体的field，只需要watch hash key
      await client.watch(this.accountsKey);

      // 获取买卖双方账户信息
      const buyerAccountStr = await client.hget(this.accountsKey, buyerUserId);
      const sellerAccountStr = await client.hget(this.accountsKey, sellerUserId);

      let buyerAccount = buyerAccountStr ? JSON.parse(buyerAccountStr) : this.createDefaultAccount(buyerUserId);
      let sellerAccount = sellerAccountStr ? JSON.parse(sellerAccountStr) : this.createDefaultAccount(sellerUserId);

      // 检查买家资金是否充足
      if (buyerAccount.balances[currency] < totalAmount) {
        throw new Error('Insufficient funds for buyer');
      }

      // 检查卖家资产是否充足
      if (sellerAccount.balances[asset] < quantity) {
        throw new Error('Insufficient assets for seller');
      }

      // 执行清算操作
      await client.multi()
        // 扣减买家资金
        .hset(this.accountsKey, buyerUserId, JSON.stringify({
          ...buyerAccount,
          balances: {
            ...buyerAccount.balances,
            [currency]: buyerAccount.balances[currency] - totalAmount,
            [asset]: (buyerAccount.balances[asset] || 0) + quantity
          }
        }))
        // 扣减卖家资产，增加资金
        .hset(this.accountsKey, sellerUserId, JSON.stringify({
          ...sellerAccount,
          balances: {
            ...sellerAccount.balances,
            [currency]: (sellerAccount.balances[currency] || 0) + totalAmount,
            [asset]: sellerAccount.balances[asset] - quantity
          }
        }))
        .exec();

      return {
        success: true,
        message: 'Trade cleared successfully'
      };
    } catch (error) {
      console.error('Clearing error:', error);
      throw error;
    }
  }

  createDefaultAccount(userId) {
    return {
      userId,
      balances: {
        USDT: 100000, // 默认给10万USDT测试资金
        BTC: 10 // 默认给10个BTC测试资产
      },
      created_at: Date.now()
    };
  }

  async getAccount(userId) {
    const client = redisClient.getClient();
    const accountStr = await client.hget(this.accountsKey, userId);
    return accountStr ? JSON.parse(accountStr) : this.createDefaultAccount(userId);
  }

  async updateOrderStatus(orderId, status) {
    const client = redisClient.getClient();
    // 这里简化处理，实际应该从订单簿中获取订单并更新状态
    // 由于订单状态在撮合引擎中已经处理，这里主要是作为补充
    console.log(`Updating order ${orderId} status to ${status}`);
  }

  async batchProcessTrades(trades) {
    const results = [];

    for (const trade of trades) {
      try {
        const result = await this.processTrade(trade);
        results.push({ tradeId: trade.id, ...result });
      } catch (error) {
        results.push({ tradeId: trade.id, success: false, error: error.message });
      }
    }

    return results;
  }
}

module.exports = new Clearing();