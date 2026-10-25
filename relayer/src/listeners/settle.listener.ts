import { ethers } from 'ethers';
import { settlementContractReader } from '../repositories/blockchain.repository';
import { reverseResolveHouseholdId } from '../repositories/wallet.repository';
import { writeEnergySettlement } from '../repositories/influx.repository';

export function startEnergyMatchSettledListener(provider: ethers.Provider) {
	const subscribe = () => {
		settlementContractReader.on('MatchSettled', async (from, to, amount, price, timestamp) => {
			try {
				const householdFrom = await reverseResolveHouseholdId(from);
				const householdTo = await reverseResolveHouseholdId(to);

				if (!householdFrom || !householdTo) {
					console.error(`[EnergyMatchSettledListener] Could not resolve household IDs for addresses: from=${from}, to=${to}`);
					return;
				}

				console.log(`[EnergyMatchSettledListener] Match settled: from=${householdFrom.household_id}, to=${householdTo.household_id}, amount=${amount}, price=${price}, timestamp=${timestamp}`);
				// store in influxdb 

				writeEnergySettlement(householdFrom.household_id, householdTo.household_id, Number(ethers.formatUnits(amount, 18)), Number(ethers.formatUnits(price, 18)), new Date(Number(timestamp) * 1000));

			} catch (err: any) {
				console.error('[EnergyMatchSettledListener] error processing MatchSettled:', err.message);
			}
		});
	};

	provider.on('error', (error) => {
		console.error('[EnergyMatchSettledListener] error on provider:', error.message);
		settlementContractReader.removeAllListeners('MatchSettled');
		subscribe();
	});

	subscribe();
	console.log('[EnergyMatchSettledListener] listening for MatchSettled events...');
}