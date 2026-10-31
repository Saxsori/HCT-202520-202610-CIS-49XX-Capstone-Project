import numpy as np
import pandas as pd
import torch


from cache.redis_cache import get_json, set_json
from core.model import pipeline
from influxdb.client import InfluxDBService
from config import (
    CONTEXT_HOURS,
    LOCAL_TIMEZONE,
    REDIS_FORECAST_TTL,
    REDIS_ENABLED,
)

influx = InfluxDBService()

# Bumped from v5 so old cached (flat) forecasts are not served.
FORECAST_CACHE_KEY = "latest_v7"

# Forecast settings
FORECAST_PERIODS = {
    "today": {
        "points": 6,
        "frequency": "1h",
        "history_hours": 72,
    },
    "7days": {
        "points": 7,
        "frequency": "1D",
        "history_hours": 60 * 24,
    },
    "14days": {
        "points": 14,
        "frequency": "1D",
        "history_hours": 60 * 24,
    },
    "30days": {
        "points": 30,
        "frequency": "1D",
        "history_hours": 60 * 24,
    },
}

DAILY_FORECAST_POINTS = 30

# Minimum hourly readings needed before a daily forecast is attempted.
MIN_HISTORY_HOURS = 12

# Hours of history needed before each period counts as a full forecast.
# Below this, the forecast is labelled "initial".
FULL_FORECAST_HOURS = {
    "7days": 7 * 24,
    "14days": 14 * 24,
    "30days": 30 * 24,
}

# Number of hours held out when measuring accuracy for daily forecasts.
BACKTEST_HOURS = 24

# Series forecast per model call (keeps memory use bounded).
BATCH_SIZE = 2


# ------------------------------------------------------------
# Format duration
# ------------------------------------------------------------

def format_time(hours):
    hours = max(0, float(hours))
    total_minutes = round(hours * 60)

    if total_minutes < 60:
        return f"{total_minutes} min"

    whole_hours = total_minutes // 60
    minutes = total_minutes % 60

    if minutes == 0:
        return f"{whole_hours} hr"

    return f"{whole_hours} hr {minutes} min"


# ------------------------------------------------------------
# Error for missing energy data
# ------------------------------------------------------------

class NotEnoughHistoryError(Exception):
    def __init__(self, collected=0, required=0):
        self.hours_collected = collected
        self.hours_required = required
        self.hours_remaining = max(0, required - collected)

        if required == 0:
            message = "No energy readings are available yet."
        else:
            message = (
                f"Not enough data: {format_time(collected)} / "
                f"{format_time(required)} required"
            )

        super().__init__(message)


# ------------------------------------------------------------
# Prepare historical data
# ------------------------------------------------------------

def _prepare_data(data):
    data = data.copy()

    if data.empty:
        return data

    data["ds"] = pd.to_datetime(data["ds"], utc=True)
    data["ds"] = data["ds"].dt.tz_convert(LOCAL_TIMEZONE)

    return (
        data.sort_values("ds")
        .drop_duplicates("ds")
        .reset_index(drop=True)
    )


# ------------------------------------------------------------
# Make sure the history is a clean hourly series
# ------------------------------------------------------------

def _to_hourly(data):
    hourly = (
        data.set_index("ds")[["consumption", "generation"]]
        .resample("1h")
        .sum(min_count=1)
    )

    # Fill short gaps (up to 3 hours); anything left becomes 0.
    hourly = hourly.interpolate(limit=3, limit_direction="both").fillna(0)

    return hourly.reset_index()


def prepare_hourly_history(data):
    """Raw rows (ds, consumption, generation) -> clean hourly series."""
    data = _prepare_data(data)

    if data.empty:
        return data

    return _to_hourly(data)


# ------------------------------------------------------------
# Seconds a cached forecast stays valid
# ------------------------------------------------------------

def cache_ttl(expiry, now):
    """TTL in seconds until `expiry`, capped at REDIS_FORECAST_TTL."""
    seconds_until_expiry = int((expiry - now).total_seconds())
    return min(REDIS_FORECAST_TTL, max(seconds_until_expiry, 1))


# ------------------------------------------------------------
# Run the model on one or many series (shared by every forecast)
# ------------------------------------------------------------

