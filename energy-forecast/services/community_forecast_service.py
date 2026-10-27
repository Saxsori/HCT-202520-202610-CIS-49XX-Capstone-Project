import numpy as np
import pandas as pd

from cache.redis_cache import get_json, set_json
from config import (
    LOCAL_TIMEZONE,
    MIN_HISTORY_HOURS,
    REDIS_ENABLED,
)
from services.forecast_service import (
    FORECAST_PERIODS,
    NotEnoughHistoryError,
    cache_ttl,
    influx,
    predict_many,
    prepare_hourly_history,
)

POINTS = FORECAST_PERIODS["today"]["points"]
HISTORY_HOURS = FORECAST_PERIODS["today"]["history_hours"]

# Redis key parts. The "household" slot of the key holds a fixed id.
CACHE_NAMESPACE = "community_forecast"
CACHE_ID = "all"
CACHE_BUCKET = "latest_v1:today"


# ------------------------------------------------------------
# Clean hourly history for each household
# ------------------------------------------------------------

def _household_histories(raw):
    histories = {}

    for household_id, rows in raw.groupby("household_id"):
        hourly = prepare_hourly_history(
            rows[["ds", "consumption", "generation"]]
        )

        if len(hourly) >= MIN_HISTORY_HOURS:
            histories[household_id] = hourly

    return histories




def _forecast_column(series, column):
    _, prediction = predict_many(
        [s[column].to_numpy(dtype=np.float32) for s in series],
        POINTS,
        quantile_levels=(0.5,),
    )
    return prediction


# ------------------------------------------------------------
# Total the per-household forecasts for each hour
# ------------------------------------------------------------

def aggregate_community(times, generation, consumption):
    balance = generation - consumption

    return pd.DataFrame({
        "time": times,
        "total_generation": generation.sum(axis=0),
        "total_consumption": consumption.sum(axis=0),
        "total_surplus": np.clip(balance, 0, None).sum(axis=0),
        "total_deficit": np.clip(-balance, 0, None).sum(axis=0),
    })


# ------------------------------------------------------------
# Main community forecast
# ------------------------------------------------------------

def get_community_forecast(use_cache=None):

    if use_cache is None:
        use_cache = REDIS_ENABLED

    now = pd.Timestamp.now(tz=LOCAL_TIMEZONE)
    expected_start = now.ceil("1h")

    # Read cached forecast
    if use_cache:
        cached = get_json(CACHE_NAMESPACE, CACHE_ID, CACHE_BUCKET)

        if cached:
            df = pd.DataFrame(cached)

            if not df.empty and "time" in df.columns:
                df["time"] = pd.to_datetime(df["time"])

                if df["time"].iloc[0] == expected_start and len(df) >= POINTS:
                    return df.head(POINTS).reset_index(drop=True)

    # Fetch history for every household
    raw = influx.get_recent_community_energy(HISTORY_HOURS)

    if raw.empty:
        raise NotEnoughHistoryError()

    histories = _household_histories(raw)

    if not histories:
        raise NotEnoughHistoryError(
            collected=int(raw.groupby("household_id").size().max()),
            required=MIN_HISTORY_HOURS,
        )

    # Forecast, then total per hour
    series = list(histories.values())

    result = aggregate_community(
        pd.date_range(start=expected_start, periods=POINTS, freq="1h"),
        _forecast_column(series, "generation"),
        _forecast_column(series, "consumption"),
    )

    result["household_count"] = len(series)
    result["history_hours"] = max(len(s) for s in series)

    # Cache until the next full hour
    if use_cache:
        set_json(
            CACHE_NAMESPACE,
            CACHE_ID,
            CACHE_BUCKET,
            result.to_dict(orient="records"),
            cache_ttl(now.floor("h") + pd.Timedelta(hours=1), now),
        )

    return result.reset_index(drop=True)