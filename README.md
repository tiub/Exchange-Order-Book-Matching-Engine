# 交易所订单簿匹配引擎

## 项目简介

这是一个基于Node.js和Redis的交易所订单簿匹配引擎，实现了价格优先、时间优先的撮合算法，支持实时WebSocket推送，为交易所提供核心交易功能。

## 技术栈

- **后端**：Node.js
- **存储**：Redis
- **通信**：WebSocket
- **API框架**：Express
- **测试**：Jest

## 核心功能

1. **订单簿管理**：接收、验证、存储和撤销订单
2. **撮合引擎**：价格优先、时间优先的撮合算法
3. **成交与清算**：账户资金与资产的扣减
4. **实时推送**：WebSocket实时推送成交结果和订单状态
5. **API接口**：提供完整的RESTful API

## 安装和运行

### 前提条件

- Node.js 14+
- Redis 6+

### 安装步骤

1. 克隆项目
2. 安装依赖

```bash
npm install
```

3. 配置环境变量

复制 `.env` 文件并根据实际情况修改配置：

```bash
cp .env.example .env
```

### 运行

```bash
# 开发模式
npm run dev

# 生产模式
npm start
```

服务将在 `http://localhost:3000` 启动。

## API接口

### 健康检查

- **GET** `/health` - 检查服务状态

### 订单簿

- **GET** `/api/orderbook` - 获取订单簿
  - 查询参数：`depth`（默认10）

### 成交记录

- **GET** `/api/trades` - 获取最近成交记录
  - 查询参数：`limit`（默认50）

### 订单操作

- **POST** `/api/order` - 提交订单
  - 请求体：
  ```json
  {
    "price": 10000,
    "quantity": 1,
    "side": "buy", // 或 "sell"
    "userId": "user1"
  }
  ```

- **DELETE** `/api/order/:orderId` - 撤销订单

### 账户信息

- **GET** `/api/account/:userId` - 获取账户信息

## WebSocket接口

### 连接

```
ws://localhost:3000
```

### 消息类型

1. **认证**

```json
{
  "type": "AUTH",
  "userId": "user1"
}
```

2. **订阅订单簿**

```json
{
  "type": "SUBSCRIBE_ORDERBOOK",
  "symbol": "BTC/USDT"
}
```

3. **订阅成交记录**

```json
{
  "type": "SUBSCRIBE_TRADES",
  "symbol": "BTC/USDT"
}
```

4. **接收订单簿更新**

```json
{
  "type": "ORDERBOOK_UPDATE",
  "data": {
    "symbol": "BTC/USDT",
    "buys": [...],
    "sells": [...],
    "timestamp": 1234567890
  },
  "timestamp": 1234567890
}
```

5. **接收成交记录**

```json
{
  "type": "TRADE_UPDATE",
  "data": {
    "id": "trade_123",
    "symbol": "BTC/USDT",
    "price": 10000,
    "quantity": 1,
    "buyerOrderId": "buy_order_1",
    "sellerOrderId": "sell_order_1",
    "buyerUserId": "user1",
    "sellerUserId": "user2",
    "timestamp": 1234567890
  },
  "timestamp": 1234567890
}
```

6. **接收订单状态更新**

```json
{
  "type": "ORDER_STATUS_UPDATE",
  "data": {
    "orderId": "order_123",
    "status": "filled", // 或 "partially_filled", "cancelled"
    "quantity": 1,
    "timestamp": 1234567890
  },
  "timestamp": 1234567890
}
```

7. **接收成交结果**

```json
{
  "type": "TRADE_RESULT",
  "data": {
    "id": "trade_123",
    "symbol": "BTC/USDT",
    "price": 10000,
    "quantity": 1,
    "buyerOrderId": "buy_order_1",
    "sellerOrderId": "sell_order_1",
    "buyerUserId": "user1",
    "sellerUserId": "user2",
    "timestamp": 1234567890
  },
  "timestamp": 1234567890
}
```

## 测试

```bash
npm test
```

## 项目结构

```
src/
├── config/         # 配置文件
├── clearing/       # 成交与清算模块
├── matching/       # 撮合引擎模块
├── orderbook/      # 订单簿管理模块
├── utils/          # 工具函数
├── websocket/      # WebSocket模块
└── index.js        # 主应用入口
test/               # 测试文件
```

## 注意事项

1. **Redis依赖**：项目依赖Redis作为存储，必须确保Redis服务正常运行
2. **性能优化**：在生产环境中，建议使用Redis集群和Node.js集群来提高性能
3. **安全措施**：生产环境中应添加身份认证和权限控制
4. **监控**：建议添加监控系统，监控订单簿状态、撮合性能和系统健康度

## 开发指南

### 代码风格

- 使用ES6+语法
- 遵循JavaScript Standard Style
- 函数和变量命名清晰明了

### 提交规范

- 提交信息应简洁明了，描述具体修改内容
- 遵循Conventional Commits规范

## 许可证

MIT
