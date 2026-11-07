from datetime import datetime
from typing import List, Literal, Optional

from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel


class _Camel(BaseModel):
	model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


class HubTransaction(_Camel):
	time: datetime
	seller: str
	buyer: str
	amount_kwh: float
	unit_price: float
	payment: float
	tx_hash: Optional[str] = None


class HubPage(_Camel):
	page: int
	page_size: int
	total: int
	total_pages: int
	items: List[HubTransaction]


class HubHouseholdSummary(_Camel):
	sold_kwh: float
	bought_kwh: float
	earned: float
	spent: float
	net: float
	sold_count: int
	bought_count: int


class HubSummary(_Camel):
	transactions: int
	energy_kwh: float
	value_settled: float
	avg_price: float
	largest_trade_kwh: float
	household: Optional[HubHouseholdSummary] = None


class HubGridSummary(_Camel):
	import_kwh: float
	export_kwh: float
	curtail_kwh: float
	local_share_pct: float


class HubTrader(_Camel):
	household_id: str
	kwh: float


class HubSeriesPoint(_Camel):
	time: datetime
	energy_kwh: float
	sold_kwh: float
	bought_kwh: float


class HubGridPoint(_Camel):
	time: datetime
	import_kwh: float
	export_kwh: float
	curtail_kwh: float


class HubSettlements(_Camel):
	bucket: str
	summary: HubSummary
	grid: HubGridSummary
	top_sellers: List[HubTrader] = []
	top_buyers: List[HubTrader] = []
	series: List[HubSeriesPoint]
	grid_series: List[HubGridPoint]
	transactions: HubPage


# ---- what the page renders ----
class TransactionRow(BaseModel):
	time: datetime
	seller_id: str
	seller_name: str
	buyer_id: str
	buyer_name: str
	amount_kwh: float
	unit_price: float
	payment: float
	tx_hash: Optional[str] = None
	role: Optional[Literal["sold", "bought"]] = None


class ChartData(BaseModel):
	labels: List[str]
	household: bool
	energy: List[float]
	sold: List[float]
	bought: List[float]
	grid_import: List[float]
	grid_export: List[float]
	grid_curtail: List[float]


class HouseholdOption(BaseModel):
	id: str
	name: str


class SettlementsPage(BaseModel):
	range_key: str
	range_label: str
	start_input: str
	end_input: str
	household: Optional[str] = None
	household_name: Optional[str] = None
	data: Optional[HubSettlements] = None
	rows: List[TransactionRow] = []
	chart: Optional[ChartData] = None
	households: List[HouseholdOption] = []
	notices: List[str] = []
	error: Optional[str] = None