def predict_many(
    histories,
    points,
    quantile_levels=(0.1, 0.5, 0.9),
    batch_size=BATCH_SIZE,
):
    """
    Forecast a list of series, `batch_size` per model call.

    Returns (quantiles, prediction), both clipped at 0:
      quantiles: (series, points, len(quantile_levels))
      prediction: (series, points)
    """
    quantile_chunks = []
    prediction_chunks = []

    for start in range(0, len(histories), batch_size):
        batch = [
            torch.tensor(
                np.asarray(history, dtype=np.float32),
                dtype=torch.float32,
            )
            for history in histories[start:start + batch_size]
        ]

        quantiles, prediction = pipeline.predict_quantiles(
            inputs=batch,
            prediction_length=points,
            quantile_levels=list(quantile_levels),
        )

        quantile_chunks.append(quantiles.detach().cpu().numpy())
        prediction_chunks.append(prediction.detach().cpu().numpy())

    return (
        np.concatenate(quantile_chunks, axis=0).clip(0),
        np.concatenate(prediction_chunks, axis=0).clip(0),
    )


# ------------------------------------------------------------
# Generate a forecast for one energy column
# ------------------------------------------------------------

def _forecast(data, column, points, frequency, start_time=None):
    quantiles, prediction = predict_many(
        [data[column].to_numpy(dtype=np.float32)],
        points,
    )

    if start_time is None:
        start_time = pd.Timestamp.now(
            tz=LOCAL_TIMEZONE
        ).ceil(frequency)

    forecast_times = pd.date_range(
        start=start_time,
        periods=points,
        freq=frequency,
    )

    return pd.DataFrame({
        "time": forecast_times,
        "prediction": prediction[0],
        "lower": quantiles[0, :, 0],
        "upper": quantiles[0, :, 2],
    })


# ------------------------------------------------------------
# Forecast hourly, then sum into daily totals
# ------------------------------------------------------------

def _daily_from_hourly(data, column, days, first_day):
    """
    Forecast hour by hour from the last reading, then sum the hours
    into daily totals starting at `first_day` (tomorrow at midnight).
    """
    hourly_start = data["ds"].iloc[-1].floor("1h") + pd.Timedelta(hours=1)

    # Hours between the last reading and the start of the first forecast day.
    hours_to_first_day = max(
        0,
        int((first_day - hourly_start) / pd.Timedelta(hours=1)),
    )

    total_steps = hours_to_first_day + days * 24

    hourly = _forecast(
        data,
        column,
        total_steps,
        "1h",
        start_time=hourly_start,
    )

    daily = (
        hourly.set_index("time")[["prediction", "lower", "upper"]]
        .resample("1D")
        .sum()
        .reset_index()
    )

    return (
        daily[daily["time"] >= first_day]
        .head(days)
        .reset_index(drop=True)
    )


# ------------------------------------------------------------
# Label a forecast as "initial" or "full"
# ------------------------------------------------------------

def _apply_stage(df, period):
    """
    Adds forecast_stage ("initial" or "full") plus the hours collected
    and required, so the app can show an "Initial forecast" notice
    until there is enough history for the selected period.
    """
    df = df.copy()

    if period not in FULL_FORECAST_HOURS:
        df["forecast_stage"] = "full"
        df["hours_collected"] = int(df["history_hours"].iloc[0])
        df["hours_required"] = 0
        return df

    collected = int(df["history_hours"].iloc[0])
    required = FULL_FORECAST_HOURS[period]

    df["hours_collected"] = collected
    df["hours_required"] = required
    df["forecast_stage"] = "initial" if collected < required else "full"

    return df


# ------------------------------------------------------------
# Calculate forecast accuracy
# ------------------------------------------------------------

def calculate_historical_accuracy(
    historical_result: pd.DataFrame,
) -> float | None:

    if historical_result.empty:
        return None

    errors = []

    for actual_col, predicted_col in (
        ("actual_consumption", "predicted_consumption"),
        ("actual_generation", "predicted_generation"),
    ):
        if (
            actual_col not in historical_result
            or predicted_col not in historical_result
        ):
            continue

        pair = historical_result[
            [actual_col, predicted_col]
        ].dropna()

        if pair.empty:
            continue

        actual = pair[actual_col].astype(float).abs().to_numpy()
        predicted = pair[predicted_col].astype(float).abs().to_numpy()

        denominator = actual + predicted
        point_errors = np.zeros_like(denominator, dtype=float)

        nonzero = denominator > 0

        point_errors[nonzero] = (
            2.0
            * np.abs(actual[nonzero] - predicted[nonzero])
            / denominator[nonzero]
        )

        errors.extend(point_errors.tolist())

    if not errors:
        return None

    smape_percent = float(np.mean(errors) * 100.0)
    accuracy = max(0.0, 100.0 - smape_percent)

    return round(accuracy, 1)


