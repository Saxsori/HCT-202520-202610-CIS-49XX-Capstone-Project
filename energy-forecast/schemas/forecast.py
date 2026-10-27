from pydantic import BaseModel
from typing import List
from typing import Optional


class ForecastHour(BaseModel):
    time: str

    # True for measured rows, False for predicted rows.
    is_actual: bool = False

    # Predicted rows only (null on actual rows).
    predicted_consumption: Optional[float] = None
    predicted_generation: Optional[float] = None
    consumption_lower: Optional[float] = None
    consumption_upper: Optional[float] = None
    generation_lower: Optional[float] = None
    generation_upper: Optional[float] = None
    household_type: Optional[str] = None
    accuracy: Optional[float] = None

    # Actual rows only (null on predicted rows).
    generation: Optional[float] = None
    consumption: Optional[float] = None

    # Both kinds. null on an actual row means "no reading for that hour/day".
    energy_balance: Optional[float] = None
    energy_status: Optional[str] = None

    # The frontend reads these from the first row to decide between the
    # chart and the "not ready yet" state. They were set by _apply_stage()
    # but were being dropped here because the schema did not list them.
    forecast_stage: Optional[str] = None
    hours_collected: Optional[int] = None
    hours_required: Optional[int] = None


class ForecastResponse(BaseModel):
    household_id: str
    accuracy: Optional[float] = None
    forecast: List[ForecastHour]


class CommunityForecastHour(BaseModel):
    time: str
    total_generation: float
    total_consumption: float
    total_surplus: float
    total_deficit: float
    household_count: int
    history_hours: int


class CommunityForecastResponse(BaseModel):
    forecast: List[CommunityForecastHour]