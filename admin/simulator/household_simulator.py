#!/usr/bin/env python3
"""
Simulate a household sending energy status to the Node.js Express server (POST /energy).
1 step = 1 simulated hour, so kW values equal kWh per step.
"""
import os, sys, time, math, random, requests


# Configuration
SERVER_URL = os.environ.get("DOCKER_ENERGYHUB_URL", "http://energy-hub:3000/energy")
HOUSEHOLD_ID = os.environ.get("HOUSEHOLD_ID")
HOUSEHOLD_TYPE = os.environ.get("HOUSEHOLD_TYPE", "consumer").lower()

# real seconds per simulated hour (60 = 1 real minute is 1 simulated hour)
STEP_SECONDS = float(os.environ.get("STEP_SECONDS") or os.environ.get("SEND_INTERVAL_SECONDS") or 60)
SIM_STEP_HOURS = float(os.environ.get("SIM_STEP_HOURS", 1.0))     # simulated hours one step represents
SIM_START_HOUR = float(os.environ.get("SIM_START_HOUR", 0.0))     # simulated hour of day at step 0
SIM_START_EPOCH = float(os.environ.get("SIM_START_EPOCH", 0))     # shared wall-clock start (epoch s); 0 = now
SIM_MAX_STEPS = int(os.environ.get("SIM_MAX_STEPS", 0))           # 0 = run forever
PV_PEAK_KW = float(os.environ.get("PV_PEAK_KW", 4.0))
LOAD_SCALE = float(os.environ.get("LOAD_SCALE", 1.0))


def validate_config():
    if not HOUSEHOLD_ID:
        print("ERROR: HOUSEHOLD_ID environment variable not set.")
        sys.exit(1)
    if HOUSEHOLD_TYPE not in ("prosumer", "consumer"):
        print(f"ERROR: HOUSEHOLD_TYPE must be 'prosumer' or 'consumer', got '{HOUSEHOLD_TYPE}'")
        sys.exit(1)


def bump(h, center, width):
    return math.exp(-((h - center) ** 2) / (2 * width ** 2))


def generate(i):
    """Realistic consumption and generation (kW for one simulated hour)."""
    rng = random.Random(f"{HOUSEHOLD_ID}-{i}")
    h = (SIM_START_HOUR + i * SIM_STEP_HOURS + SIM_STEP_HOURS / 2) % 24

    # Load: small base + morning peak (8h) + evening peak (19h), with noise
    load_kw = 0.4 + 0.8 * bump(h, 8, 1.5) + 1.5 * bump(h, 19, 2.0)
    consumption = round(load_kw * LOAD_SCALE * rng.uniform(0.85, 1.15) * SIM_STEP_HOURS, 2)

    generation = 0.0
    if HOUSEHOLD_TYPE == "prosumer":
        # PV: zero at night, bell shape peaking at 12h, random cloud factor
        # sun = max(0.0, math.sin(math.pi * (h - 6) / 12))
        # generation = round(PV_PEAK_KW * sun * rng.uniform(0.6, 1.0) * SIM_STEP_HOURS, 2)
        # for testing, let's lave it always generate some energy during the day, even at night
        
        generation = round(PV_PEAK_KW * random.uniform(0.6, 1.0), 2)
    return consumption, generation, h


def send(consumption, generation, timestamp, i, h):
    payload = {
        "householdId": HOUSEHOLD_ID,
        "consumption": consumption,
        "generation": generation,
        "timestamp": timestamp
    }
    try:
        response = requests.post(SERVER_URL, json=payload, timeout=5)
        tag = "OK" if 200 <= response.status_code < 300 else f"ERROR {response.status_code} {response.text}"
        print(f"[{tag}] {HOUSEHOLD_ID}: h={h:02d}, i={i}: cons={consumption}kW, gen={generation}kW")
    except Exception as e:
        print(f"[EXCEPTION] {HOUSEHOLD_ID}: {str(e)}")


def main():
    validate_config()
    start_step = int((SIM_START_EPOCH or time.time()) // STEP_SECONDS)
    print(f"Starting simulation for '{HOUSEHOLD_ID}' ({HOUSEHOLD_TYPE}), 1 sim hour = {STEP_SECONDS}s")
    last  = None

    while True:
        step = int(time.time() // STEP_SECONDS)
        if step >= start_step and step != last:
            i = step - start_step
            if SIM_MAX_STEPS and i >= SIM_MAX_STEPS:
                print(f"{HOUSEHOLD_ID}: finished {SIM_MAX_STEPS} steps")
                while True: time.sleep(3600)
            last = step
            c, g, h = generate(i)
            send(c, g, int(step * STEP_SECONDS * 1000), i, h)
        time.sleep(max(0.0, (step + 1) * STEP_SECONDS - time.time()) + 0.05)


if __name__ == "__main__":
    main()