import logging, httpx
from datetime import datetime, timedelta, timezone
from typing import Dict, Optional, Tuple, List
from zoneinfo import ZoneInfo
from pydantic import ValidationError
import data.models as models
from data.repositories.user_repository import UserRepository
from schemas.household import (
    EnergyOverview, EnergyStats, Highlight, HouseholdOverview, HouseholdRow,
    OverviewSummary, Period, SilentEntry, Status,
)
from schemas.household import HouseholdPoint, CommunityChart


logger = logging.getLogger(__name__)

PERIOD_LABELS = {
    Period.DAY: "Today",
    Period.MONTH: "This month",
    Period.YEAR: "This year",
    Period.TOTAL: "All time",
}
EPOCH = datetime(1970, 1, 1, tzinfo=timezone.utc)
BUCKET_FORMATS = {"1h": "%d %b %H:%M", "1d": "%d %b", "1mo": "%b %Y"}


class HouseholdService:
    def __init__(self, repo: UserRepository, energy_hub_url: str, tz_name: str = "UTC",
                 silent_after_minutes: int = 60, timeout: float = 10.0):
        self.repo = repo
        self.energy_hub_url = energy_hub_url.rstrip("/")
        self.tz = ZoneInfo(tz_name)
        self.silent_after = timedelta(minutes=silent_after_minutes)
        self.timeout = timeout

    def get_overview(self, period: Period = Period.DAY) -> HouseholdOverview:
        users = self.repo.get_all()
        start, stop = self._window(period)

        energy: Optional[EnergyOverview] = None
        error: Optional[str] = None
        try:
            energy = self._fetch_energy(start, stop)
        except (httpx.HTTPError, ValidationError, ValueError):
            logger.warning("Energy hub unavailable", exc_info=True)
            error = "Energy hub is unreachable, showing registry data only."

        stats: Dict[str, EnergyStats] = {h.household_id: h for h in energy.households} if energy else {}
        now = datetime.now(timezone.utc)

        rows = [self._registered_row(u, stats.get(u.household_id), energy is not None, now) for u in users]
        registered_ids = {u.household_id for u in users}
        rows += [self._unregistered_row(s, now) for hid, s in stats.items() if hid not in registered_ids]

        registered = [r for r in rows if r.registered]
        names = {r.id: r.name for r in rows}
        active = sum(1 for r in registered if r.status == "active")
        return HouseholdOverview(
            period=period,
            period_label=PERIOD_LABELS[period],
            rows=rows,
            summary=self._build_summary(energy, names, registered) if energy else None,
            registered_count=len(users),
            active_count=active,
            reporting_pct=round(active / len(users) * 100, 1) if users else 0.0,
            silent_count=sum(1 for r in registered if r.status in ("silent", "never")),
            error=error,
            scatter=self._scatter(rows),
			community=self._community_chart(energy) if energy else None,
        )

	# time window
    def _window(self, period: Period) -> Tuple[datetime, datetime]:
        """Calendar window in the configured timezone, returned as UTC."""
        now = datetime.now(self.tz)
        midnight = now.replace(hour=0, minute=0, second=0, microsecond=0)
        if period is Period.DAY:
            start = midnight
        elif period is Period.MONTH:
            start = midnight.replace(day=1)
        elif period is Period.YEAR:
            start = midnight.replace(month=1, day=1)
        else:
            start = EPOCH
        return start.astimezone(timezone.utc), now.astimezone(timezone.utc)

    def _fetch_energy(self, start: datetime, stop: datetime) -> EnergyOverview:
        with httpx.Client(timeout=self.timeout) as client:
            r = client.get(f"{self.energy_hub_url}/households", params={"start": start.isoformat(), "stop": stop.isoformat()})
            r.raise_for_status()
        return EnergyOverview.model_validate(r.json())

    def _status(self, stats: Optional[EnergyStats], energy_ok: bool, now: datetime) -> Status:
        if not energy_ok:
            return "unknown"
        if stats is None:
            return "never"
        return "silent" if now - stats.last_seen > self.silent_after else "active"

    def _registered_row(self, user: models.User, stats: Optional[EnergyStats],
                        energy_ok: bool, now: datetime) -> HouseholdRow:
        return HouseholdRow(
            id=user.household_id,
            name=f"{user.first_name} {user.last_name}",
            email=user.email,
            location=user.household_location or "",
            type=(user.household_type or "").lower(),
            registered=True,
            status=self._status(stats, energy_ok, now),
            stats=stats,
        )

    def _unregistered_row(self, stats: EnergyStats, now: datetime) -> HouseholdRow:
        return HouseholdRow(id=stats.household_id, name="Unregistered", registered=False,
                            status=self._status(stats, True, now), stats=stats)

    @staticmethod
    def _build_summary(energy: EnergyOverview, names: Dict[str, str], registered: list) -> OverviewSummary:
        s = energy.summary

        def highlight(h: EnergyStats, kwh: float) -> Highlight:
            return Highlight(id=h.household_id, name=names.get(h.household_id, h.household_id), kwh=kwh)

        silent = sorted(
            (SilentEntry(id=r.id, name=r.name, last_seen=r.stats.last_seen if r.stats else None)
             for r in registered if r.status in ("silent", "never")),
            key=lambda e: e.last_seen or EPOCH,
        )

        return OverviewSummary(
            top_producer=highlight(s.top_producer, s.top_producer.generated_kwh) if s.top_producer else None,
            high_consumption=[highlight(h, h.consumed_kwh) for h in s.high_consumption],
            high_consumption_threshold_kwh=s.high_consumption_threshold_kwh,
            total_consumed_kwh=s.total_consumed_kwh,
            total_generated_kwh=s.total_generated_kwh,
            silent=silent,
            traded_kwh=s.traded_kwh,
            grid_import_kwh=s.grid_import_kwh,
            curtail_kwh=s.curtail_kwh,
            community_self_sufficiency_pct=s.community_self_sufficiency_pct,
            local_share_pct=s.local_share_pct,
            curtailment_rate_pct=s.curtailment_rate_pct,
        )

    @staticmethod
    def _scatter(rows: List[HouseholdRow]) -> List[HouseholdPoint]:
        """One dot per household that actually moved energy in the period."""
        return [
            HouseholdPoint(
                x=r.stats.consumed_kwh, y=r.stats.generated_kwh, id=r.id, name=r.name,
                group=r.type if r.registered and r.type in ("prosumer", "consumer") else "other",
            )
            for r in rows
            if r.stats and (r.stats.consumed_kwh > 0 or r.stats.generated_kwh > 0)
        ]

    def _community_chart(self, energy: EnergyOverview) -> CommunityChart:
        fmt = BUCKET_FORMATS.get(energy.bucket, "%d %b %H:%M")
        return CommunityChart(
            labels=[p.time.astimezone(self.tz).strftime(fmt) for p in energy.series],
            generation=[p.generation_kwh for p in energy.series],
            consumption=[p.consumption_kwh for p in energy.series],
            traded=[p.traded_kwh for p in energy.series],
        )
