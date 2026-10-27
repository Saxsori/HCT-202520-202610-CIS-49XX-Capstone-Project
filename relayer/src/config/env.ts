function required(name: string): string {
	const value = process.env[name];
	if (!value) throw new Error(`${name} is not defined`);
	return value;
}

export const env = {
	port: Number(process.env.PORT ?? 3000),
	epochIntervalSeconds: Number(process.env.EPOCH_INTERVAL_SECONDS ?? 10),
	ethereumRpcUrl: required('ETHEREUM_RPC_URL'),
	ethereumWsUrl: required('ETHEREUM_WS_URL'),
	relayerPrivateKey: required('WALLET_ADDRESS_R_PRIVATE_KEY'),
	adminApiUrl: required('ADMIN_API_URL'),
	redisUrl: required('REDIS_URL'),
	influxDbUrl: required('INFLUXDB_URL'),
	influxDbToken: required('INFLUXDB_TOKEN'),
	influxDbOrg: required('INFLUXDB_ORG'),
	influxDbBucket: required('INFLUXDB_BUCKET')
};