
export interface EnergyUpdate {
	timestamp: string;        // ISO 8601 format, e.g. "2025-05-02T14:30:00Z"
	consumption: number;      // power or energy value (e.g., kWh)
	generation: number;       // power or energy value (e.g., kWh)
	householdId: string;      // unique identifier for the household
}

export interface EnergyTotals {
	generated: number;
	consumed: number;
	exported: number;
	imported: number;
}
