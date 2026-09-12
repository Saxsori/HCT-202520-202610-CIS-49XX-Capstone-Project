
from pydantic import BaseModel
from typing import List
from typing import Optional

class ForecastHour(BaseModel):
    time: str
    predicted_consumption: float
    predicted_generation: float
    consumption_lower: float
    consumption_upper: float
    generation_lower: float
    generation_upper: float
    energy_balance: float
    energy_status: str
    household_type: str


class ForecastResponse(BaseModel):
    household_id: str
    forecast: List[ForecastHour]

class AccuracyResponse(BaseModel):
    household_id: str
    accuracy_percent: Optional[float]
    evaluated_hours: int
    message: str