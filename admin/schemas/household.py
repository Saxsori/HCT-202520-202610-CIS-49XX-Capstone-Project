from datetime import datetime
from enum import Enum
from typing import List, Literal, Optional
from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel
 


class Period(str, Enum):
    DAY = "day"
    MONTH = "month"
    YEAR = "year"
    TOTAL = "total"


Status = Literal["active", "silent", "never", "unknown"]


# camelCase on the wire, snake_case in Python
class _CamelModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


class EnergyStats(_CamelModel):
    household_id: str
    consumed_kwh: float
    generated_kwh: float
    net_kwh: float
    self_sufficiency_pct: float
    last_seen: datetime


class EnergySummary(_CamelModel):
	total_consumed_kwh: float
	total_generated_kwh: float
	high_consumption_threshold_kwh: float
	high_consumption: List[EnergyStats]
	top_producer: Optional[EnergyStats] = None
	traded_kwh: float
	grid_import_kwh: float
	curtail_kwh: float
	community_self_sufficiency_pct: float
	local_share_pct: float
	curtailment_rate_pct: float


class EnergyOverview(_CamelModel):
    households: List[EnergyStats]
    summary: EnergySummary


# used in page rendering
class HouseholdRow(BaseModel):
    id: str
    name: str
    email: str = ""
    location: str = ""
    type: str = ""
    registered: bool = True
    status: Status
    stats: Optional[EnergyStats] = None


class Highlight(BaseModel):
    id: str
    name: str
    kwh: float


class SilentEntry(BaseModel):
    id: str
    name: str
    last_seen: Optional[datetime] = None


class OverviewSummary(BaseModel):
	top_producer: Optional[Highlight] = None
	high_consumption: List[Highlight] = []
	high_consumption_threshold_kwh: float
	total_consumed_kwh: float
	total_generated_kwh: float
	silent: List[SilentEntry] = []
	traded_kwh: float
	grid_import_kwh: float
	curtail_kwh: float
	community_self_sufficiency_pct: float
	local_share_pct: float
	curtailment_rate_pct: float	


class HouseholdPoint(BaseModel):
    x: float # consumed kWh
    y: float # generated kWh
    id: str
    name: str
    group: Literal["prosumer", "consumer", "other"]


class CommunityPoint(_CamelModel):
    time: datetime
    generation_kwh: float
    consumption_kwh: float
    traded_kwh: float


class EnergyOverview(_CamelModel):
    households: List[EnergyStats]
    summary: EnergySummary
    bucket: str
    series: List[CommunityPoint]


class CommunityChart(BaseModel):
    labels: List[str]
    generation: List[float]
    consumption: List[float]
    traded: List[float]


class HouseholdOverview(BaseModel):
	period: Period
	period_label: str
	rows: List[HouseholdRow]
	summary: Optional[OverviewSummary] = None
	registered_count: int
	active_count: int
	silent_count: int
	error: Optional[str] = None
	reporting_pct: float = 0.0
	scatter: List[HouseholdPoint] = []
	community: Optional[CommunityChart] = None
