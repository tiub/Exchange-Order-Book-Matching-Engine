1. 下载Redis
 [Redis Releases](https://github.com/MicrosoftArchive/redis/releases)

2. 安装Redis服务

```shell
redis-server.exe --service-install redis.windows.conf --loglevel verbose
```

3. 启动Redis服务

```shell
redis-server.exe --service-start
```

4. 验证Redis服务是否启动

```shell
redis-cli.exe -h localhost -p 6379 -a "123456" ping

PONG
```


