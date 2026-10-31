import pandas as pd


HOURS_BY_PERIOD = {
    "today": 72,
    "7days": 24 * 7,
    "14days": 24 * 14,
    "30days": 24 * 30,
}


def _as_number(value):
    """Convert a database value to a finite float, or None when unavailable."""
    if value is None:
        return None
    try:
        if pd.isna(value):
            return None
        number = float(value)
        return number if pd.notna(number) else None
    except (TypeError, ValueError):
        return None


def get_actual_rows(influx, household_id: str, period: str):
    """Retrieve measured hourly readings from InfluxDB for one household."""
    influx.debug_energy_records()
    hours = HOURS_BY_PERIOD.get(period)
    if hours is None:
        raise ValueError(f"Unsupported forecast period: {period}")

    actual_df = influx.get_recent_energy(
        household_id=household_id,
        hours=hours,
    )

    print("Actual data household:", household_id)
    print("Actual data requested hours:", hours)
    print("Actual data returned:", len(actual_df) if actual_df is not None else "None")

    

    if actual_df is None or actual_df.empty:
        return []

    actual_df = actual_df.copy()

    # Support the column names returned by the current InfluxDB client as
    # well as common raw-query timestamp names.
    if "ds" not in actual_df.columns:
        for candidate in ("time", "_time", "timestamp"):
            if candidate in actual_df.columns:
                actual_df = actual_df.rename(columns={candidate: "ds"})
                break

    if "ds" not in actual_df.columns:
        raise ValueError("Actual energy data is missing its timestamp column.")

    for column in ("generation", "consumption"):
        if column not in actual_df.columns:
            actual_df[column] = None

    actual_df["ds"] = pd.to_datetime(
        actual_df["ds"], errors="coerce", utc=True
    )
    actual_df = (
        actual_df.dropna(subset=["ds"])
        .sort_values("ds")
        .drop_duplicates(subset=["ds"], keep="last")
    )

    rows = []
    for _, record in actual_df.iterrows():
        generation = _as_number(record.get("generation"))
        consumption = _as_number(record.get("consumption"))

        # A balance is only meaningful when both measured values exist.
        balance = (
            generation - consumption
            if generation is not None and consumption is not None
            else None
        )

        rows.append({
            "time": record["ds"].isoformat(),
            "generation": generation,
            "consumption": consumption,
            "energy_balance": balance,
            "is_actual": True,
        })

    return rows


def merge_actual_and_forecast(actual_rows, forecast_rows):
    """Merge actual and forecast rows, preferring actual data at duplicate times."""
    by_time = {}

    for row in forecast_rows or []:
        forecast = dict(row)
        forecast["is_actual"] = False
        timestamp = forecast.get("time")
        if timestamp:
            by_time[timestamp] = forecast

    for row in actual_rows or []:
        actual = dict(row)
        actual["is_actual"] = True
        timestamp = actual.get("time")
        if timestamp:
            # Actual measurements take precedence if timestamps overlap.
            by_time[timestamp] = actual

    def sort_key(row):
        try:
            return pd.Timestamp(row.get("time")).timestamp()
        except (TypeError, ValueError, OverflowError):
            return float("inf")

    return sorted(by_time.values(), key=sort_key)
