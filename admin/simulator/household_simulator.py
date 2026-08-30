#!/usr/bin/env python3
"""
Simulate a household (consumer or prosumer) sending realistic energy data
to the Node.js Express server (POST /energy).

Data is based on hourly load + PV profiles, with sub‑hour random noise
to make each message unique.
"""

import os
import sys
import time
import random
import requests
import numpy as np
import pandas as pd
from datetime import datetime, timezone, timedelta


SERVER_URL = os.environ.get("RELAYER_URL", "http://relayer:3000/energy")
HOUSEHOLD_ID = os.environ.get("HOUSEHOLD_ID", "HH-00")
HOUSEHOLD_TYPE = os.environ.get("HOUSEHOLD_TYPE", "consumer").lower()
SEND_INTERVAL = float(os.environ.get("SEND_INTERVAL_SECONDS", 10))


def validate_config():
    if not HOUSEHOLD_ID:
        print("ERROR: HOUSEHOLD_ID environment variable not set.")
        sys.exit(1)
    if HOUSEHOLD_TYPE not in ("prosumer", "consumer"):
        print(f"ERROR: HOUSEHOLD_TYPE must be 'prosumer' or 'consumer', got '{HOUSEHOLD_TYPE}'")
        sys.exit(1)


# ---------------------------- Profile Generation ----------------------------
# Generate synthetic load and PV generation profiles for a given year. The load profile is based on either demandlib (if installed) or a synthetic curve, 
# while the PV generation profile accounts for seasonal and daily variations, as well as random cloud cover.
# the generated profiles are returned as two pandas Series indexed by hourly timestamps for the specified year.
def generate_yearly_profiles(year=2026, peak_power=4.0):
    hours = pd.date_range(start=f'{year}-01-01', end=f'{year+1}-01-01', freq='h', inclusive='left')
    
    # ---- Load (Consumption) ----
    try:
        from demandlib import bdew
        e_slp = bdew.ElecSlp(year=year, holidays=[])
        annual_demand = {'h0': 4000}
        load_15min = e_slp.get_scaled_power_profiles(annual_demand)
        consumption_kw = load_15min['h0'].resample('h').mean()
        print("✅ Loaded realistic load profile from demandlib.")
    except ImportError:
        print("⚠️ demandlib not installed. Using synthetic load curve.")
        base = 0.3
        morning = 0.6 * np.exp(-((hours.hour - 8) % 24)**2 / 4)
        evening = 1.0 * np.exp(-((hours.hour - 19) % 24)**2 / 6)
        noise = 0.1 * np.random.randn(len(hours))
        consumption_kw = pd.Series(base + morning + evening + noise, index=hours)
        consumption_kw = consumption_kw.clip(lower=0.1)
    
    # ---- Solar PV (unchanged) ----
    doy = pd.Series(hours.dayofyear, index=hours)
    hour_of_day = pd.Series(hours.hour, index=hours)
    season_factor = 0.5 + 0.5 * np.sin(2 * np.pi * (doy - 80) / 365)
    sun_angle = np.exp(-((hour_of_day - 12) / 3.5)**2)
    pv_clear = (peak_power * season_factor * sun_angle).clip(lower=0)
    np.random.seed(42)
    cloud_base = 0.6 + 0.4 * np.random.rand(len(hours))
    cloud_factor = pd.Series(cloud_base, index=hours).rolling(window=3, center=True, min_periods=1).mean()
    cloud_factor = cloud_factor.clip(lower=0.3, upper=1.0)
    generation_kw = (pv_clear * cloud_factor).clip(lower=0)
    
    return consumption_kw, generation_kw



current_year = datetime.now(timezone.utc).year
CONSUMPTION_SERIES, GENERATION_SERIES = generate_yearly_profiles(year=current_year)


# ---------------------------- Simulation Logic ----------------------------
# This function is called every SEND_INTERVAL seconds to get the current consumption and generation values.
# The generation is set to 0 for pure consumers, while prosumers will have both consumption and generation values.
# The generation is vased on a synthetic PV profile that takes into account seasonal and daily variations, as well as random cloud cover.	
# While the consumption is based on either a realistic load profile from demandlib (if available) or a synthetic load curve.
# and all values are adjusted with a random ±10% fluctuation to make each reading unique.
# This function also ensures that the consumption and generation values are within realistic bounds (consumption >= 0.1 kW, generation >= 0 kW).
# and the pre-computed profiles for the current year are used to generate the values.
def get_data_for_now():
    """Return consumption (kW) and generation (kW) for the current UTC hour
       plus a random ±10% fluctuation to make each reading unique.
    """
    now = datetime.now(timezone.utc)
    current_hour = now.replace(minute=0, second=0, microsecond=0)
    
    try:
        base_cons = CONSUMPTION_SERIES.loc[current_hour]
        base_gen = GENERATION_SERIES.loc[current_hour]
    except KeyError:
        # Fallback for year boundaries
        start_of_year = datetime(current_year, 1, 1, tzinfo=timezone.utc)
        hours_since_start = (now - start_of_year).total_seconds() / 3600
        idx = int(hours_since_start) % 8760
        base_cons = CONSUMPTION_SERIES.iloc[idx]
        base_gen = GENERATION_SERIES.iloc[idx]

    # Sub‑hour noise (±10%)
    cons_noise = 1.0 + 0.1 * (2 * random.random() - 1)
    gen_noise = 1.0 + 0.1 * (2 * random.random() - 1)

    consumption = base_cons * cons_noise
    generation = base_gen * gen_noise

    # Ensure realistic bounds
    consumption = max(0.1, consumption)
    generation = max(0.0, generation)

    return float(consumption), float(generation)


def send_energy_status(consumption, generation, timestamp):
    payload = {
        "householdId": HOUSEHOLD_ID,
        "consumption": consumption,
        "generation": generation,
        "timestamp": timestamp
    }
    try:
        response = requests.post(SERVER_URL, json=payload, timeout=2)
        if response.status_code >= 200 and response.status_code < 300:
            print(f"[OK] {HOUSEHOLD_ID}: cons={consumption:.2f}kW, gen={generation:.2f}kW")
        else:
            print(f"[ERROR] {HOUSEHOLD_ID}: HTTP {response.status_code} - {response.text}")
    except Exception as e:
        print(f"[EXCEPTION] {HOUSEHOLD_ID}: {str(e)}")


def main():
    validate_config()
    print(f"Starting simulation for household '{HOUSEHOLD_ID}' of type '{HOUSEHOLD_TYPE}'")
    print(f"Sending data to {SERVER_URL} every {SEND_INTERVAL}s")
    print(f"Using pre‑computed profiles for year {current_year}")
    print("Each reading includes ±10% random noise for sub‑hour variation.")

    while True:
        now = datetime.now(timezone.utc)
        timestamp_ms = int(now.timestamp() * 1000)

        consumption, generation = get_data_for_now()

        # If pure consumer, override generation to 0
        if HOUSEHOLD_TYPE == "consumer":
            generation = 0.0

        send_energy_status(consumption, generation, timestamp_ms)
        time.sleep(SEND_INTERVAL)


if __name__ == "__main__":
    main()
