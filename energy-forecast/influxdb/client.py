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


class InfluxDBService:

    def __init__(self):
        self.client = InfluxDBClient(
            url=INFLUXDB_URL,
            token=INFLUXDB_TOKEN,
            org=INFLUXDB_ORG,
        )

        self.query_api = self.client.query_api()

    # ---------------------------------------------------------------
    # Get the ACTUAL timestamp of the first energy reading
    # ---------------------------------------------------------------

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
        |> first()
        '''

        df = self.query_api.query_data_frame(
            query,
            org=INFLUXDB_ORG
        )

        if isinstance(df, list):

            if not df:
                return None

            df = pd.concat(
                df,
                ignore_index=True
            )

        if df.empty or "_time" not in df.columns:
            return None

        first_time = pd.to_datetime(
            df["_time"].iloc[0],
            utc=True
        )

        return first_time.tz_convert(LOCAL_TIMEZONE)

    # ---------------------------------------------------------------
    # Get recent hourly energy data for the AI model
    # ---------------------------------------------------------------

    def get_recent_energy(
        self,
        household_id: str,
        hours: int
    ):

        now = pd.Timestamp.now(
            tz=LOCAL_TIMEZONE
        )

        start = now - pd.Timedelta(
            hours=hours + 1
        )

        query = f'''
        from(bucket: "{INFLUXDB_BUCKET}")
        |> range(
            start: {start.isoformat()},
            stop: {now.isoformat()}
        )
        |> filter(fn: (r) =>
            r["_measurement"] == "energy" and
            r["householdId"] == "{household_id}" and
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
        |> pivot(
            rowKey: ["_time"],
            columnKey: ["_field"],
            valueColumn: "_value"
        )
        |> sort(columns: ["_time"])
        '''

        df = self.query_api.query_data_frame(
            query,
            org=INFLUXDB_ORG
        )

        if isinstance(df, list):

            df = (
                pd.concat(
                    df,
                    ignore_index=True
                )
                if df
                else pd.DataFrame()
            )

        if df.empty:

            return pd.DataFrame(
                columns=[
                    "ds",
                    "consumption",
                    "generation"
                ]
            )

        df = df.rename(
            columns={
                "_time": "ds"
            }
        )

        if "consumption" not in df.columns:
            df["consumption"] = np.nan

        if "generation" not in df.columns:
            df["generation"] = np.nan

        df = df[
            [
                "ds",
                "consumption",
                "generation"
            ]
        ]

        df["ds"] = (
            pd.to_datetime(
                df["ds"],
                utc=True
            )
            .dt.tz_convert(LOCAL_TIMEZONE)
        )

        return (
            df
            .dropna(subset=["ds"])
            .sort_values("ds")
            .reset_index(drop=True)
        )

    # ---------------------------------------------------------------
    # Backwards-compatible alias
    # ---------------------------------------------------------------

    def get_energy_history(
        self,
        household_id: str,
        hours: int
    ):

        return self.get_recent_energy(
            household_id=household_id,
            hours=hours
        )