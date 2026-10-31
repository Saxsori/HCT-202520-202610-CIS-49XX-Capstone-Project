
import json
import logging

import redis

from config import REDIS_URL

log = logging.getLogger(__name__)

# Creating a Redis connection pool
# used for sharing connections across requests so we don't create a new connection for each request
_pool = redis.ConnectionPool.from_url(REDIS_URL, decode_responses=True)
_client = redis.Redis(connection_pool=_pool)

# function used to generate a cache key
# a cache key is a unique identifier for a specific cached item
# used for identifying cached forecast and accuracy results
def _key(namespace: str, household: str, bucket: str) -> str:
    return f"{namespace}:{household}:{bucket}"

# function used to retrieve a JSON-serializable value 
# Get the cached value from Redis to the backend
def get_json(namespace: str, household: str, bucket: str):
    
    try:
        raw = _client.get(_key(namespace, household, bucket))
        return json.loads(raw) if raw else None
    except redis.RedisError as e:
        log.warning("Redis GET failed: %s", e)
        return None

# function used to store a JSON-serializable value 
# Write the result to Redis
def set_json(namespace: str, household: str, bucket: str, value, ttl: int):
    
    try:
        _client.setex(
            _key(namespace, household, bucket),
            ttl,
            json.dumps(value, default=str),
        )
    except redis.RedisError as e:
        log.warning("Redis SETEX failed: %s", e)

# function used to delete all cached values for a household in a namespace
def invalidate(namespace: str, household: str):
    
    try:
        pattern = f"{namespace}:{household}:*"
        
        for key in _client.scan_iter(match=pattern, count=100):
            _client.delete(key)
    except redis.RedisError as e:
        log.warning("Redis invalidate failed: %s", e)

# function used to check Redis connection health
def ping() -> bool:
    
    try:
        return _client.ping()
    except redis.RedisError:
        return False