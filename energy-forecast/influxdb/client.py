import pandas as pd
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

    def get_recent_energy(self, household_id: str, hours: int) -> pd.DataFrame:
        # +1 hour buffer so the oldest bucket isn't clipped when
        # the range boundary lands on a partial hour.
        query_hours = hours + 1

        query = f'''
        from(bucket: "{INFLUXDB_BUCKET}")
          |> range(start: -{query_hours}h)
          |> filter(fn: (r) =>
              r["_measurement"] == "energy" and
              r["householdId"] == "{household_id}" and
              (r["_field"] == "consumption" or r["_field"] == "generation")
          )
          |> aggregateWindow(every: 1h, fn: mean, createEmpty: false)
          |> pivot(
              rowKey: ["_time"],
              columnKey: ["_field"],
              valueColumn: "_value"
          )
          |> sort(columns: ["_time"])
        '''

        df = self.query_api.query_data_frame(query, org=INFLUXDB_ORG)

        if isinstance(df, list):
            df = pd.concat(df, ignore_index=True) if df else pd.DataFrame()

        if df.empty:
            return pd.DataFrame(columns=["ds", "consumption", "generation"])

        df = df.rename(columns={"_time": "ds"})
        df = df[["ds", "consumption", "generation"]]

        df["ds"] = (
            pd.to_datetime(df["ds"], utc=True)
            .dt.tz_convert(LOCAL_TIMEZONE)
        )

        return (
            df.dropna(subset=["ds"])
            .sort_values("ds")
            .reset_index(drop=True)
        )