
import numpy as np
import pandas as pd
import torch

from cache.redis_cache import get_json, set_json
from core.model import pipeline
from influxdb.client import InfluxDBService
from config import (
    CONTEXT_HOURS,
    FORECAST_HOURS,
    LOCAL_TIMEZONE,
    REDIS_FORECAST_TTL,
    REDIS_ENABLED,
)

influx = InfluxDBService()

FORECAST_CACHE_KEY = "latest_v5"

# Forecast settings
FORECAST_PERIODS = {
    "today": {
        "points": 6,
        "frequency": "1h",
        "history_hours": 48,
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
# Generate a forecast for one energy column
# ------------------------------------------------------------

def _forecast(data, column, points, frequency, start_time=None):
    history = torch.tensor(
        data[column].to_numpy(dtype=np.float32),
        dtype=torch.float32,
    )

    quantiles, prediction = pipeline.predict_quantiles(
        inputs=history,
        prediction_length=points,
        quantile_levels=[0.1, 0.5, 0.9],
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
        "prediction": (
            prediction[0]
            .detach()
            .cpu()
            .numpy()
            .clip(0)
        ),
        "lower": (
            quantiles[0, :, 0]
            .detach()
            .cpu()
            .numpy()
            .clip(0)
        ),
        "upper": (
            quantiles[0, :, 2]
            .detach()
            .cpu()
            .numpy()
            .clip(0)
        ),
    })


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
        print(f"Backtest accuracy calculation failed: {e}")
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
        # All longer periods use the same daily forecast.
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

                    return df.reset_index(drop=True)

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
        raise NotEnoughHistoryError()

    # --------------------------------------------------------
    # Aggregate historical data
    # --------------------------------------------------------

    if frequency == "1D":
        data = (
            data.set_index("ds")[["consumption", "generation"]]
            .resample("1D")
            .sum(min_count=1)
            .dropna(how="all")
            .reset_index()
        )

        data[["consumption", "generation"]] = data[
            ["consumption", "generation"]
        ].fillna(0)

    # --------------------------------------------------------
    # Calculate backtest accuracy
    # --------------------------------------------------------

    accuracy = _calculate_backtest_accuracy(
        data,
        points,
        frequency,
    )

    # --------------------------------------------------------
    # Forecast consumption and generation
    # --------------------------------------------------------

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

    # Daily net energy: generation minus consumption.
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

        seconds_until_expiry = int(
            (cache_expiry - now).total_seconds()
        )

        ttl = min(
            REDIS_FORECAST_TTL,
            max(seconds_until_expiry, 1),
        )

        set_json(
            "forecast",
            household_id,
            cache_key,
            result.to_dict(orient="records"),
            ttl,
        )

    # Return the requested range without changing the shared daily forecast.
    if period != "today":
        return result.head(requested_points).reset_index(drop=True)

    return result


# ------------------------------------------------------------
# CLI display
# ------------------------------------------------------------

def display_forecast(household_id, period="today"):

    try:
        result = get_forecast(household_id, period=period)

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


if __name__ == "__main__":
    display_forecast("HH-5639", period="7days")
