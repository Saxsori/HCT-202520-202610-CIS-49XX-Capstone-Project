import numpy as np
import pandas as pd
import torch

from cache.redis_cache import get_json, set_json

from core.model import pipeline
from influxdb.client import InfluxDBService
from config import (
    CONTEXT_HOURS,
    FORECAST_HOURS,
    MIN_HISTORY_HOURS,
    LOCAL_TIMEZONE,
    REDIS_FORECAST_TTL,
    REDIS_ENABLED
)

influx = InfluxDBService()


# ────────────────────────────────────────────────────────────────
# Helpers
# ────────────────────────────────────────────────────────────────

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


class NotEnoughHistoryError(Exception):
    def __init__(self, collected, required):
        self.hours_collected = collected
        self.hours_required = required
        self.hours_remaining = max(0, required - collected)

        super().__init__(
            f"Not enough data: {format_time(collected)} / "
            f"{format_time(required)} required "
        )


def _prepare_data(data):
    data = data.copy()

    data["ds"] = pd.to_datetime(data["ds"], utc=True)
    data["ds"] = data["ds"].dt.tz_convert(LOCAL_TIMEZONE)

    return (
        data.sort_values("ds")
        .drop_duplicates("ds")
        .reset_index(drop=True)
    )


def _forecast(data, column, hours, start_time=None):

    history = torch.tensor(
        data[column].values,
        dtype=torch.float32,
    )

    quantiles, prediction = pipeline.predict_quantiles(
        inputs=history,
        prediction_length=hours,
        quantile_levels=[0.1, 0.5, 0.9],
    )

    if start_time is None:
        start_time = pd.Timestamp.now(tz=LOCAL_TIMEZONE).ceil("h")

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


def calculate_forecast_confidence(result: pd.DataFrame) -> float | None:
    """
    Compute an instant confidence score for the current forecast
    using the prediction intervals returned by Chronos.

    Higher = narrower prediction bands = more confident.
    Returns a value in [0, 100], or None if it can't be computed.
    """

    if result.empty:
        return None

    # ── Consumption relative interval width ────────────────────
    mean_consumption = result["predicted_consumption"].abs().mean()

    if mean_consumption < 1e-6:
        return None

    consumption_rel_width = (
        (result["consumption_upper"] - result["consumption_lower"]).mean()
        / mean_consumption
    )

    # ── Generation relative interval width ─────────────────────
    # Treat anything below 0.1 kWh as "essentially zero" so a
    # Consumer household with near-zero generation doesn't drag
    # the confidence score to 0.
    mean_generation = result["predicted_generation"].abs().mean()

    if mean_generation < 0.1:
        generation_rel_width = 0.0
    else:
        generation_rel_width = (
            (result["generation_upper"] - result["generation_lower"]).mean()
            / mean_generation
        )

    # ── Blend the two ──────────────────────────────────────────
    relative_width = (consumption_rel_width + generation_rel_width) / 2

    # relative_width = 0  → 100% confident
    # relative_width ≥ 1  → 0% confident
    confidence = max(0.0, min(100.0, (1 - relative_width) * 100))

    return round(confidence, 1)


# ────────────────────────────────────────────────────────────────
# Main forecast
# ────────────────────────────────────────────────────────────────

def get_forecast(household_id, use_cache: bool = None):

    if use_cache is None:
        use_cache = REDIS_ENABLED

    now = pd.Timestamp.now(tz=LOCAL_TIMEZONE)
    expected_start = now.ceil("h")

    # ── Cache read ─────────────────────────────────────────────
    if use_cache:
        cached = get_json("forecast", household_id, "latest")

        if cached is not None:
            df = pd.DataFrame(cached)
            df["time"] = pd.to_datetime(df["time"])

            # Only trust the cache if:
            #   1. it starts at the hour we expect right now, AND
            #   2. it already carries the "confidence" column
            #      (older cached entries from before this change
            #       won't, so they'll be recomputed instead).
            if (
                not df.empty
                and df["time"].iloc[0] == expected_start
                and "confidence" in df.columns
            ):
                return df

    # ── History fetch ──────────────────────────────────────────
    data = _prepare_data(
        influx.get_recent_energy(
            household_id,
            CONTEXT_HOURS,
        )
    )

    first_reading = influx.get_first_energy_time(household_id)

    if first_reading is None:
        raise NotEnoughHistoryError(0, MIN_HISTORY_HOURS)

    now = pd.Timestamp.now(tz=LOCAL_TIMEZONE)

    actual_history_hours = max(
        0,
        (now - first_reading).total_seconds() / 3600
    )

    if actual_history_hours < MIN_HISTORY_HOURS:
        raise NotEnoughHistoryError(
            actual_history_hours,
            MIN_HISTORY_HOURS
        )

    if len(data) < MIN_HISTORY_HOURS:
        raise NotEnoughHistoryError(
            actual_history_hours,
            MIN_HISTORY_HOURS
        )

    # ── Forecast both signals on the same start hour ───────────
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

    result = pd.DataFrame({
        "time": consumption["time"],
        "predicted_consumption": consumption["prediction"],
        "predicted_generation": generation["prediction"],
        "consumption_lower": consumption["lower"],
        "consumption_upper": consumption["upper"],
        "generation_lower": generation["lower"],
        "generation_upper": generation["upper"],
    })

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

    # ── Instant confidence (no backtest needed) ────────────────
    confidence = calculate_forecast_confidence(result)
    result["confidence"] = confidence

    # ── Cache write ────────────────────────────────────────────
    if use_cache:
        seconds_to_next_hour = (expected_start - now).total_seconds()
        ttl = min(REDIS_FORECAST_TTL, max(int(seconds_to_next_hour), 1))

        set_json(
            "forecast",
            household_id,
            "latest",
            result.to_dict(orient="records"),
            ttl,
        )

    return result


# ────────────────────────────────────────────────────────────────
# CLI display
# ────────────────────────────────────────────────────────────────

def display_forecast(household_id):

    try:
        result = get_forecast(household_id)

    except NotEnoughHistoryError as e:
        print(f"\n⏳ Not enough data for '{household_id}'.")
        print(
            f"   Collected: {format_time(e.hours_collected)} / "
            f"{format_time(e.hours_required)} required"
        )
        print(
            f"   Remaining: {format_time(e.hours_remaining)}"
        )
        return

    except ValueError as e:
        print(f"\n⚠️ {e}")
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

    print(
        data[["ds", "consumption", "generation"]]
        .to_string(index=False)
    )

    print(f"\nHistorical records: {len(data)}")
    print(f"Last actual reading: {data['ds'].iloc[-1]}")
    print(f"First forecast hour: {result['time'].iloc[0]}")

    if "confidence" in result.columns:
        conf = result["confidence"].iloc[0]
        print(f"Forecast confidence: {conf}%")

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