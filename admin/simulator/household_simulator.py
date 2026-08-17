#!/usr/bin/env python3

import os
import sys
import time
import random
from dataclasses import dataclass
from datetime import datetime, timezone

import requests


# ==========================
# Presentation Layer
# ==========================

@dataclass
class Config:
    server_url: str
    household_id: str
    household_type: str
    send_interval: float

    @classmethod
    def from_env(cls):
        return cls(
            server_url=os.getenv("RELAYER_URL", "http://relayer:3000/energy"),
            household_id=os.getenv("HOUSEHOLD_ID"),
            household_type=os.getenv("HOUSEHOLD_TYPE", "consumer").lower(),
            send_interval=float(os.getenv("SEND_INTERVAL_SECONDS", 10)),
        )


def validate(config: Config):
    if not config.household_id:
        sys.exit("ERROR: HOUSEHOLD_ID environment variable not set.")

    if config.household_type not in ("consumer", "prosumer"):
        sys.exit("ERROR: HOUSEHOLD_TYPE must be 'consumer' or 'prosumer'.")


# ==========================
# Business Layer
# ==========================

class EnergySimulator:
    """Generates simulated household energy values."""

    def __init__(self, household_type: str):
        self.household_type = household_type

    def generate(self):
        if self.household_type == "consumer":
            consumption = round(random.uniform(0.5, 3.0), 2)
            generation = 0.0
        else:
            consumption = round(random.uniform(0.5, 2.5), 2)
            generation = round(
                consumption + random.uniform(0.2, 2.0),
                2,
            )

        return consumption, generation


# ==========================
# Data Layer
# ==========================

class HouseholdMember:
    """Handles communication with the relayer."""

    def __init__(self, server_url: str):
        self.server_url = server_url

    def send(self, household_id, consumption, generation, timestamp):
        payload = {
            "householdId": household_id,
            "consumption": consumption,
            "generation": generation,
            "timestamp": timestamp,
        }

        response = requests.post(
            self.server_url,
            json=payload,
            timeout=2,
        )

        response.raise_for_status()


# ==========================
# Application Layer
# ==========================

class HouseholdApplication:
    """Coordinates the simulation workflow."""

    def __init__(
        self,
        config: Config,
        simulator: EnergySimulator,
        household: HouseholdMember,
    ):
        self.config = config
        self.simulator = simulator
        self.household = household

    def run(self):
        print(
            f"Starting simulation for '{self.config.household_id}' "
            f"({self.config.household_type})"
        )

        while True:
            consumption, generation = self.simulator.generate()

            timestamp = int(
                datetime.now(timezone.utc).timestamp() * 1000
            )

            try:
                self.household.send(
                    household_id=self.config.household_id,
                    consumption=consumption,
                    generation=generation,
                    timestamp=timestamp,
                )

                print(
                    f"[OK] {self.config.household_id}: "
                    f"cons={consumption}kW "
                    f"gen={generation}kW"
                )

            except requests.RequestException as ex:
                print(f"[ERROR] {self.config.household_id}: {ex}")

            time.sleep(self.config.send_interval)


def main():
    config = Config.from_env()
    validate(config)

    # Dependency Injection
    simulator = EnergySimulator(config.household_type)
    household = HouseholdMember(config.server_url)

    app = HouseholdApplication(
        config=config,
        simulator=simulator,
        household=household,
    )

    app.run()


if __name__ == "__main__":
    main()