# ------------------------------------------------------------
# Calculate backtest accuracy
# ------------------------------------------------------------

def _calculate_backtest_accuracy(
    data: pd.DataFrame,
    points: int,
    frequency: str,
) -> float | None:

    if len(data) <= points + 1:
        return None

    train_data = data.iloc[:-points]
    test_data = data.iloc[-points:]

    start_time = test_data["ds"].iloc[0]

    try:
        cons_forecast = _forecast(
            train_data,
            "consumption",
            points,
            frequency,
            start_time=start_time,
        )

        gen_forecast = _forecast(
            train_data,
            "generation",
            points,
            frequency,
            start_time=start_time,
        )

    except Exception as e:
        print(f"Backtest accuracy calculation failed: {e}", flush=True)
        return None

    backtest_df = pd.DataFrame({
        "actual_consumption": test_data["consumption"].values,
        "predicted_consumption": cons_forecast["prediction"].values,
        "actual_generation": test_data["generation"].values,
        "predicted_generation": gen_forecast["prediction"].values,
    })

    return calculate_historical_accuracy(backtest_df)


# ------------------------------------------------------------
# Main forecast
# ------------------------------------------------------------

def get_forecast(
    household_id,
    period: str = "today",
    use_cache: bool | None = None,
):

    if use_cache is None:
        use_cache = REDIS_ENABLED

    period = (period or "today").lower()

    if period not in FORECAST_PERIODS:
        raise ValueError(
            "Invalid forecast period. Choose today, 7days, 14days, or 30days."
        )

    settings = FORECAST_PERIODS[period]
    requested_points = settings["points"]
    history_hours = settings["history_hours"]

    if period == "today":
        points = requested_points
        frequency = "1h"
        cache_key = f"{FORECAST_CACHE_KEY}:today"
    else:
        # All longer periods share the same 30-day daily forecast.
        points = DAILY_FORECAST_POINTS
        frequency = "1D"
        cache_key = f"{FORECAST_CACHE_KEY}:daily_shared"

    now = pd.Timestamp.now(tz=LOCAL_TIMEZONE)

    if period == "today":
        expected_start = now.ceil("1h")
    else:
        expected_start = now.normalize() + pd.Timedelta(days=1)

    # --------------------------------------------------------
    # Read cached forecast
    # --------------------------------------------------------

    if use_cache:
        cached = get_json(
            "forecast",
            household_id,
            cache_key,
        )

        if cached is not None:
            df = pd.DataFrame(cached)

            if not df.empty and "time" in df.columns:
                df["time"] = pd.to_datetime(df["time"])

                if (
                    df["time"].iloc[0] == expected_start
                    and "accuracy" in df.columns
                    and "history_hours" in df.columns
                    and len(df) >= points
                ):
                    df["accuracy"] = (
                        df["accuracy"]
                        .astype(object)
                        .where(df["accuracy"].notna(), None)
                    )

                    # Return only the requested number of days.
                    if period != "today":
                        df = df.head(requested_points)

                    return _apply_stage(df, period).reset_index(drop=True)

    # --------------------------------------------------------
    # Fetch historical energy readings
    # --------------------------------------------------------

    data = _prepare_data(
        influx.get_recent_energy(
            household_id,
            history_hours,
        )
    )

    if data.empty:
        # No readings at all. For 7/14/30 days report the real target so the
        # app can show "0 of 7 days collected" rather than "0 of 0".
        raise NotEnoughHistoryError(
            collected=0,
            required=FULL_FORECAST_HOURS.get(period, 0),
        )

    # --------------------------------------------------------
    # Forecast consumption and generation
    # --------------------------------------------------------

    if frequency == "1D":
        # Daily periods: keep the history hourly so the model can see
        # the day/night cycle, forecast hourly, then sum into days.
        data = _to_hourly(data)

        if len(data) < MIN_HISTORY_HOURS:
            # Too little to forecast at all. Report the target for the
            # selected period (not the 12 hr technical minimum) so the app's
            # progress bar shows how far along the household really is.
            raise NotEnoughHistoryError(
                collected=len(data),
                required=FULL_FORECAST_HOURS[period],
            )

        accuracy = _calculate_backtest_accuracy(
            data,
            BACKTEST_HOURS,
            "1h",
        )

        consumption = _daily_from_hourly(
            data, "consumption", points, expected_start
        )
        generation = _daily_from_hourly(
            data, "generation", points, expected_start
        )

    else:
        accuracy = _calculate_backtest_accuracy(
            data,
            points,
            frequency,
        )

        consumption = _forecast(
            data,
            "consumption",
            points,
            frequency,
            start_time=expected_start,
        )

        generation = _forecast(
            data,
            "generation",
            points,
            frequency,
            start_time=expected_start,
        )

    # --------------------------------------------------------
    # Combine forecast results
    # --------------------------------------------------------

    result = pd.DataFrame({
        "time": consumption["time"],
        "predicted_consumption": consumption["prediction"],
        "predicted_generation": generation["prediction"],
        "consumption_lower": consumption["lower"],
        "consumption_upper": consumption["upper"],
        "generation_lower": generation["lower"],
        "generation_upper": generation["upper"],
    })

    # Net energy: generation minus consumption.
    result["energy_balance"] = (
        result["predicted_generation"]
        - result["predicted_consumption"]
    )

    result["energy_status"] = np.where(
        result["energy_balance"] >= 0,
        "surplus",
        "deficit",
    )

    result["household_type"] = np.where(
        result["predicted_generation"] > 0.5,
        "Prosumer",
        "Consumer",
    )

    result["accuracy"] = accuracy

    # How much history the model had (used to label initial vs full).
    result["history_hours"] = int(len(data))

    # --------------------------------------------------------
    # Cache the complete forecast
    # --------------------------------------------------------

    if use_cache:
        if period == "today":
            cache_expiry = (
                now.floor("h") + pd.Timedelta(hours=1)
            )
        else:
            cache_expiry = (
                now.normalize() + pd.Timedelta(days=1)
            )

        set_json(
            "forecast",
            household_id,
            cache_key,
            result.to_dict(orient="records"),
            cache_ttl(cache_expiry, now),
        )

    # Return the requested range without changing the shared daily forecast.
    if period != "today":
        result = result.head(requested_points)

    return _apply_stage(result, period).reset_index(drop=True)


