import pandas as pd
import numpy as np
from influxdb_client import InfluxDBClient

from config import (
    INFLUXDB_URL,
    INFLUXDB_TOKEN,
    INFLUXDB_ORG,
    INFLUXDB_BUCKET,
    LOCAL_TIMEZONE,
)

COLUMNS = ["household_id", "ds", "consumption", "generation"]


class InfluxDBService:

    def __init__(self):
        self.client = InfluxDBClient(
            url=INFLUXDB_URL,
            token=INFLUXDB_TOKEN,
            org=INFLUXDB_ORG,
        )

        self.query_api = self.client.query_api()


    

    def get_first_energy_time(self, household_id: str):

        query = f'''
        from(bucket: "{INFLUXDB_BUCKET}")
        |> range(start: 0)
        |> filter(fn: (r) =>
            r["_measurement"] == "energy" and
            r["householdId"] == "{household_id}" and
            (
                r["_field"] == "consumption" or
                r["_field"] == "generation"
            )
        )
        |> group()
        |> sort(columns: ["_time"])
        |> limit(n: 1)
        '''

        tables = self.query_api.query(query, org=INFLUXDB_ORG)

        for table in tables:
            for record in table.records:
                first_time = pd.to_datetime(record.get_time(), utc=True)
                return first_time.tz_convert(LOCAL_TIMEZONE)

        return None

    # ---------------------------------------------------------------
    # One query for both the single-household and community reads
    # ---------------------------------------------------------------

    def _query_hourly_energy(self, hours: int, household_id: str | None = None):
      

        now = pd.Timestamp.now(tz=LOCAL_TIMEZONE)
        start = now - pd.Timedelta(hours=hours + 1)

        household_filter = (
            f'r["householdId"] == "{household_id}" and'
            if household_id is not None
            else ""
        )

        # Group by household before pivoting so that each household's
        # consumption and generation series end up on the same row.
        query = f'''
        from(bucket: "{INFLUXDB_BUCKET}")
        |> range(
            start: {start.isoformat()},
            stop: {now.isoformat()}
        )
        |> filter(fn: (r) =>
            r["_measurement"] == "energy" and
            {household_filter}
            (
                r["_field"] == "consumption" or
                r["_field"] == "generation"
            )
        )
        |> aggregateWindow(
            every: 1h,
            fn: mean,
            createEmpty: false,
            timeSrc: "_start"
        )
        |> group(columns: ["householdId"])
        |> pivot(
            rowKey: ["_time"],
            columnKey: ["_field"],
            valueColumn: "_value"
        )
        |> keep(columns: [
            "_time",
            "householdId",
            "consumption",
            "generation"
        ])
        |> group()
        '''

        df = self.query_api.query_data_frame(query, org=INFLUXDB_ORG)
        print("InfluxDB query hours:", hours)
        print("InfluxDB household filter:", household_id)
        print("InfluxDB raw result type:", type(df))
        print("InfluxDB raw result empty:", df.empty if isinstance(df, pd.DataFrame) else "Not a DataFrame")

        if isinstance(df, pd.DataFrame):
            print("InfluxDB raw columns:", df.columns.tolist())
            print("InfluxDB raw row count:", len(df))
        elif isinstance(df, list):
            print("InfluxDB raw DataFrame count:", len(df))
            for i, part in enumerate(df):
                print(f"DataFrame {i} rows:", len(part))
                print(f"DataFrame {i} columns:", part.columns.tolist())
        

        if isinstance(df, list):
            df = pd.concat(df, ignore_index=True) if df else pd.DataFrame()

        if df.empty or "householdId" not in df.columns:
            return pd.DataFrame(columns=COLUMNS)

        df = df.rename(columns={"_time": "ds", "householdId": "household_id"})

        for column in ("consumption", "generation"):
            if column not in df.columns:
                df[column] = np.nan

        df["ds"] = pd.to_datetime(df["ds"], utc=True).dt.tz_convert(
            LOCAL_TIMEZONE
        )

        return (
            df[COLUMNS]
            .dropna(subset=["ds", "household_id"])
            .sort_values(["household_id", "ds"])
            .reset_index(drop=True)
        )

    # ---------------------------------------------------------------
    # Recent hourly energy data for one household
    # ---------------------------------------------------------------

    def get_recent_energy(self, household_id: str, hours: int):

        df = self._query_hourly_energy(hours, household_id=household_id)

        df = self._query_hourly_energy(hours, household_id)
        print(df[["ds", "consumption", "generation"]].to_string(index=False))  

        return (
            df[["ds", "consumption", "generation"]]
            .sort_values("ds")
            .reset_index(drop=True)
        )

    # ---------------------------------------------------------------
    # Recent hourly energy data for EVERY household
    # ---------------------------------------------------------------

    def get_recent_community_energy(self, hours: int):

        return self._query_hourly_energy(hours)

    def get_energy_history(self, household_id: str, hours: int):

        return self.get_recent_energy(household_id=household_id, hours=hours)
    
    def debug_energy_records(self):
        query = f'''
        from(bucket: "{INFLUXDB_BUCKET}")
        |> range(start: -30d)
        |> filter(fn: (r) => r["_measurement"] == "energy")
        |> limit(n: 10)
        '''

        tables = self.query_api.query(query, org=INFLUXDB_ORG)

        count = 0
        for table in tables:
            for record in table.records:
                count += 1
                print(
                    "DEBUG ENERGY RECORD:",
                    "time =", record.get_time(),
                    "measurement =", record.get_measurement(),
                    "field =", record.get_field(),
                    "value =", record.get_value(),
                    "tags =", record.values,
                )

        print("DEBUG TOTAL RECORDS:", count)
   