import pandas as pd
from influxdb_client import InfluxDBClient

from config import (
    INFLUXDB_URL,
    INFLUXDB_TOKEN,
    INFLUXDB_ORG,
    INFLUXDB_BUCKET,
    LOCAL_TIMEZONE 
)

# This class handles all interactions with InfluxDB, including querying recent energy data for a household.
class InfluxDBService:
    def __init__(self):
        self.client = InfluxDBClient(
            url=INFLUXDB_URL,
            token=INFLUXDB_TOKEN,
            org=INFLUXDB_ORG
        )

        self.query_api = self.client.query_api()
        self.bucket = INFLUXDB_BUCKET
        self.org = INFLUXDB_ORG

    # Get recent energy data for a household
    # Returns a DataFrame with columns: ds, consumption, generation
    # If no data is found, returns an empty DataFrame with the same columns
    def get_recent_energy(self, household_id: str, hours: int) -> pd.DataFrame:

        # Flux query:
        # - look back `hours` hours
        # - only the "energy" measurement written by the relayer
        # - only this household
        # - pivot turns the two separate fields (consumption,
        #   generation) into columns on the same row per timestamp
        query = f'''
        from(bucket: "{self.bucket}")
          |> range(start: -{hours}h)
          |> filter(fn: (r) => r["_measurement"] == "energy")
          |> filter(fn: (r) => r["householdId"] == "{household_id}")
          |> filter(fn: (r) => r["_field"] == "consumption" or r["_field"] == "generation")
          |> pivot(rowKey: ["_time"], columnKey: ["_field"], valueColumn: "_value")
          |> sort(columns: ["_time"])
        '''

        df = self.query_api.query_data_frame(query, org=self.org)

        # query_data_frame can return a list of dataframes if there
        # are multiple tables — combine them into one
       # we combine the dataframes by concatenating them
       # so we can work with a single dataframe
        if isinstance(df, list):
            df = pd.concat(df, ignore_index=True) if df else pd.DataFrame()

        if df.empty:
            return pd.DataFrame(columns=["ds", "consumption", "generation"])

        # we rename the columns to match the expected output
        df = df.rename(columns={"_time": "ds"})
        df = df[["ds", "consumption", "generation"]]

        
        df["ds"] = pd.to_datetime(df["ds"]).dt.tz_localize(None)

        df = df.sort_values("ds").reset_index(drop=True)
        
        df["ds"] = (
            pd.to_datetime(df["ds"], utc=True)
              .dt.tz_convert(LOCAL_TIMEZONE)
              .dt.tz_localize(None)
        )
        return df
