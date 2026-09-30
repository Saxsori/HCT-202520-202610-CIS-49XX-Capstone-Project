from fastapi import APIRouter, HTTPException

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