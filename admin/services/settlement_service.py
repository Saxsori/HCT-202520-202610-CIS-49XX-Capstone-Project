import logging, re, httpx
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Optional, Tuple
from zoneinfo import ZoneInfo
from pydantic import ValidationError
from data.repositories.user_repository import UserRepository
from schemas.settlement import (
	ChartData, HouseholdOption, HubSettlements, SettlementsPage, TransactionRow,
)


logger = logging.getLogger(__name__)

RANGE_LABELS = {
	"today": "Today",
	"7d": "Last 7 days",
	"30d": "Last 30 days",
	"month": "This month",
	"year": "This year",
	"custom": "Custom range",
}
INPUT_FMT = "%Y-%m-%dT%H:%M"
BUCKET_FORMATS = {"1h": "%d %b %H:%M", "1d": "%d %b", "1mo": "%b %Y"}
MAX_RANGE = timedelta(days=366)


class SettlementService:
	def __init__(self, repo: UserRepository, energy_hub_url: str, tz_name: str = "UTC",
				 page_size: int = 20, timeout: float = 10.0):
		self.repo = repo
		self.energy_hub_url = energy_hub_url.rstrip("/")
		self.tz = ZoneInfo(tz_name)
		self.page_size = page_size
		self.timeout = timeout


	def get_page(self, range_key: str, start: Optional[str], end: Optional[str],
				 household_query: Optional[str], page: int) -> SettlementsPage:
		users = self.repo.get_all()
		names: Dict[str, str] = {u.household_id: f"{u.first_name} {u.last_name}" for u in users}
		notices: List[str] = []

		key = range_key if range_key in RANGE_LABELS else "today"
		try:
			win_start, win_end = self._window(key, start, end)
		except ValueError as e:
			notices.append(f"{e} Showing today instead.")
			key = "today"
			win_start, win_end = self._window("today", None, None)

		household: Optional[str] = None
		if household_query and household_query.strip():
			household = self._resolve_household(household_query.strip(), users)
			if household is None:
				notices.append(f'No single household matches "{household_query.strip()}", showing everyone.')

		result = SettlementsPage(
			range_key=key,
			range_label=RANGE_LABELS[key],
			start_input=win_start.strftime(INPUT_FMT),
			end_input=win_end.strftime(INPUT_FMT),
			household=household,
			household_name=names.get(household) if household else None,
			households=[HouseholdOption(id=hid, name=n) for hid, n in sorted(names.items())],
			notices=notices,
		)

		try:
			data = self._fetch(win_start, win_end, household, page)
		except (httpx.HTTPError, ValidationError, ValueError):
			logger.warning("Energy hub unavailable", exc_info=True)
			result.error = "Energy hub is unreachable, no settlement data available."
			return result

		result.data = data
		result.rows = [self._row(t, names, household) for t in data.transactions.items]
		result.chart = self._chart(data, household)
		return result


	def _window(self, key: str, start: Optional[str], end: Optional[str]) -> Tuple[datetime, datetime]:
		"""Window in the configured timezone. Raises ValueError for a bad custom range."""
		now = datetime.now(self.tz)
		midnight = now.replace(hour=0, minute=0, second=0, microsecond=0)

		if key == "7d":
			return now - timedelta(days=7), now
		if key == "30d":
			return now - timedelta(days=30), now
		if key == "month":
			return midnight.replace(day=1), now
		if key == "year":
			return midnight.replace(month=1, day=1), now
		if key == "custom":
			try:
				s = datetime.fromisoformat(start or "").replace(tzinfo=self.tz)
				e = datetime.fromisoformat(end or "").replace(tzinfo=self.tz)
			except ValueError:
				raise ValueError("Enter a valid start and end.")
			if s >= e:
				raise ValueError("Start must be before end.")
			if e - s > MAX_RANGE:
				raise ValueError("The range is limited to 366 days.")
			return s, e
		return midnight, now


	@staticmethod
	def _resolve_household(query: str, users) -> Optional[str]:
		q = query.lower()
		for u in users:
			if u.household_id.lower() == q:
				return u.household_id
		matches = [u for u in users if q in f"{u.first_name} {u.last_name}".lower() or q in u.email.lower()]
		if len(matches) == 1:
			return matches[0].household_id
		# an id we have no registry entry for (e.g. an unregistered household that still sends readings)
		return query.upper() if re.fullmatch(r"HH-\d+", query, re.IGNORECASE) else None


	def _fetch(self, start: datetime, end: datetime, household: Optional[str], page: int) -> HubSettlements:
		params = {
			"start": start.astimezone(timezone.utc).isoformat(),
			"stop": end.astimezone(timezone.utc).isoformat(),
			"page": page,
			"pageSize": self.page_size,
		}
		if household:
			params["household"] = household
		with httpx.Client(timeout=self.timeout) as client:
			r = client.get(f"{self.energy_hub_url}/settlements", params=params)
			r.raise_for_status()
		return HubSettlements.model_validate(r.json())


	def _row(self, t, names: Dict[str, str], household: Optional[str]) -> TransactionRow:
		role = None
		if household:
			role = "sold" if t.seller == household else "bought"
		return TransactionRow(
			time=t.time.astimezone(self.tz),
			seller_id=t.seller, seller_name=names.get(t.seller, "Unregistered"),
			buyer_id=t.buyer, buyer_name=names.get(t.buyer, "Unregistered"),
			amount_kwh=t.amount_kwh, unit_price=t.unit_price, payment=t.payment,
			tx_hash=t.tx_hash, role=role,
		)


	def _chart(self, data: HubSettlements, household: Optional[str]) -> ChartData:
		fmt = BUCKET_FORMATS.get(data.bucket, "%d %b %H:%M")
		grid = {p.time: p for p in data.grid_series}

		def g(p, attr):
			return getattr(grid[p.time], attr) if p.time in grid else 0.0

		return ChartData(
			labels=[p.time.astimezone(self.tz).strftime(fmt) for p in data.series],
			household=bool(household),
			energy=[p.energy_kwh for p in data.series],
			sold=[p.sold_kwh for p in data.series],
			bought=[p.bought_kwh for p in data.series],
			grid_import=[g(p, "import_kwh") for p in data.series],
			grid_export=[g(p, "export_kwh") for p in data.series],
			grid_curtail=[g(p, "curtail_kwh") for p in data.series],
		)