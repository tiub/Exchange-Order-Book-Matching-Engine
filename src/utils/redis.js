const Redis = require('ioredis');
const redisConfig = require('../config/redis');

class RedisClient {
  constructor() {
    this.client = null;
  }

  async connect() {
    try {
      this.client = new Redis(redisConfig);
      await this.client.ping();
      console.log('Redis connected successfully');
    } catch (error) {
      console.error('Redis connection error:', error);
      throw error;
    }
  }

  async disconnect() {
    if (this.client) {
      await this.client.disconnect();
      console.log('Redis disconnected');
    }
  }

  getClient() {
    if (!this.client) {
      throw new Error('Redis client not connected');
    }
    return this.client;
  }
}

module.exports = new RedisClient();