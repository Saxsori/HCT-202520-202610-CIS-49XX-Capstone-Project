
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

FORECAST_CACHE_KEY = "latest_v2"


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

def _forecast(data, column, hours, start_time=None):
    history = torch.tensor(
        data[column].to_numpy(dtype=np.float32),
        dtype=torch.float32,
    )

    quantiles, prediction = pipeline.predict_quantiles(
        inputs=history,
        prediction_length=hours,
        quantile_levels=[0.1, 0.5, 0.9],
    )

    if start_time is None:
        start_time = pd.Timestamp.now(
            tz=LOCAL_TIMEZONE
        ).ceil("h")

    forecast_times = pd.date_range(
        start=start_time,
        periods=hours,
        freq="h",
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
# Calculate forecast confidence
# ------------------------------------------------------------

def calculate_forecast_confidence(
    result: pd.DataFrame,
) -> float | None:

    if result.empty:
        return None

    # Consumption
    mean_c = result["predicted_consumption"].abs().mean()

    width_c = (
        result["consumption_upper"]
        - result["consumption_lower"]
    ).mean()

    # Generation
    mean_g = result["predicted_generation"].abs().mean()

    width_g = (
        result["generation_upper"]
        - result["generation_lower"]
    ).mean()

    # Ignore negligible solar generation
    if mean_g < 0.1:
        mean_g = 0.0
        width_g = 0.0

    total_mean = mean_c + mean_g

    if total_mean < 1e-6:
        return None

    relative_width = (width_c + width_g) / total_mean

    confidence = 100.0 / (1.0 + relative_width)

    return round(float(confidence), 1)


# ------------------------------------------------------------
# Main forecast
# ------------------------------------------------------------

def get_forecast(household_id, use_cache: bool | None = None):

    if use_cache is None:
        use_cache = REDIS_ENABLED

    now = pd.Timestamp.now(tz=LOCAL_TIMEZONE)
    expected_start = now.ceil("h")

    # --------------------------------------------------------
    # Read cached forecast
    # --------------------------------------------------------

    if use_cache:
        cached = get_json(
            "forecast",
            household_id,
            FORECAST_CACHE_KEY,
        )

        if cached is not None:
            df = pd.DataFrame(cached)

            if not df.empty and "time" in df.columns:
                df["time"] = pd.to_datetime(df["time"])

                # Use cache only when it matches the expected
                # forecast start and includes confidence.
                if (
                    df["time"].iloc[0] == expected_start
                    and "confidence" in df.columns
                ):
                    df["confidence"] = (
                        df["confidence"]
                        .astype(object)
                        .where(df["confidence"].notna(), None)
                    )

                    return df

    # --------------------------------------------------------
    # Fetch available energy readings
    # --------------------------------------------------------

    data = _prepare_data(
        influx.get_recent_energy(
            household_id,
            CONTEXT_HOURS,
        )
    )

    # Do not wait for two hours.
    # Generate an initial forecast when readings are available.
    if data.empty:
        raise NotEnoughHistoryError()

    # --------------------------------------------------------
    # Forecast consumption and generation
    # --------------------------------------------------------

    consumption = _forecast(
        data,
        "consumption",
        FORECAST_HOURS,
        start_time=expected_start,
    )

    generation = _forecast(
        data,
        "generation",
        FORECAST_HOURS,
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

    # Energy balance
    result["energy_balance"] = (
        result["predicted_generation"]
        - result["predicted_consumption"]
    )

    # Energy status
    result["energy_status"] = np.where(
        result["energy_balance"] >= 0,
        "surplus",
        "deficit",
    )

    # Household type
    result["household_type"] = np.where(
        result["predicted_generation"] > 0.5,
        "Prosumer",
        "Consumer",
    )

    # --------------------------------------------------------
    # Calculate confidence
    # --------------------------------------------------------

    confidence = calculate_forecast_confidence(result)
    result["confidence"] = confidence

    # --------------------------------------------------------
    # Cache forecast until the next hour
    # --------------------------------------------------------

    if use_cache:
        seconds_to_next_hour = (
            expected_start - now
        ).total_seconds()

        ttl = min(
            REDIS_FORECAST_TTL,
            max(int(seconds_to_next_hour), 1),
        )

        set_json(
            "forecast",
            household_id,
            FORECAST_CACHE_KEY,
            result.to_dict(orient="records"),
            ttl,
        )

    return result


# ------------------------------------------------------------
# CLI display
# ------------------------------------------------------------

def display_forecast(household_id):

    try:
        result = get_forecast(household_id)

    except NotEnoughHistoryError as e:
        print(f"\nNo forecast available for '{household_id}'.")
        print(str(e))
        return

    except ValueError as e:
        print(f"\nForecast error: {e}")
        return

    # Get historical data for display
    data = _prepare_data(
        influx.get_recent_energy(
            household_id,
            CONTEXT_HOURS,
        )
    )

    print("\n" + "=" * 70)
    print("              HISTORICAL DATA USED FOR FORECAST")
    print("=" * 70)

    print(
        data[["ds", "consumption", "generation"]]
        .to_string(index=False)
    )

    print(f"\nHistorical records: {len(data)}")
    print(f"Last actual reading: {data['ds'].iloc[-1]}")
    print(f"First forecast hour: {result['time'].iloc[0]}")

    if "confidence" in result.columns:
        confidence = result["confidence"].iloc[0]
        print(f"Forecast confidence: {confidence}%")

    print("\n" + "=" * 70)
    print(f"             NEXT {FORECAST_HOURS}-HOUR FORECAST")
    print("=" * 70)

    for _, row in result.iterrows():
        time = row["time"].strftime("%-I %p")
        balance = row["energy_balance"]

        status = (
            "🟢 SURPLUS"
            if balance >= 0
            else "🔴 DEFICIT"
        )

        balance_text = (
            f"Extra {balance:.2f} kWh"
            if balance >= 0
            else f"Needs {abs(balance):.2f} kWh"
        )

        print(
            f"{time:<8} | "
            f"Consumption: {row['predicted_consumption']:.2f} kWh | "
            f"Generation: {row['predicted_generation']:.2f} kWh | "
            f"{status} | {balance_text}"
        )

    print("\n" + "=" * 70)
    print("                  FORECAST COMPLETE")
    print("=" * 70)


if __name__ == "__main__":
    display_forecast("HH-5639")
