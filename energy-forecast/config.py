import os


#  INFLUXDB CONNECTION


INFLUXDB_URL = os.getenv("INFLUXDB_URL", "http://localhost:8086")
INFLUXDB_TOKEN = os.getenv("INFLUXDB_TOKEN", "mytoken123")
INFLUXDB_ORG = os.getenv("INFLUXDB_ORG", "myorg")
INFLUXDB_BUCKET = os.getenv("INFLUXDB_BUCKET", "mybucket")



#  CHRONOS MODEL SETTINGS
MODEL_NAME = os.getenv("MODEL_NAME", "amazon/chronos-bolt-tiny")

# How many past hours of data to feed the model as context
CONTEXT_HOURS = int(os.getenv("CONTEXT_HOURS", "2"))

# How many hours ahead to forecast
FORECAST_HOURS = int(os.getenv("FORECAST_HOURS", "6"))

LOCAL_TIMEZONE = os.getenv("LOCAL_TIMEZONE", "Asia/Dubai")

# Don't forecast until this many hours of real history exist
MIN_HISTORY_HOURS = int(os.getenv("MIN_HISTORY_HOURS", "2"))

# Minimum hours of forecast history required for accuracy
MIN_ACCURACY_HOURS = int(os.getenv("MIN_ACCURACY_HOURS", "3"))


REDIS_URL          = os.getenv("REDIS_URL", "redis://localhost:6379/0")
# Redis Time to Live (TTL) settings
# 3700 seconds (~1 hour + buffer)
REDIS_FORECAST_TTL = int(os.getenv("REDIS_FORECAST_TTL", "3700"))    # ~1 h + buffer
REDIS_ENABLED      = os.getenv("REDIS_ENABLED", "1") == "1"