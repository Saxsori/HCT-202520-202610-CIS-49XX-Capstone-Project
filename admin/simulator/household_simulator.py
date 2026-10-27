#!/usr/bin/env python3
"""
Simulate a household sending energy status to the Node.js Express server (POST /energy).
1 step = 1 simulated hour, so kW values equal kWh per step.
"""
import os
import sys
import time
import math
import random
import requests
from datetime import datetime, timezone


# Configuration
SERVER_URL = os.environ.get("RELAYER_URL_DOCKER", "http://relayer:3000/energy")
HOUSEHOLD_ID = os.environ.get("HOUSEHOLD_ID")
HOUSEHOLD_TYPE = os.environ.get("HOUSEHOLD_TYPE", "consumer").lower()

# real seconds per simulated hour (60 = 1 real minute is 1 simulated hour)
STEP_SECONDS = float(os.environ.get("SEND_INTERVAL_SECONDS", 60))
PV_PEAK_KW = float(os.environ.get("PV_PEAK_KW", 4.0))      # prosumer panel size
LOAD_SCALE = float(os.environ.get("LOAD_SCALE", 1.0))      # make a household bigger/smaller


def validate_config():
    if not HOUSEHOLD_ID:
        print("ERROR: HOUSEHOLD_ID environment variable not set.")
        sys.exit(1)
    if HOUSEHOLD_TYPE not in ("prosumer", "consumer"):
        print(f"ERROR: HOUSEHOLD_TYPE must be 'prosumer' or 'consumer', got '{HOUSEHOLD_TYPE}'")
        sys.exit(1)


def sim_hour():
    """Simulated hour of day (0-23). Derived from the wall clock, so all containers agree."""
    return int(time.time() // STEP_SECONDS) % 24


def bump(h, center, width):
    return math.exp(-((h - center) ** 2) / (2 * width ** 2))


def generate_energy_data(h):
    """Realistic consumption and generation (kW for one simulated hour)."""
    # Load: small base + morning peak (8h) + evening peak (19h), with noise
    load = 0.4 + 0.8 * bump(h, 8, 1.5) + 1.5 * bump(h, 19, 2.0)
    consumption = round(load * LOAD_SCALE * random.uniform(0.85, 1.15), 2)

    generation = 0.0
    if HOUSEHOLD_TYPE == "prosumer":
        # PV: zero at night, bell shape peaking at 12h, random cloud factor
        # sun = max(0.0, math.sin(math.pi * (h + 0.5 - 6) / 12))
        # generation = round(PV_PEAK_KW * sun * random.uniform(0.6, 1.0), 2)
        # for testing, let's lave it always generate some energy during the day, even at night
        
        generation = round(PV_PEAK_KW * random.uniform(0.6, 1.0), 2)

    return consumption, generation


def send_energy_status(consumption, generation, timestamp, h):
    payload = {
        "householdId": HOUSEHOLD_ID,
        "consumption": consumption,
        "generation": generation,
        "timestamp": timestamp
    }
    try:
        response = requests.post(SERVER_URL, json=payload, timeout=2)
        if 200 <= response.status_code < 300:
            print(f"[OK] {HOUSEHOLD_ID} h={h:02d}: cons={consumption}kW, gen={generation}kW")
        else:
            print(f"[ERROR] {HOUSEHOLD_ID}: HTTP {response.status_code} - {response.text}")
    except Exception as e:
        print(f"[EXCEPTION] {HOUSEHOLD_ID}: {str(e)}")


def main():
    validate_config()
    print(f"Starting simulation for '{HOUSEHOLD_ID}' ({HOUSEHOLD_TYPE}), 1 sim hour = {STEP_SECONDS}s")
    last_step = None

    while True:
        step = int(time.time() // STEP_SECONDS)
        if step != last_step:
            last_step = step
            h = step % 24
            timestamp_ms = int(step * STEP_SECONDS * 1000)
            consumption, generation = generate_energy_data(h)
            send_energy_status(consumption, generation, timestamp_ms, h)

        # sleep until the next step boundary, so containers stay in sync and don't drift
        time.sleep(max(0.0, (step + 1) * STEP_SECONDS - time.time()) + 0.05)


if __name__ == "__main__":
    main()