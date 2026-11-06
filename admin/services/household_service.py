import logging
from typing import Dict, Optional

import httpx
from pydantic import ValidationError

import data.models as models
from data.repositories.user_repository import UserRepository
from schemas.household import (
    EnergyOverview, EnergyStats, Highlight, HouseholdOverview, HouseholdRow, OverviewSummary,
)

logger = logging.getLogger(__name__)


class HouseholdService:
    def __init__(self, repo: UserRepository, energy_hub_url: str, timeout: float = 10.0):
        self.repo = repo
        self.energy_hub_url = energy_hub_url.rstrip("/")
        self.timeout = timeout

    def get_overview(self, window: str = "-24h") -> HouseholdOverview:
        users = self.repo.get_all()

        energy: Optional[EnergyOverview] = None
        error: Optional[str] = None
        try:
            energy = self._fetch_energy(window)
        except (httpx.HTTPError, ValidationError, ValueError):
            logger.warning("Energy hub unavailable", exc_info=True)
            error = "Energy hub is unreachable, showing registry data only."

        stats: Dict[str, EnergyStats] = {h.household_id: h for h in energy.households} if energy else {}

        rows = [self._registered_row(u, stats.get(u.household_id)) for u in users]
        registered_ids = {u.household_id for u in users}
        rows += [self._unregistered_row(s) for hid, s in stats.items() if hid not in registered_ids]

        names = {r.id: r.name for r in rows}
        return HouseholdOverview(
            rows=rows,
            summary=self._build_summary(energy, names) if energy else None,
            registered_count=len(users),
            active_count=sum(1 for r in rows if r.registered and r.stats),
            error=error,
        )

    # ---- helpers -----------------------------------------------------------
    def _fetch_energy(self, window: str) -> EnergyOverview:
        with httpx.Client(timeout=self.timeout) as client:
            r = client.get(f"{self.energy_hub_url}/households", params={"from": window})
            r.raise_for_status()
        return EnergyOverview.model_validate(r.json())

    @staticmethod
    def _registered_row(user: models.User, stats: Optional[EnergyStats]) -> HouseholdRow:
        return HouseholdRow(
            id=user.household_id,
            name=f"{user.first_name} {user.last_name}",
            email=user.email,
            location=user.household_location or "",
            type=(user.household_type or "").lower(),
            registered=True,
            stats=stats,
        )

    @staticmethod
    def _unregistered_row(stats: EnergyStats) -> HouseholdRow:
        # sending readings but missing from the registry
        return HouseholdRow(id=stats.household_id, name="Unregistered", type=stats.type,
                            registered=False, stats=stats)

    @staticmethod
    def _build_summary(energy: EnergyOverview, names: Dict[str, str]) -> OverviewSummary:
        s = energy.summary

        def highlight(h: EnergyStats, kwh: float) -> Highlight:
            return Highlight(id=h.household_id, name=names.get(h.household_id, h.household_id), kwh=kwh)

        return OverviewSummary(
            top_producer=highlight(s.top_producer, s.top_producer.generated_kwh) if s.top_producer else None,
            high_consumption=[highlight(h, h.consumed_kwh) for h in s.high_consumption],
            high_consumption_threshold_kwh=s.high_consumption_threshold_kwh,
            total_consumed_kwh=s.total_consumed_kwh,
            total_generated_kwh=s.total_generated_kwh,
        )