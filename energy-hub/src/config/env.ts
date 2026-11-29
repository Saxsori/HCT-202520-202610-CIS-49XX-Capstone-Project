function required(name: string): string {
	const value = process.env[name];
	if (!value) throw new Error(`${name} is not defined`);
	return value;
}

export const env = {
	port: Number(process.env.ENERGYHUB_PORT ?? 3000),
	epochIntervalSeconds: Number(process.env.EPOCH_INTERVAL_SECONDS ?? 10),
	ethereumRpcUrl: required('ETHEREUM_RPC_URL'),
	ethereumWsUrl: required('ETHEREUM_WS_URL'),
	adminApiUrl: required('DOCKER_ADMIN_API_URL'),
	redisUrl: required('REDIS_URL'),
	influxDbUrl: required('INFLUXDB_URL'),
	influxDbToken: required('INFLUXDB_TOKEN'),
	influxDbOrg: required('INFLUXDB_ORG'),
	influxDbBucket: required('INFLUXDB_BUCKET'),
	timezone: process.env.LOCAL_TIMEZONE ?? 'UTC',
	analysisWindowDays: Number(process.env.ANALYSIS_WINDOW_DAYS ?? 4),
	co2EmissionFactor: Number(process.env.CO2_EMISSION_FACTOR ?? 0.5), // kg CO2 per kWh of GRID electricity
	co2FactorSource: process.env.CO2_FACTOR_SOURCE ?? 'placeholder',
	co2FactorYear: process.env.CO2_FACTOR_YEAR ? Number(process.env.CO2_FACTOR_YEAR) : null,
	timestepMinutes: Number(process.env.TIMESTEP_MINUTES ?? 60),
	relayerApiUrl: required('RELAYER_API_URL'),
	relayerApiToken: required('RELAYER_API_TOKEN'),
};