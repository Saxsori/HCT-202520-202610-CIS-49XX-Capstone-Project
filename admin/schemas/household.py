from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel


# ---- energy-hub payload (camelCase on the wire, snake_case in Python) ----
class _CamelModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


class EnergyStats(_CamelModel):
    household_id: str
    type: str
    consumed_kwh: float
    generated_kwh: float
    net_kwh: float
    self_sufficiency_pct: float
    last_seen: Optional[datetime] = None


class EnergySummary(_CamelModel):
    total: int
    prosumers: int
    consumers: int
    total_consumed_kwh: float
    total_generated_kwh: float
    high_consumption_threshold_kwh: float
    high_consumption: List[EnergyStats]
    top_producer: Optional[EnergyStats] = None


class EnergyOverview(_CamelModel):
    households: List[EnergyStats]
    summary: EnergySummary


# ---- what the page renders ----
class HouseholdRow(BaseModel):
    id: str
    name: str
    email: str = ""
    location: str = ""
    type: str = ""
    registered: bool = True
    stats: Optional[EnergyStats] = None


class Highlight(BaseModel):
    id: str
    name: str
    kwh: float


class OverviewSummary(BaseModel):
    top_producer: Optional[Highlight] = None
    high_consumption: List[Highlight] = []
    high_consumption_threshold_kwh: float
    total_consumed_kwh: float
    total_generated_kwh: float


class HouseholdOverview(BaseModel):
    rows: List[HouseholdRow]
    summary: Optional[OverviewSummary] = None
    registered_count: int
    active_count: int
    error: Optional[str] = None
