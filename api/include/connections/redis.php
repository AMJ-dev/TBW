<?php
    // Redis is used as a cache and for rate limiting, but it must not prevent
    // database-backed API routes from booting when the cache service is down.
    $redis = null;

    try {
        $connection = new Redis();
        if (!$connection->connect($redis_ip, $redis_port, 2.5)) {
            throw new RuntimeException('Redis connection was not established.');
        }
        if (!$connection->auth($redis_password)) {
            throw new RuntimeException('Redis authentication failed.');
        }
        $redis = $connection;
    } catch (Throwable $e) {
        error_log('Redis connection unavailable; continuing without cache: ' . $e->getMessage());
    }
