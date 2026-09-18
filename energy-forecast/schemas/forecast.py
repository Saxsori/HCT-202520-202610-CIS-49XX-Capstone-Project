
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
    confidence: Optional[float]


class ForecastResponse(BaseModel):
    household_id: str
    confidence: Optional[float] = None
    forecast: List[ForecastHour]

