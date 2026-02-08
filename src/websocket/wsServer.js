const WebSocket = require('ws');

class WSServer {
  constructor(server) {
    this.wss = new WebSocket.Server({ server });
    this.clients = new Map(); // userId -> WebSocket connection
    this.orderBookSubscribers = new Set(); // 订阅订单簿的客户端
    this.tradeSubscribers = new Set(); // 订阅成交记录的客户端

    this.setupEventHandlers();
  }

  setupEventHandlers() {
    this.wss.on('connection', (ws, req) => {
      console.log('New WebSocket connection');

      // 处理消息
      ws.on('message', (message) => {
        try {
          const data = JSON.parse(message);
          this.handleClientMessage(ws, data);
        } catch (error) {
          console.error('Error parsing WebSocket message:', error);
          ws.send(JSON.stringify({ error: 'Invalid message format' }));
        }
      });

      // 处理断开连接
      ws.on('close', () => {
        console.log('WebSocket connection closed');
        this.removeClient(ws);
      });

      // 处理错误
      ws.on('error', (error) => {
        console.error('WebSocket error:', error);
      });
    });
  }

  handleClientMessage(ws, data) {
    const { type, userId, symbol } = data;

    switch (type) {
      case 'AUTH':
        // 认证用户，关联userId和WebSocket连接
        this.clients.set(userId, ws);
        ws.userId = userId;
        ws.send(JSON.stringify({ type: 'AUTH_SUCCESS', userId }));
        break;

      case 'SUBSCRIBE_ORDERBOOK':
        // 订阅订单簿更新
        this.orderBookSubscribers.add(ws);
        ws.send(JSON.stringify({ type: 'SUBSCRIBE_ORDERBOOK_SUCCESS', symbol }));
        break;

      case 'SUBSCRIBE_TRADES':
        // 订阅成交记录
        this.tradeSubscribers.add(ws);
        ws.send(JSON.stringify({ type: 'SUBSCRIBE_TRADES_SUCCESS', symbol }));
        break;

      case 'UNSUBSCRIBE_ORDERBOOK':
        // 取消订阅订单簿
        this.orderBookSubscribers.delete(ws);
        ws.send(JSON.stringify({ type: 'UNSUBSCRIBE_ORDERBOOK_SUCCESS', symbol }));
        break;

      case 'UNSUBSCRIBE_TRADES':
        // 取消订阅成交记录
        this.tradeSubscribers.delete(ws);
        ws.send(JSON.stringify({ type: 'UNSUBSCRIBE_TRADES_SUCCESS', symbol }));
        break;

      default:
        ws.send(JSON.stringify({ error: 'Unknown message type' }));
    }
  }

  removeClient(ws) {
    // 从所有集合中移除客户端
    if (ws.userId) {
      this.clients.delete(ws.userId);
    }
    this.orderBookSubscribers.delete(ws);
    this.tradeSubscribers.delete(ws);
  }

  // 向特定用户推送消息
  sendToUser(userId, message) {
    const ws = this.clients.get(userId);
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify(message));
      } catch (error) {
        console.error('Error sending message to user:', error);
      }
    }
  }

  // 向所有订阅订单簿的客户端推送更新
  broadcastOrderBookUpdate(orderBook) {
    const message = {
      type: 'ORDERBOOK_UPDATE',
      data: orderBook,
      timestamp: Date.now()
    };

    this.orderBookSubscribers.forEach((ws) => {
      if (ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify(message));
        } catch (error) {
          console.error('Error broadcasting orderbook update:', error);
        }
      }
    });
  }

  // 向所有订阅成交记录的客户端推送新成交
  broadcastTradeUpdate(trade) {
    const message = {
      type: 'TRADE_UPDATE',
      data: trade,
      timestamp: Date.now()
    };

    this.tradeSubscribers.forEach((ws) => {
      if (ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify(message));
        } catch (error) {
          console.error('Error broadcasting trade update:', error);
        }
      }
    });
  }

  // 推送订单状态更新
  sendOrderStatusUpdate(userId, orderId, status, quantity = null) {
    const message = {
      type: 'ORDER_STATUS_UPDATE',
      data: {
        orderId,
        status,
        quantity,
        timestamp: Date.now()
      }
    };

    this.sendToUser(userId, message);
  }

  // 推送成交结果
  sendTradeResult(buyerUserId, sellerUserId, trade) {
    const message = {
      type: 'TRADE_RESULT',
      data: trade,
      timestamp: Date.now()
    };

    this.sendToUser(buyerUserId, message);
    this.sendToUser(sellerUserId, message);
  }

  // 获取当前连接数
  getConnectionCount() {
    return this.wss.clients.size;
  }
}

module.exports = WSServer;