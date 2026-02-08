const OrderBook = require('../orderbook/orderbook');
const redisClient = require('../utils/redis');

class MatchingEngine {
  constructor(symbol = 'BTC/USDT') {
    this.symbol = symbol;
    this.orderBook = new OrderBook(symbol);
    this.tradesKey = `trades:${symbol}`;
  }

  async matchOrders() {
    const trades = [];
    let matched = false;

    try {
      while (true) {
        // 获取最佳买单和最佳卖单
        const bestBuy = await this.getBestOrder('buy');
        const bestSell = await this.getBestOrder('sell');

        // 检查是否有可撮合的订单
        if (!bestBuy || !bestSell) {
          break;
        }

        // 检查价格是否匹配（买价 >= 卖价）
        if (bestBuy.price < bestSell.price) {
          break;
        }

        // 计算可成交数量
        const matchQuantity = Math.min(bestBuy.quantity, bestSell.quantity);
        const matchPrice = bestSell.price; // 使用卖单价格作为成交价格

        // 生成成交记录
        const trade = {
          id: `trade_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
          symbol: this.symbol,
          price: matchPrice,
          quantity: matchQuantity,
          buyerOrderId: bestBuy.id,
          sellerOrderId: bestSell.id,
          buyerUserId: bestBuy.userId,
          sellerUserId: bestSell.userId,
          timestamp: Date.now()
        };

        trades.push(trade);
        matched = true;

        // 更新订单数量
        console.log('更新订单数量:', {
          bestBuy: {
            id: bestBuy.id,
            quantity: bestBuy.quantity,
            matchQuantity
          },
          bestSell: {
            id: bestSell.id,
            quantity: bestSell.quantity,
            matchQuantity
          }
        });

        if (bestBuy.quantity > matchQuantity) {
          // 买单部分成交
          console.log('买单部分成交，更新数量');
          await this.updateOrderQuantity(bestBuy.id, bestBuy.quantity - matchQuantity);
        } else {
          // 买单完全成交，从订单簿中移除
          console.log('买单完全成交，从订单簿中移除');
          try {
            // 使用orderBook的cancelOrder方法
            await this.orderBook.cancelOrder(bestBuy.id);
            console.log('买单已从订单簿中移除');
          } catch (error) {
            console.error('移除买单失败:', error);
            // 尝试使用updateOrderBook方法重新加载订单簿
            console.log('尝试重新加载订单簿');
          }
        }

        if (bestSell.quantity > matchQuantity) {
          // 卖单部分成交
          console.log('卖单部分成交，更新数量');
          await this.updateOrderQuantity(bestSell.id, bestSell.quantity - matchQuantity);
        } else {
          // 卖单完全成交，从订单簿中移除
          console.log('卖单完全成交，从订单簿中移除');
          try {
            // 使用orderBook的cancelOrder方法
            await this.orderBook.cancelOrder(bestSell.id);
            console.log('卖单已从订单簿中移除');
          } catch (error) {
            console.error('移除卖单失败:', error);
            // 尝试使用updateOrderBook方法重新加载订单簿
            console.log('尝试重新加载订单簿');
          }
        }

        // 存储成交记录
        await this.saveTrade(trade);
      }

      return { matched, trades };
    } catch (error) {
      console.error('Matching error:', error);
      throw error;
    }
  }

  async getBestOrder(side) {
    const client = redisClient.getClient();
    const ordersKey = side === 'buy' ? this.orderBook.buyOrdersKey : this.orderBook.sellOrdersKey;

    // 获取最佳订单（第一个元素）
    const bestOrderMember = await client.zrange(ordersKey, 0, 0);
    if (bestOrderMember.length === 0) {
      return null;
    }

    const [price, timestamp, orderId] = bestOrderMember[0].split(':');
    return await this.orderBook.getOrder(orderId);
  }

  async updateOrderQuantity(orderId, newQuantity) {
    const client = redisClient.getClient();
    const order = await this.orderBook.getOrder(orderId);

    if (!order) {
      throw new Error('Order not found');
    }

    // 更新订单数量
    order.quantity = newQuantity;
    order.status = 'partially_filled';

    // 保存更新后的订单
    await client.hset(this.orderBook.orderDetailsKey, orderId, JSON.stringify(order));

    return order;
  }

  async saveTrade(trade) {
    const client = redisClient.getClient();
    // 存储成交记录，按时间倒序排序
    await client.zadd(this.tradesKey, -trade.timestamp, JSON.stringify(trade));
    // 保留最近10000条成交记录
    await client.zremrangebyrank(this.tradesKey, 10000, -1);
  }

  async getRecentTrades(limit = 50) {
    const client = redisClient.getClient();
    const trades = await client.zrange(this.tradesKey, 0, limit - 1);
    return trades.map(trade => JSON.parse(trade));
  }

  async processNewOrder(order) {
    // 添加订单到订单簿
    await this.orderBook.addOrder(order);
    // 尝试撮合
    return await this.matchOrders();
  }
}

module.exports = MatchingEngine;