from fastapi import APIRouter, HTTPException

from services.forecast_service import (
    get_forecast,
    NotEnoughHistoryError,
    calculate_ai_accuracy,
)

from schemas.forecast import ForecastResponse, AccuracyResponse
from config import FORECAST_HOURS


router = APIRouter(
    prefix="/api/forecast",
    tags=["forecast"],
)


@router.get("/{household_id}/accuracy", response_model=AccuracyResponse)
def get_forecast_accuracy(household_id: str):

    try:
        accuracy_percent = calculate_ai_accuracy(household_id)

    except ValueError as error:
        raise HTTPException(status_code=404, detail=str(error))

    if accuracy_percent is None:
        return {
            "household_id": household_id,
            "accuracy_percent": None,
            "evaluated_hours": 0,
            "message": "Not enough data to calculate accuracy.",
        }

    return {
        "household_id": household_id,
        "accuracy_percent": accuracy_percent,
        "evaluated_hours": FORECAST_HOURS,
        "message": "Accuracy calculated successfully.",
    }



@router.get("/{household_id}", response_model=ForecastResponse)
def get_household_forecast(household_id: str):

    try:
        forecast_data = get_forecast(household_id)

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
        raise HTTPException(status_code=404, detail=str(error))

    forecast_data["time"] = forecast_data["time"].apply(
        lambda x: x.isoformat()
    )

    return {
        "household_id": household_id,
        "forecast": forecast_data.to_dict(orient="records"),
    }