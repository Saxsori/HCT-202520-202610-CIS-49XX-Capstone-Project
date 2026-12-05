
import pandas as pd

# 1. Load the 60-minute dataset
df = pd.read_csv("household_data_60min_singleindex.csv")

# 2. Convert timestamps
df["utc_timestamp"] = pd.to_datetime(
    df["utc_timestamp"],
    utc=True
)

# 3. Define residential households
households = {
    "HH-001": "residential1",
    "HH-002": "residential2",
    "HH-003": "residential3",
    "HH-004": "residential4",
    "HH-005": "residential5",
    "HH-006": "residential6",
}

results = []

# 4. Extract generation and consumption for each household
for household_id, prefix in households.items():

    pv_col = f"DE_KN_{prefix}_pv"
    import_col = f"DE_KN_{prefix}_grid_import"
    export_col = f"DE_KN_{prefix}_grid_export"

    # Get solar generation readings
    if pv_col in df.columns:
        pv = df[pv_col]
    else:
        pv = pd.Series(0.0, index=df.index)

    # Get grid import readings
    if import_col not in df.columns:
        raise ValueError(f"Missing column: {import_col}")

    grid_import = df[import_col]

    # Get grid export readings
    if export_col in df.columns:
        grid_export = df[export_col]
    else:
        grid_export = pd.Series(0.0, index=df.index)

    # 5. Calculate energy used/generated during each hour
    generation = pv.diff()
    imported = grid_import.diff()
    exported = grid_export.diff()

    # Remove negative differences caused by meter resets
    generation = generation.where(generation >= 0)
    imported = imported.where(imported >= 0)
    exported = exported.where(exported >= 0)

    # 6. Estimate total household consumption
    consumption = imported + generation - exported

    # Remove invalid negative consumption values
    consumption = consumption.where(consumption >= 0)

    # 7. Create household dataset
    household_data = pd.DataFrame({
        "timestamp": df["utc_timestamp"],
        "household_id": household_id,
        "generation_kwh": generation,
        "consumption_kwh": consumption,
        "grid_import_kwh": imported,
        "grid_export_kwh": exported
    })

    results.append(household_data)

# 8. Combine all households
final_df = pd.concat(results, ignore_index=True)

# 9. Remove rows without valid readings
final_df = final_df.dropna(
    subset=["generation_kwh", "consumption_kwh"]
)

# 10. Sort by timestamp and household ID
final_df = final_df.sort_values(
    ["timestamp", "household_id"]
)

# 11. Round all energy values to 3 decimal places
energy_columns = [
    "generation_kwh",
    "consumption_kwh",
    "grid_import_kwh",
    "grid_export_kwh"
]

final_df[energy_columns] = final_df[energy_columns].round(3)

# 12. Export processed dataset
output_file = "household_energy_processed.csv"

final_df.to_csv(
    output_file,
    index=False
)

# 13. Calculate household energy summary
summary = final_df.groupby("household_id").agg(
    total_generation=("generation_kwh", "sum"),
    total_consumption=("consumption_kwh", "sum"),
    average_generation=("generation_kwh", "mean"),
    average_consumption=("consumption_kwh", "mean")
)

# Round summary values
summary = summary.round(3)

# 14. Display results
print("\n========== HOUSEHOLD ENERGY SUMMARY ==========")
print(summary)

print("\n========== DATASET INFORMATION ==========")
print(f"Total households: {final_df['household_id'].nunique()}")
print(f"Total records: {len(final_df)}")
print(f"Date range: {final_df['timestamp'].min()} to {final_df['timestamp'].max()}")

print("\nDataset saved successfully!")
print(f"Output file: {output_file}")
