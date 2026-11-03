#!/usr/bin/env python3
"""
HEDGE -> EnergyHub simulator

Layer 1  Data engine        HedgeEngine (real HEDGE) / MockEngine (synthetic, for testing)
Layer 2  Wrapper / loop     build_households() + simulate()
Layer 3  EnergyHub client     EnergyHubClient (HTTP POST, retries, dry-run)

Settings precedence (highest first):
  command-line flags  >  environment variables  >  config.yaml  >  built-in defaults
Environment variables: ENERGYHUB_URL, ENERGYHUB_TOKEN, HEDGE_PATH, SIM_CONFIG
"""
import argparse
import itertools
import json
import logging
import os
import signal
import sys
import time
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

import numpy as np
import yaml

log = logging.getLogger("sim")

DEFAULTS = {
    "url": None, "token": None, "timeout": 10, "retries": 3,
    "households": None, "consumers": 3, "prosumers": 2, "days": 1, "start_date": None, "delay": 0.0, "interval_seconds": 0.0,
    "dry_run": False, "mock": False, "seed": 0,
    "hedge_path": None, "failed_path": "failed.jsonl",
}


# --------------------------------------------------------------------------- #
# Layer 1: data engines
# --------------------------------------------------------------------------- #
class HedgeEngine:
    """Wraps HEDGE. Returns (loads, pv) arrays of shape (n_homes, n_intervals_per_day), kWh."""

    def __init__(self, n_homes: int, hedge_path: str):
        hedge_path = os.path.abspath(os.path.expanduser(hedge_path))
        if not os.path.isfile(os.path.join(hedge_path, "src", "hedge.py")):
            raise SystemExit(f"No src/hedge.py in {hedge_path}; check hedge_path")
        # HEDGE imports itself as `src.*` and reads config_parameters/ and data/ with
        # relative paths, so it must be importable and be the working directory.
        sys.path.insert(0, hedge_path)
        os.chdir(hedge_path)
        from src.hedge import HEDGE

        self._hedge = HEDGE(n_homes)
        self.n_homes = n_homes

    def next_day(self):
        day = self._hedge.make_next_day()
        loads = np.asarray(day["loads"], dtype=float)
        # 'gen' is absent if PV isn't in data_types in hedge_config.yaml
        pv = np.asarray(day["gen"], dtype=float) if "gen" in day else np.zeros_like(loads)
        return loads, pv


class MockEngine:
    """Synthetic stand-in so you can test the energyhub side without HEDGE."""

    def __init__(self, n_homes: int, intervals: int = 24, seed: int = 0):
        self.n_homes, self.n = n_homes, intervals
        self.rng = np.random.default_rng(seed)
        self.scale = self.rng.uniform(0.6, 1.6, size=(n_homes, 1))

    def next_day(self):
        h = np.arange(self.n) * 24 / self.n
        base = 0.3 + 0.5 * np.exp(-((h - 19) ** 2) / 6) + 0.25 * np.exp(-((h - 7.5) ** 2) / 4)
        loads = self.scale * base * self.rng.uniform(0.8, 1.2, size=(self.n_homes, self.n))
        sun = np.clip(np.sin((h - 6) / 12 * np.pi), 0, None)
        pv = self.scale * 1.5 * sun * self.rng.uniform(0.5, 1.0)
        return loads, pv * np.ones((self.n_homes, 1))


# --------------------------------------------------------------------------- #
# Layer 2: customisation + looping wrapper
# --------------------------------------------------------------------------- #
@dataclass
class Household:
    id: str
    kind: str  # "consumer" (load only) or "prosumer" (load + PV)


def build_households(n_consumers: int, n_prosumers: int):
    homes = [Household(f"consumer_{i + 1:03d}", "consumer") for i in range(n_consumers)]
    homes += [Household(f"prosumer_{i + 1:03d}", "prosumer") for i in range(n_prosumers)]
    return homes


