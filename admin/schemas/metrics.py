from typing import Annotated, Optional
from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel


# This is a "rate" in the sense of a fraction, not a time-based rate. It is always between 0 and 1.
# Used to annotate fields in the metrics models that are rates, so that we can validate them and generate OpenAPI docs.
Rate = Annotated[float, Field(ge=0, le=1)]



class _Camel(BaseModel):
    """EnergyHub sends camelCase; we use snake_case in Python."""
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


class IndependentProductionMetrics(_Camel):
    """Claim 1 - the community covers its own demand with local production."""
    self_consumption_rate: Rate   # sum(min(gen, cons)) / sum(gen)  – own use only, no P2P
    self_sufficiency_rate: Rate   # (own use + p2p bought) / sum(cons)
    grid_reliance_rate: Rate      # sum(grid import) / sum(cons)  – measured, not 1-SSR
    p2p_trade_volume: float = Field(alias="p2pTradeVolume", ge=0)   # kWh sold between households
    p2p_participation: int = Field(alias="p2pParticipation", ge=0)  # COUNT of distinct sellers (not a rate)
    autarky_hours: int = Field(ge=0)  # count of household-timesteps with grid import == 0


class CurtailmentReductionMetrics(_Camel):
    """Claim 2 - P2P trading gives surplus energy somewhere to go."""
    curtailment_events_frequency: int = Field(ge=0)  # count of household-timesteps with curtail > 0
    curtailment_rate: Rate        # curtailed energy / generated energy
    total_curtailment: float = Field(ge=0)           # kWh wasted
    surplus_absorbed_by_p2p: Rate  # P2P volume / total surplus


class CO2ReductionMetrics(_Camel):
    """Claim 3 - local renewables displace grid electricity and its CO2."""
    total_co2: float = Field(alias="totalCO2", ge=0)  # kg EMITTED = grid import x 0.5 (placeholder factor)
    co2_per_household: float = Field(ge=0)
    renewable_fraction_of_load: Rate


class SystemMetrics(_Camel):
    independent_production: IndependentProductionMetrics = Field(alias="independentProductionClaimMetrics")
    curtailment_reduction: CurtailmentReductionMetrics = Field(alias="curtailmentReductionClaimMetrics")
    co2_reduction: CO2ReductionMetrics = Field(alias="co2ReductionClaimMetrics")

    @property
    def household_count(self) -> Optional[int]:
        """Derived: totalCO2 / co2PerHousehold. Better: have the energyhub send householdCount."""
        co = self.co2_reduction
        return round(co.total_co2 / co.co2_per_household) if co.co2_per_household else None

    @property
    def energy_balance(self) -> Optional[dict]:
        """Back-calculated kWh breakdown. DERIVED, not measured:
        generation = total_curtailment / curtailment_rate."""
        ip, cr = self.independent_production, self.curtailment_reduction
        if not cr.curtailment_rate:
            return None
        gen = cr.total_curtailment / cr.curtailment_rate
        self_used = gen * ip.self_consumption_rate
        p2p, curtailed = ip.p2p_trade_volume, cr.total_curtailment
        # SSR = (own use + p2p bought) / load  ->  load = (own use + p2p) / SSR
        load = (self_used + p2p) / ip.self_sufficiency_rate if ip.self_sufficiency_rate else None
        return {
            "generation": gen,
            "self_used": self_used,
            "p2p": p2p,
            "curtailed": curtailed,
            "other": max(gen - self_used - p2p - curtailed, 0),
            "load": load,
            "grid_import": load * ip.grid_reliance_rate if load else None,
        }


# ---- Baseline comparison (used later) -------------------------------------
HIGHER_IS_BETTER = {
    "self_consumption_rate": True, "self_sufficiency_rate": True,
    "grid_reliance_rate": False, "p2p_trade_volume": True,
    "p2p_participation": True, "autarky_hours": True,
    "curtailment_events_frequency": False, "curtailment_rate": False,
    "total_curtailment": False, "surplus_absorbed_by_p2p": True,
    "total_co2": False, "co2_per_household": False,  # emitted CO2: lower is better
    "renewable_fraction_of_load": True,
}


class MetricDelta(BaseModel):
    claim: str
    metric: str
    scenario: float
    baseline: float
    delta: float
    higher_is_better: bool
    improved: Optional[bool]


def compare_metrics(scenario: SystemMetrics, baseline: SystemMetrics) -> list[MetricDelta]:
    rows = []
    for claim in ("independent_production", "curtailment_reduction", "co2_reduction"):
        for (name, s), (_, b) in zip(getattr(scenario, claim), getattr(baseline, claim)):
            d = s - b
            hib = HIGHER_IS_BETTER[name]
            rows.append(MetricDelta(
                claim=claim, metric=name, scenario=s, baseline=b, delta=d,
                higher_is_better=hib,
                improved=None if d == 0 else (d > 0) == hib,
            ))
    return rows