# ------------------------------------------------------------
# CLI display
# ------------------------------------------------------------

def display_forecast(household_id, period="today"):

    try:
        result = get_forecast(household_id, period=period, use_cache=False)

    except NotEnoughHistoryError as e:
        print(f"\nNo forecast available for '{household_id}'.")
        print(str(e))
        return

    except ValueError as e:
        print(f"\nForecast error: {e}")
        return

    data = _prepare_data(
        influx.get_recent_energy(
            household_id,
            CONTEXT_HOURS,
        )
    )

    print("\n" + "=" * 70)
    print("              HISTORICAL DATA USED FOR FORECAST")
    print("=" * 70)

    if not data.empty:
        print(
            data[["ds", "consumption", "generation"]]
            .to_string(index=False)
        )

        print(f"\nHistorical records: {len(data)}")
        print(f"Last actual reading: {data['ds'].iloc[-1]}")

    print(f"First forecast date/time: {result['time'].iloc[0]}")

    if (
        "accuracy" in result.columns
        and pd.notna(result["accuracy"].iloc[0])
    ):
        print(
            f"Model Accuracy (Backtested): "
            f"{result['accuracy'].iloc[0]}%"
        )
    else:
        print("Model Accuracy: Not enough data to calculate")

    print("\n" + "=" * 70)
    print(f"              {period.upper()} FORECAST")
    print("=" * 70)

    for _, row in result.iterrows():
        time = row["time"].strftime("%Y-%m-%d %I %p")
        balance = row["energy_balance"]

        status = "SURPLUS" if balance >= 0 else "DEFICIT"

        balance_text = (
            f"Extra {balance:.2f} kWh"
            if balance >= 0
            else f"Needs {abs(balance):.2f} kWh"
        )

        print(
            f"{time} | "
            f"Consumption: {row['predicted_consumption']:.2f} kWh | "
            f"Generation: {row['predicted_generation']:.2f} kWh | "
            f"{status} | {balance_text}"
        )

    print("\n" + "=" * 70)
    print("                  FORECAST COMPLETE")
    print("=" * 70)

    if not data.empty:
        daily = (
            data.set_index("ds")[["consumption", "generation"]]
            .resample("1D")
            .sum()
            .tail(14)
            .round(3)
        )
       
if __name__ == "__main__":
    display_forecast("HH-5639", period="7days")