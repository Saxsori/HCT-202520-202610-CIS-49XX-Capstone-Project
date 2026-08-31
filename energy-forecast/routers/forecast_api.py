from fastapi import APIRouter, HTTPException

from services.forecast_service import (
    get_forecast,
    NotEnoughHistoryError
)

from schemas.forecast import ForecastResponse


# Create a router for the forecast API
# This router handles all requests related to energy forecasts
router = APIRouter(
    prefix="/api/forecast",
    tags=["forecast"]
)


@router.get("/{household_id}", response_model=ForecastResponse)
def get_household_forecast(household_id: str):

    try:
        # Get forecast for this household
        forecast_data = get_forecast(household_id)

    except NotEnoughHistoryError as error:
        raise HTTPException(
            status_code=425,
            detail={
                "message": str(error),
                "hours_collected": error.hours_collected,
                "hours_required": error.hours_required,
                "hours_remaining": error.hours_remaining,
            }
        )

    except ValueError as error:
        raise HTTPException(
            status_code=404,
            detail=str(error)
        )

    # Convert DataFrame to JSON-compatible records
    forecast_records = forecast_data.to_dict(orient="records")

    return {
        "household_id": household_id,
        "forecast": forecast_records
    }