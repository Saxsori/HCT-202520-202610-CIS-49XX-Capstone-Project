#!/usr/bin/env python3
"""
Simulate 5 households (2 consumers, 3 prosumers) sending energy status
to the Node.js Express server (POST /energy).
"""
import os
import sys
import time
import random
import requests
from datetime import datetime, timezone


# Configuration
SERVER_URL = os.environ.get("RELAYER_URL_DOCKER", "http://relayer:3000/energy")
HOUSEHOLD_ID = os.environ.get("HOUSEHOLD_ID")
HOUSEHOLD_TYPE = os.environ.get("HOUSEHOLD_TYPE", "consumer").lower()
SEND_INTERVAL = float(os.environ.get("SEND_INTERVAL_SECONDS", 100))


def validate_config():
    if not HOUSEHOLD_ID:
        print("ERROR: HOUSEHOLD_ID environment variable not set.")
        sys.exit(1)
    if HOUSEHOLD_TYPE not in ("prosumer", "consumer"):
        print(f"ERROR: HOUSEHOLD_TYPE must be 'prosumer' or 'consumer', got '{HOUSEHOLD_TYPE}'")
        sys.exit(1)


def generate_energy_data():
	"""Generate realistic consumption and generation values in kW."""

	if HOUSEHOLD_TYPE == "consumer":
		consumption = round(random.uniform(0.5, 3.0), 2)
		generation = 0.0
	else:
		consumption = round(random.uniform(0.5, 2.5), 2)
		surplus = round(random.uniform(0.2, 2.0), 2)
		generation = round(consumption + surplus, 2)
		
	return consumption, generation


def send_energy_status(consumption, generation, timestamp):
    """Send POST request to /energy endpoint."""
    payload = {
        "householdId": HOUSEHOLD_ID,
        "consumption": consumption,
        "generation": generation,
        "timestamp": timestamp
    }

    try:
        response = requests.post(SERVER_URL, json=payload, timeout=2)
        if response.status_code >= 200 and response.status_code < 300:
            print(f"[OK] {HOUSEHOLD_ID}: cons={consumption}kW, gen={generation}kW")
        else:
            print(f"[ERROR] {HOUSEHOLD_ID}: HTTP {response.status_code} - {response.text}")
    except Exception as e:
        print(f"[EXCEPTION] {HOUSEHOLD_ID}: {str(e)}")


def main():
	validate_config()
	
	print(f"Starting simulation for household '{HOUSEHOLD_ID}' of type '{HOUSEHOLD_TYPE}'")
	print(f"Sending data to {SERVER_URL} every {SEND_INTERVAL}s")

	
	while True:
		now = datetime.now(timezone.utc)
		timestamp_ms = int(now.timestamp() * 1000)

		consumption, generation = generate_energy_data()
		send_energy_status(consumption, generation, timestamp_ms)

		time.sleep(SEND_INTERVAL)


if __name__ == "__main__":
    main()