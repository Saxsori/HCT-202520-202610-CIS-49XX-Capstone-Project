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
    REDIS_ACCURACY_TTL,
    REDIS_ENABLED,
)

influx = InfluxDBService()


def format_time(hours):
    if hours < 1:
        return f"{hours * 60:.0f} min"
    return f"{round(hours)} hr"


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


def get_forecast(household_id, use_cache: bool = None):
    if use_cache is None:
        use_cache = REDIS_ENABLED

    if use_cache:
        cached = get_json("forecast", household_id, "latest")
        if cached is not None:
            df = pd.DataFrame(cached)
            df["time"] = pd.to_datetime(df["time"])
            return df

    data = _prepare_data(
        influx.get_recent_energy(
            household_id,
            CONTEXT_HOURS,
        )
    )

    if len(data) < 2:
        raise NotEnoughHistoryError(len(data), MIN_HISTORY_HOURS)

    span_hours = (
        data["ds"].iloc[-1] - data["ds"].iloc[0]
    ).total_seconds() / 3600

    if span_hours < MIN_HISTORY_HOURS:
        raise NotEnoughHistoryError(
            span_hours,
            MIN_HISTORY_HOURS,
        )

    consumption = _forecast(
        data,
        "consumption",
        FORECAST_HOURS,
    )

    generation = _forecast(
        data,
        "generation",
        FORECAST_HOURS,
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

    result = result.round(2)

    if use_cache:
        set_json(
            "forecast",
            household_id,
            "latest",
            result.to_dict(orient="records"),
            REDIS_FORECAST_TTL,
        )

    return result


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


def calculate_ai_accuracy(household_id, use_cache: bool = None):
   
    data = _prepare_data(
        influx.get_recent_energy(household_id, CONTEXT_HOURS + FORECAST_HOURS)
    )

    # Only keep readings aligned to the top of the hour and strictly
    # before the current (in-progress) hour.
    now_hour = pd.Timestamp.now(tz=LOCAL_TIMEZONE).floor("h")
    data = data[
        (data["ds"] == data["ds"].dt.floor("h")) &
        (data["ds"] < now_hour)
    ].reset_index(drop=True)

    
    if len(data) < CONTEXT_HOURS + FORECAST_HOURS:
        return None

    history = data.iloc[:-FORECAST_HOURS]
    actual  = data.iloc[-FORECAST_HOURS:].reset_index(drop=True)

    backtest_start = (
        history["ds"].iloc[-1].floor("h")
        + pd.Timedelta(hours=1)
    )

    expected_times = pd.date_range(
        start=backtest_start,
        periods=FORECAST_HOURS,
        freq="h",
    )

    if not pd.DatetimeIndex(actual["ds"]).equals(expected_times):
        return None

    accuracies = []

    for column in ["consumption", "generation"]:
        forecast = _forecast(
            history,
            column,
            FORECAST_HOURS,
            start_time=backtest_start,
        )

        predicted = forecast["prediction"].to_numpy()
        real      = actual[column].to_numpy()

        denominator = (np.abs(real) + np.abs(predicted)) / 2
        valid = denominator > 0

        if valid.any():
            smape = (
                np.abs(real[valid] - predicted[valid])
                / denominator[valid]
            ).mean()

            accuracies.append(np.clip((1 - smape) * 100, 0, 100))

    result = (
        round(float(np.mean(accuracies)), 1)
        if accuracies
        else None
    )

    if use_cache:
        set_json(
            "accuracy",
            household_id,
            "latest",
            {"value": result},
            REDIS_ACCURACY_TTL,
        )

    return result


if __name__ == "__main__":
    display_forecast("HH-5639")