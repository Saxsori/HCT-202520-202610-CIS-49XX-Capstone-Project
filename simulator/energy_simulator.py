#!/usr/bin/env python3
"""
Simulate 5 households (2 consumers, 3 prosumers) sending energy status
to the Node.js Express server (POST /energy).
"""
import os
import requests
import random
import time
from datetime import datetime, timezone

# Configuration
SERVER_URL = os.environ.get('RELAYER_URL', 'http://localhost:3000/energy')
SEND_INTERVAL_SECONDS = 10

# Define households
households = [
    {"id": "consumer_1", "type": "consumer"},
    {"id": "consumer_2", "type": "consumer"},
    {"id": "prosumer_1", "type": "prosumer"},
    {"id": "prosumer_2", "type": "prosumer"},
    {"id": "prosumer_3", "type": "prosumer"},
]


def generate_energy_data(household):
    """Generate realistic consumption and generation values in kW."""
    # Consumption: 0.5 to 3.0 kW
    consumption = round(random.uniform(0.5, 3.0), 2)

    if household["type"] == "consumer":
        generation = 0.0
    else:  # prosumer
        # Generation: 0 to 4.0 kW (e.g., solar)
        generation = round(random.uniform(0, 4.0), 2)

    return consumption, generation


def send_energy_status(household_id, consumption, generation, timestamp):
    """Send POST request to /energy endpoint."""
    payload = {
        "householdId": household_id,
        "consumption": consumption,
        "generation": generation,
        "timestamp": int(timestamp.timestamp() * 1000)   # milliseconds since epoch
    }

    try:
        response = requests.post(SERVER_URL, json=payload, timeout=2)
        if response.status_code >= 200 and response.status_code < 300:
            print(f"[OK] {household_id}: cons={consumption}kW, gen={generation}kW")
        else:
            print(f"[ERROR] {household_id}: HTTP {response.status_code} - {response.text}")
    except Exception as e:
        print(f"[EXCEPTION] {household_id}: {str(e)}")


def main():
    print(f"Starting simulation for {len(households)} households...")
    print(f"Sending data to {SERVER_URL} every {SEND_INTERVAL_SECONDS}s")

    start_time = time.time()
    iteration = 0

    while True:
        iteration += 1
        now = datetime.now(timezone.utc)  # UTC timestamp

        for house in households:
            consumption, generation = generate_energy_data(house)
            send_energy_status(house["id"], consumption, generation, now)

        time.sleep(SEND_INTERVAL_SECONDS)


if __name__ == "__main__":
    main()