def parse_households(entries):
    """Build households from the config.yaml `households:` list."""
    if not isinstance(entries, list) or not entries:
        raise ValueError("`households` must be a non-empty list of {id, type} entries")
    homes, seen = [], set()
    for n, e in enumerate(entries, 1):
        if not isinstance(e, dict) or e.get("id") in (None, ""):
            raise ValueError(f"households entry #{n} needs an `id`")
        hid, kind = str(e["id"]), str(e.get("type", "consumer")).lower()
        if kind not in ("consumer", "prosumer"):
            raise ValueError(f"household {hid!r}: type must be consumer or prosumer, got {kind!r}")
        if hid in seen:
            raise ValueError(f"duplicate household id {hid!r}")
        seen.add(hid)
        homes.append(Household(hid, kind))
    return homes


def simulate(engine, households, days: int, start: datetime):
    """Yield one reading per household per interval, ordered by time. days=0 runs forever."""
    for d in (itertools.count() if days == 0 else range(days)):
        loads, pv = engine.next_day()
        n_int = loads.shape[1]
        step = timedelta(hours=24 / n_int)
        day0 = start + timedelta(days=d)
        for t in range(n_int):
            ts = day0 + t * step
            for i, h in enumerate(households):
                consumption = float(loads[i, t])
                generation = float(pv[i, t]) if h.kind == "prosumer" else 0.0
                # Matches the energyhub's EnergyUpdate interface exactly (no extra fields)
                yield {
                    "timestamp": ts.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                    "consumption": round(consumption, 5),   # kWh in this interval
                    "generation": round(generation, 5),     # kWh in this interval (0 for consumers)
                    "householdId": h.id,
                }


# --------------------------------------------------------------------------- #
# Layer 3: energyhub client
# --------------------------------------------------------------------------- #
class EnergyHubClient:
    def __init__(self, url=None, token=None, timeout=10, retries=3, dry_run=False,
                 failed_path="failed.jsonl"):
        self.url, self.timeout, self.retries, self.dry_run = url, timeout, retries, dry_run
        self.sent = self.failed = 0
        self.failed_path = failed_path
        if not dry_run:
            import requests

            self.session = requests.Session()
            self.session.headers["Content-Type"] = "application/json"
            if token:
                self.session.headers["Authorization"] = f"Bearer {token}"

    def send(self, payload: dict) -> bool:
        if self.dry_run:
            print(json.dumps(payload))
            self.sent += 1
            return True
        for attempt in range(1, self.retries + 1):
            try:
                r = self.session.post(self.url, json=payload, timeout=self.timeout)
                if r.status_code < 300:
                    self.sent += 1
                    return True
                log.warning("HTTP %s (attempt %d/%d): %s", r.status_code, attempt,
                            self.retries, r.text[:200])
            except Exception as e:  # network errors, timeouts
                log.warning("Request error (attempt %d/%d): %s", attempt, self.retries, e)
            time.sleep(min(2 ** attempt * 0.25, 5))  # backoff
        self.failed += 1
        with open(self.failed_path, "a") as f:  # keep failures so you can replay them
            f.write(json.dumps(payload) + "\n")
        return False


