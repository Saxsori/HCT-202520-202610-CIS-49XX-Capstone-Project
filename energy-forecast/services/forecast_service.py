import pandas as pd
import numpy as np
import torch

from core.model import pipeline
from influxdb.client import InfluxDBService
from config import CONTEXT_HOURS, FORECAST_HOURS, MIN_HISTORY_HOURS


influx = InfluxDBService()


# Raised when there isn't enough real history yet.
class NotEnoughHistoryError(Exception):

    def __init__(self, hours_collected: float, hours_required: float):
        self.hours_collected = round(hours_collected, 1)
        self.hours_required = hours_required
        self.hours_remaining = round(
            hours_required - hours_collected, 1
        )

        super().__init__(
            f"Only {self.hours_collected}h of data collected so far — "
            f"need {hours_required}h before a forecast can be made. "
            f"Come back in about {self.hours_remaining}h."
        )


def _forecast(data, column, hours):

    history = torch.tensor(
        data[column].values,
        dtype=torch.float32
    )

    # Chronos-Bolt expects the historical values through `inputs`
    quantiles, prediction = pipeline.predict_quantiles(
        inputs=history,
        prediction_length=hours,
        quantile_levels=[0.1, 0.5, 0.9]
    )

    dates = pd.date_range(
        data["ds"].iloc[-1],
        periods=hours + 1,
        freq="h"
    )[1:]

    return pd.DataFrame({
        # IMPORTANT:
        # Convert pandas Timestamp to a normal Python string
        # so Pydantic can validate it as `time: str`.
        "time": dates.map(lambda x: x.isoformat()),

        "prediction": prediction[0]
            .detach()
            .cpu()
            .numpy()
            .clip(0),

        "lower": quantiles[0, :, 0]
            .detach()
            .cpu()
            .numpy()
            .clip(0),

        "upper": quantiles[0, :, 2]
            .detach()
            .cpu()
            .numpy()
            .clip(0)
    })


def get_forecast(household_id):

    data = influx.get_recent_energy(
        household_id,
        CONTEXT_HOURS
    )

    # Need at least two records to calculate a time span
    if len(data) < 2:
        raise ValueError(
            f"No data yet for household '{household_id}'."
        )

    data["ds"] = pd.to_datetime(data["ds"])

    # Calculate how much real time the data actually covers.
    span_hours = (
        (data["ds"].max() - data["ds"].min()).total_seconds()
        / 3600
    )

    if span_hours < MIN_HISTORY_HOURS:
        raise NotEnoughHistoryError(
            hours_collected=span_hours,
            hours_required=MIN_HISTORY_HOURS
        )

    # Forecast consumption
    consumption = _forecast(
        data,
        "consumption",
        FORECAST_HOURS
    )

    # Forecast generation
    generation = _forecast(
        data,
        "generation",
        FORECAST_HOURS
    )

    result = pd.DataFrame({
        "time": consumption["time"],

        "predicted_consumption":
            consumption["prediction"],

        "predicted_generation":
            generation["prediction"],

        "consumption_lower":
            consumption["lower"],

        "consumption_upper":
            consumption["upper"],

        "generation_lower":
            generation["lower"],

        "generation_upper":
            generation["upper"],
    })

    # Calculate energy balance
    result["energy_balance"] = (
        result["predicted_generation"]
        - result["predicted_consumption"]
    )

    # Determine energy status
    result["energy_status"] = np.where(
        result["energy_balance"] >= 0,
        "surplus",
        "deficit"
    )

    # Determine household type
    result["household_type"] = np.where(
        result["predicted_generation"] > 0.5,
        "Prosumer",
        "Consumer"
    )

    return result.round(2)


def display_forecast(household_id):

    try:
        result = get_forecast(household_id)

    except NotEnoughHistoryError as e:

        print(
            f"\n⏳ Not enough Data history yet "
            f"for '{household_id}'."
        )

        print(
            f"   Collected: "
            f"{e.hours_collected}h / "
            f"{e.hours_required}h required"
        )

        print(
            f"   Come back in about "
            f"{e.hours_remaining}h."
        )

        return

    except ValueError as e:

        print(f"\n⚠️  {e}")

        return

    # Retrieve the historical data used for the forecast
    data = influx.get_recent_energy(
        household_id,
        CONTEXT_HOURS
    )

    data["ds"] = pd.to_datetime(data["ds"])

    print("\n" + "=" * 70)
    print("              HISTORICAL DATA USED FOR FORECAST")
    print("=" * 70)

    print(
        data[
            ["ds", "consumption", "generation"]
        ].to_string(index=False)
    )

    print(
        f"\nNumber of historical records used: "
        f"{len(data)}"
    )

    print(
        f"Historical data starts: "
        f"{data['ds'].iloc[0]}"
    )

    print(
        f"Historical data ends:   "
        f"{data['ds'].iloc[-1]}"
    )

    print("\n" + "=" * 70)

    print(
        f"             NEXT {FORECAST_HOURS}-HOUR "
        f"ENERGY FORECAST"
    )

    print("=" * 70)

    for _, row in result.iterrows():

        # `time` is now a string, so convert it back to Timestamp
        # only for displaying the hour in the terminal.
        time = pd.to_datetime(row["time"]).strftime("%-I %p")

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
            f"Consumption: "
            f"{row['predicted_consumption']:.2f} kWh | "
            f"Generation: "
            f"{row['predicted_generation']:.2f} kWh | "
            f"{status} | "
            f"{balance_text} | "
            f"Household Type: "
            f"{row['household_type']}"
        )

    print("\n" + "=" * 70)
    print("                  CONFIDENCE INTERVALS")
    print("=" * 70)

    for _, row in result.iterrows():

        time = pd.to_datetime(row["time"]).strftime("%-I %p")

        print(
            f"{time:<8} | "
            f"Consumption: "
            f"{row['consumption_lower']:.2f} - "
            f"{row['consumption_upper']:.2f} kWh | "
            f"Generation: "
            f"{row['generation_lower']:.2f} - "
            f"{row['generation_upper']:.2f} kWh"
        )

    print("\n" + "=" * 70)
    print("                    FORECAST COMPLETE")
    print("=" * 70)


if __name__ == "__main__":

    # Use the household that is currently receiving test data.
    display_forecast("HH-3257")

