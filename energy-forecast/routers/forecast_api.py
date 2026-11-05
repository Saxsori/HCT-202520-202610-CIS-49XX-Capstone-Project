import logging

import pandas as pd
from fastapi import APIRouter, HTTPException, Query

from services.forecast_service import (
    get_forecast,
    influx,
    NotEnoughHistoryError,
)
from services.actual_service import (
    get_actual_rows,
    merge_actual_and_forecast,
)
from schemas.forecast import ForecastResponse

log = logging.getLogger(__name__)

router = APIRouter(
    prefix="/api/forecast",
    tags=["forecast"],
)

VALID_PERIODS = {"today", "7days", "14days", "30days"}


def serialize_time(value):
    """Convert timestamps to ISO strings for the API response."""
    if value is None or pd.isna(value):
        return None

    if hasattr(value, "isoformat"):
        return value.isoformat()

    # Convert string timestamps to a consistent ISO format when possible.
    try:
        return pd.Timestamp(value).isoformat()
    except (ValueError, TypeError):
        return str(value)


def normalize_row(row, is_actual):
    """
    Normalize an actual or forecast row for the frontend chart.

    Actual rows use generation and consumption.
    Forecast rows use predicted_generation and predicted_consumption.
    """
    normalized = dict(row)
    normalized["time"] = serialize_time(normalized.get("time"))
    normalized["is_actual"] = is_actual

    if is_actual:
        generation = normalized.get("generation")
        consumption = normalized.get("consumption")

        # Calculate the actual energy balance if it was not provided.
        if normalized.get("energy_balance") is None:
            if generation is not None and consumption is not None:
                normalized["energy_balance"] = (
                    float(generation) - float(consumption)
                )
    else:
        predicted_generation = normalized.get("predicted_generation")
        predicted_consumption = normalized.get("predicted_consumption")

        # Calculate the forecast balance if it was not provided.
        if normalized.get("energy_balance") is None:
            if (
                predicted_generation is not None
                and predicted_consumption is not None
            ):
                normalized["energy_balance"] = (
                    float(predicted_generation)
                    - float(predicted_consumption)
                )

    return normalized


def prepare_forecast_rows(forecast_data):
    """Convert forecast DataFrame rows to JSON-friendly dictionaries."""
    if forecast_data.empty:
        return []

    records = forecast_data.to_dict(orient="records")

    return [
        normalize_row(row, is_actual=False)
        for row in records
    ]


def prepare_actual_rows(actual_rows):
    """Normalize measured readings returned by the actual energy service."""
    if actual_rows is None:
        return []

    if isinstance(actual_rows, pd.DataFrame):
        records = actual_rows.to_dict(orient="records")
    else:
        records = list(actual_rows)

    return [
        normalize_row(row, is_actual=True)
        for row in records
    ]


def get_forecast_or_raise(household_id, period):
    """Run the existing forecast service and preserve its API errors."""
    try:
        return get_forecast(
            household_id,
            period=period,
        )

    except NotEnoughHistoryError as error:
        raise HTTPException(
            status_code=425,
            detail={
                "message": str(error),
                "hours_collected": error.hours_collected,
                "hours_required": error.hours_required,
                "hours_remaining": error.hours_remaining,
            },
        ) from error

    except ValueError as error:
        raise HTTPException(
            status_code=404,
            detail=str(error),
        ) from error


# GET /api/forecast/HH-1550
@router.get("/{household_id}", response_model=ForecastResponse)
def get_household_forecast(
    household_id: str,
    period: str = Query(
        default="today",
        description="Forecast range: today, 7days, 14days, or 30days",
        pattern="^(today|7days|14days|30days)$",
    ),
):
    forecast_data = get_forecast_or_raise(household_id, period)

    # Prepare predicted readings.
    forecast_rows = prepare_forecast_rows(forecast_data)

    # Retrieve measured readings so the chart can show actual vs forecast.
    actual_rows = []

    try:
        raw_actual_rows = get_actual_rows(
            influx,
            household_id,
            period,
        )

        actual_rows = prepare_actual_rows(raw_actual_rows)

        log.info(
            "Retrieved %s actual readings for household %s, period %s",
            len(actual_rows),
            household_id,
            period,
        )

    except Exception:
        # Keep the forecast available if retrieving actual data fails.
        log.exception(
            "Could not retrieve actual readings for household %s",
            household_id,
        )

    # Historical actuals and future predictions should not compete for the
    # same timestamp. If the latest InfluxDB bucket overlaps the first model
    # forecast point, keep the measured value and start forecasts afterwards.
    if actual_rows:
        valid_actual_times = []
        for row in actual_rows:
            try:
                valid_actual_times.append(pd.Timestamp(row.get("time")))
            except (TypeError, ValueError):
                continue

        if valid_actual_times:
            latest_actual_time = max(valid_actual_times)
            forecast_rows = [
                row for row in forecast_rows
                if row.get("time") and
                pd.Timestamp(row["time"]) > latest_actual_time
            ]

    # Merge actual and predicted readings, with actual readings taking
    # precedence if any timestamps still overlap.
    try:
        rows = merge_actual_and_forecast(actual_rows, forecast_rows)

        rows = [
            normalize_row(row, is_actual=row.get("is_actual") is True)
            for row in rows
        ]

    except Exception:
        log.exception(
            "Could not merge actual and forecast rows for household %s",
            household_id,
        )

        # Return both sets of readings even if the merge service fails.
        rows = sorted(
            actual_rows + forecast_rows,
            key=lambda row: row.get("time") or "",
        )

    actual_count = sum(
        1 for row in rows if row.get("is_actual") is True
    )
    forecast_count = sum(
        1 for row in rows if row.get("is_actual") is False
    )

    log.info(
        "Returning forecast response for %s: %s actual, %s forecast rows",
        household_id,
        actual_count,
        forecast_count,
    )

    return {
        "household_id": household_id,
        "forecast": rows,
    }


# GET /api/forecast/HH-1550/actual
# Measured readings only. No forecast is run, so this works even when the
# household has not collected enough history for the model yet.
@router.get("/{household_id}/actual")
def get_household_actual(
    household_id: str,
    period: str = Query(
        default="30days",
        description="Range: today, 7days, 14days, or 30days",
        pattern="^(today|7days|14days|30days)$",
    ),
):
    rows = get_actual_rows(influx, household_id, period)

    return {
        "household_id": household_id,
        "actual": prepare_actual_rows(rows),
    }


# GET /api/forecast/HH-1550/accuracy
@router.get("/{household_id}/accuracy")
def get_household_forecast_accuracy(
    household_id: str,
    period: str = Query(
        default="today",
        description="Accuracy horizon: today, 7days, 14days, or 30days",
        pattern="^(today|7days|14days|30days)$",
    ),
):
    forecast_data = get_forecast_or_raise(household_id, period)

    if forecast_data.empty or "accuracy" not in forecast_data.columns:
        accuracy = None
    else:
        value = forecast_data["accuracy"].iloc[0]
        accuracy = None if pd.isna(value) else float(value)

    return {
        "household_id": household_id,
        "accuracy_percent": accuracy,
        "period": period,
        "method": "historical_backtest_smape",
    }