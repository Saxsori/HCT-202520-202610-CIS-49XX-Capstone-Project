
import pandas as pd

from fastapi import APIRouter, HTTPException, Query

from services.forecast_service import (
    get_forecast,
    NotEnoughHistoryError,
)

from schemas.forecast import ForecastResponse


router = APIRouter(
    prefix="/api/forecast",
    tags=["forecast"],
)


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
    try:
        forecast_data = get_forecast(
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
        )

    except ValueError as error:
        raise HTTPException(
            status_code=404,
            detail=str(error),
        )

    forecast_data["time"] = forecast_data["time"].apply(
        lambda x: x.isoformat()
    )

    return {
        "household_id": household_id,
        "forecast": forecast_data.to_dict(orient="records"),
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
    try:
        # Accuracy is calculated by backtesting the selected forecast horizon.
        forecast_data = get_forecast(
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
        )

    except ValueError as error:
        raise HTTPException(
            status_code=404,
            detail=str(error),
        )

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
