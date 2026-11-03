import { settlementContractReader } from '../repositories/blockchain.repository';


export function startEnergyMatchSettledListener() {
	settlementContractReader.on('MatchSettled', async (from, to, amount, price, timestamp) => {
		try {
			console.log(`[EnergySettlementListener] MatchSettled event: from=${from} to=${to} amount=${amount} price=${price} timestamp=${timestamp} ...`);
		} catch (error) {
			console.error('[EnergySettlementListener] Error processing MatchSettled event:', error);
		}
	});

	settlementContractReader.on('MatchFailed', async (from, to, amount, price, timestamp, reason) => {
		try {
			console.log(`[EnergySettlementListener] MatchFailed event: from=${from} to=${to} amount=${amount} price=${price} timestamp=${timestamp} reason=${reason} ...`);
		} catch (error) {
			console.error('[EnergySettlementListener] Error processing MatchFailed event:', error);
		}
	});

	settlementContractReader.on('BatchSettled', async (batchId, batchHash, timestamp) => {
		try {
			console.log(`[EnergySettlementListener] BatchSettled event: batchId=${batchId} batchHash=${batchHash} timestamp=${timestamp} ...`);
		} catch (error) {
			console.error('[EnergySettlementListener] Error processing BatchSettled event:', error);
		}
	});
}
