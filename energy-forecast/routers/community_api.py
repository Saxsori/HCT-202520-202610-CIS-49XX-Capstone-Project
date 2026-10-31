from fastapi import APIRouter, HTTPException

from services.community_forecast_service import get_community_forecast
from services.forecast_service import NotEnoughHistoryError

from schemas.forecast import CommunityForecastResponse


# A separate prefix (not /api/forecast/community) so the path can never be
# mistaken for a household id by /api/forecast/{household_id}.
router = APIRouter(
    prefix="/api/community",
    tags=["community"],
)


# GET /api/community/forecast
@router.get("/forecast", response_model=CommunityForecastResponse)
def get_community_forecast_next_hours():
    try:
        forecast_data = get_community_forecast()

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

    forecast_data["time"] = forecast_data["time"].apply(
        lambda x: x.isoformat()
    )

    return {"forecast": forecast_data.to_dict(orient="records")}
