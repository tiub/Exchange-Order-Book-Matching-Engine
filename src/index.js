require('dotenv').config();
const express = require('express');
const http = require('http');
const redisClient = require('./utils/redis');
const MatchingEngine = require('./matching/matchingEngine');
const Clearing = require('./clearing/clearing');
const WSServer = require('./websocket/wsServer');
const OrderBook = require('./orderbook/orderbook');

const app = express();
const server = http.createServer(app);
const wsServer = new WSServer(server);

const PORT = process.env.PORT || 3000;
const matchingEngine = new MatchingEngine();
const orderBook = new OrderBook();

app.use(express.json());
app.use(express.static('public'));

// 健康检查
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: Date.now() });
});

// 获取订单簿
app.get('/api/orderbook', async (req, res) => {
  try {
    const depth = parseInt(req.query.depth) || 10;
    const orderBookData = await orderBook.getOrderBook(depth);
    res.json(orderBookData);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 获取最近成交记录
app.get('/api/trades', async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 50;
    const page = parseInt(req.query.page) || 1;
    const offset = (page - 1) * limit;
    
    // 获取所有成交记录
    const allTrades = await matchingEngine.getRecentTrades(10000);
    // 计算总成交量，确保每个trade.quantity都是数字
    const totalVolume = allTrades.reduce((sum, trade) => {
        const quantity = typeof trade.quantity === 'number' ? trade.quantity : 0;
        return sum + quantity;
    }, 0);
    // 计算总页数
    const totalPages = Math.ceil(allTrades.length / limit);
    // 分页获取成交记录
    const paginatedTrades = allTrades.slice(offset, offset + limit);
    
    res.json({
      success: true,
      data: {
        trades: paginatedTrades,
        pagination: {
          total: allTrades.length,
          page,
          limit,
          totalPages
        },
        totalVolume
      }
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 提交订单
app.post('/api/order', async (req, res) => {
  try {
    const order = req.body;
    // 生成订单ID和时间戳
    order.id = order.id || `order_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    order.timestamp = order.timestamp || Date.now();
    order.status = order.status || 'pending';

    // 处理新订单
    const { matched, trades } = await matchingEngine.processNewOrder(order);

    // 处理成交
    if (trades && trades.length > 0) {
      for (const trade of trades) {
        try {
          // 执行清算
          await Clearing.processTrade(trade);
          // 推送成交结果
          wsServer.sendTradeResult(trade.buyerUserId, trade.sellerUserId, trade);
          wsServer.broadcastTradeUpdate(trade);
        } catch (error) {
          console.error('清算失败:', error.message);
          // 即使清算失败，也要推送成交记录，以便前端显示
          wsServer.broadcastTradeUpdate(trade);
        }
      }
    }

    // 推送订单状态更新
    wsServer.sendOrderStatusUpdate(order.userId, order.id, order.status);
    // 广播订单簿更新
    const updatedOrderBook = await orderBook.getOrderBook();
    wsServer.broadcastOrderBookUpdate(updatedOrderBook);

    res.json({ success: true, orderId: order.id, matched, trades });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

// 撤销订单
app.delete('/api/order/:orderId', async (req, res) => {
  try {
    const { orderId } = req.params;
    const result = await orderBook.cancelOrder(orderId);
    
    // 推送订单状态更新
    const order = await orderBook.getOrder(orderId);
    if (order) {
      wsServer.sendOrderStatusUpdate(order.userId, orderId, 'cancelled');
    }
    
    // 广播订单簿更新
    const updatedOrderBook = await orderBook.getOrderBook();
    wsServer.broadcastOrderBookUpdate(updatedOrderBook);

    res.json(result);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

// 批量提交订单
app.post('/api/orders/batch', async (req, res) => {
  try {
    const orders = req.body.orders;
    if (!Array.isArray(orders)) {
      return res.status(400).json({ error: 'Orders must be an array' });
    }

    const results = [];

    // 第一步：将所有订单添加到订单簿
    for (const order of orders) {
      try {
        // 生成订单ID和时间戳
        order.id = order.id || `order_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        order.timestamp = order.timestamp || Date.now();
        order.status = order.status || 'pending';

        // 添加订单到订单簿
        await orderBook.addOrder(order);
        results.push({ success: true, orderId: order.id });
      } catch (error) {
        results.push({ success: false, error: error.message });
      }
    }

    // 第二步：进行一次完整的撮合
    const { matched, trades } = await matchingEngine.matchOrders();

    // 第三步：处理所有成交
    if (trades && trades.length > 0) {
      for (const trade of trades) {
        try {
          // 执行清算
          await Clearing.processTrade(trade);
          // 推送成交结果
          wsServer.sendTradeResult(trade.buyerUserId, trade.sellerUserId, trade);
          wsServer.broadcastTradeUpdate(trade);
        } catch (error) {
          console.error('清算失败:', error.message);
          // 即使清算失败，也要推送成交记录
          wsServer.broadcastTradeUpdate(trade);
        }
      }
    }

    // 推送订单状态更新
    for (const order of orders) {
      wsServer.sendOrderStatusUpdate(order.userId, order.id, order.status);
    }

    // 广播订单簿更新
    const updatedOrderBook = await orderBook.getOrderBook();
    wsServer.broadcastOrderBookUpdate(updatedOrderBook);

    res.json({ success: true, results, trades });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

// 获取账户信息
app.get('/api/account/:userId', async (req, res) => {
  try {
    const { userId } = req.params;
    const account = await Clearing.getAccount(userId);
    res.json(account);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 获取所有订单（支持筛选和分页）
app.get('/api/orders', async (req, res) => {
  try {
    const { userId, side, orderId, startTime, endTime, page = 1, limit = 20 } = req.query;
    const pageNum = parseInt(page);
    const limitNum = parseInt(limit);

    // 获取所有订单
    let orders = await orderBook.getAllOrders();

    // 筛选
    if (userId) {
      orders = orders.filter(order => order.userId === userId);
    }

    if (side) {
      orders = orders.filter(order => order.side === side);
    }

    if (orderId) {
      orders = orders.filter(order => order.id.includes(orderId));
    }

    if (startTime) {
      const startTimestamp = parseInt(startTime);
      orders = orders.filter(order => order.timestamp >= startTimestamp);
    }

    if (endTime) {
      const endTimestamp = parseInt(endTime);
      orders = orders.filter(order => order.timestamp <= endTimestamp);
    }

    // 排序（按时间倒序）
    orders.sort((a, b) => b.timestamp - a.timestamp);

    // 分页
    const startIndex = (pageNum - 1) * limitNum;
    const endIndex = startIndex + limitNum;
    const paginatedOrders = orders.slice(startIndex, endIndex);

    res.json({
      success: true,
      data: {
        orders: paginatedOrders,
        pagination: {
          total: orders.length,
          page: pageNum,
          limit: limitNum,
          totalPages: Math.ceil(orders.length / limitNum)
        }
      }
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 启动服务器
async function startServer() {
  try {
    // 连接Redis
    await redisClient.connect();
    console.log('Redis connected successfully');

    // 启动HTTP服务器
    server.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
      console.log(`WebSocket server started`);
      console.log(`Matching engine initialized`);
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

// 优雅关闭
process.on('SIGINT', async () => {
  console.log('Shutting down server...');
  await redisClient.disconnect();
  server.close(() => {
    console.log('Server stopped');
    process.exit(0);
  });
});

// 启动服务器
startServer();