# --------------------------------------------------------------------------- #
# Settings + CLI
# --------------------------------------------------------------------------- #
def load_settings():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    p.add_argument("--config", default=os.environ.get("SIM_CONFIG", "config.yaml"))
    p.add_argument("--url"), p.add_argument("--token")
    p.add_argument("--consumers", type=int), p.add_argument("--prosumers", type=int)
    p.add_argument("--days", type=int, help="0 = run forever")
    p.add_argument("--start-date"), p.add_argument("--delay", type=float)
    p.add_argument("--interval-seconds", type=float,
                   help="real seconds between simulated timestamps (3600 = one simulated hour per real hour)")
    p.add_argument("--timeout", type=float), p.add_argument("--retries", type=int)
    p.add_argument("--hedge-path"), p.add_argument("--seed", type=int)
    p.add_argument("--dry-run", action="store_true", default=None)
    p.add_argument("--mock", action="store_true", default=None)
    args = p.parse_args()

    s = dict(DEFAULTS)
    cfg = {}
    if os.path.exists(args.config):
        with open(args.config) as f:
            cfg = yaml.safe_load(f) or {}
        for section in ("energyhub", "simulation"):
            s.update({k: v for k, v in (cfg.get(section) or {}).items() if k in DEFAULTS})
    else:
        log.warning("Config file %s not found; using defaults", args.config)

    s["households"] = cfg.get("households")

    for env, key in (("ENERGYHUB_URL", "url"), ("ENERGYHUB_TOKEN", "token"), ("HEDGE_PATH", "hedge_path")):
        if os.environ.get(env):  # empty values are treated as unset
            s[key] = os.environ[env]
    for key in DEFAULTS:
        v = getattr(args, key, None)
        if v is not None:
            s[key] = v

    if not s["dry_run"] and not s["url"]:
        p.error("energyhub url is required (config.yaml, ENERGYHUB_URL or --url) unless dry_run is set")
    if not s["mock"] and not s["hedge_path"]:
        p.error("hedge_path is required (config.yaml, HEDGE_PATH or --hedge-path) unless mock is set")
    # --consumers/--prosumers on the command line override the households list in the config
    if args.consumers is not None or args.prosumers is not None:
        s["households"] = None
    try:
        s["_homes"] = (parse_households(s["households"]) if s["households"]
                       else build_households(s["consumers"], s["prosumers"]))
    except ValueError as e:
        p.error(str(e))
    if not s["_homes"]:
        p.error("need at least one household")
    return s


def main():
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    s = load_settings()

    def _stop(*_):  # lets `docker stop` (SIGTERM) end cleanly with a summary
        raise KeyboardInterrupt
    signal.signal(signal.SIGTERM, _stop)

    failed_path = os.path.abspath(s["failed_path"])  # resolve before HEDGE changes the cwd
    households = s["_homes"]
    engine = (MockEngine(len(households), seed=s["seed"]) if s["mock"]
              else HedgeEngine(len(households), s["hedge_path"]))
    start = (datetime.strptime(str(s["start_date"]), "%Y-%m-%d").replace(tzinfo=timezone.utc)
             if s["start_date"]
             else datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0))
    client = EnergyHubClient(s["url"], s["token"], s["timeout"], s["retries"], s["dry_run"], failed_path)

    n_pro = sum(h.kind == "prosumer" for h in households)
    log.info("%d consumers + %d prosumers, %s day(s) -> %s", len(households) - n_pro, n_pro,
             s["days"] or "unlimited", "dry-run" if s["dry_run"] else s["url"])
    interval, t0, slot, last_ts = s["interval_seconds"], None, -1, None
    try:
        for reading in simulate(engine, households, s["days"], start):
            if reading["timestamp"] != last_ts:  # first reading of a new timestamp
                last_ts, slot = reading["timestamp"], slot + 1
                if slot == 0:
                    t0 = time.monotonic()
                elif interval:
                    # Wait until a fixed schedule slot, so the cadence doesn't drift with send time
                    wait = t0 + slot * interval - time.monotonic()
                    if wait > 0:
                        log.info("Next timestamp %s in %.0fs", last_ts, wait)
                        time.sleep(wait)
                    else:
                        log.warning("Sending is slower than interval_seconds; running %.0fs late", -wait)
            client.send(reading)
            if s["delay"]:
                time.sleep(s["delay"])  # pause between households within the same timestamp
    except KeyboardInterrupt:
        log.info("Stopped")
    log.info("Done. sent=%d failed=%d", client.sent, client.failed)
    sys.exit(1 if client.failed else 0)


if __name__ == "__main__":
    main()