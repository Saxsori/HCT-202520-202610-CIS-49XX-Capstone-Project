from datetime import datetime
from typing import Optional

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel


class _Camel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


class Context(_Camel):
    emission_factor_kg_per_kwh: float
    emission_factor_source: str = "placeholder"
    emission_factor_year: Optional[int] = None
    timezone: str = "UTC"
    timestep_minutes: int = 60
    analysis_window_days: int = 4
    data_from: Optional[datetime] = None
    data_to: Optional[datetime] = None
    households_with_data: int = 0


class Day(_Camel):
    transfer_kwh: float
    tx_count: int
    tx_count_yesterday_so_far: int
    pending_count: int
    oldest_pending_at: Optional[datetime] = None


class Hourly(_Camel):
    transfer_kwh: list[float]
    tx_count: list[float]


class Settlement(_Camel):
    time: datetime
    from_id: str = Field(alias="from")
    to_id: str = Field(alias="to")
    amount: float
    tx_hash: Optional[str] = None
    status: str = "pending"


class TopTrader(_Camel):
    household_id: str
    kwh: float


class DataChecks(_Camel):
    p2p_bought_kwh: float = Field(alias="p2pBoughtKwh")
    p2p_sold_kwh: float = Field(alias="p2pSoldKwh")
    ssr_plus_grid_reliance: float


class DashboardPayload(_Camel):
    generated_at: datetime
    context: Context
    day: Day
    hourly: Hourly
    recent: list[Settlement]
    top_sellers: list[TopTrader]
    top_buyers: list[TopTrader]
    data_checks: DataChecks


class HouseholdCounts(BaseModel):
    """Comes from the admin DB, not the energyhub (deactivation is an admin state)."""
    total: int
    active: int

    @property
    def deactivated(self) -> int:
        return self.total - self.active
