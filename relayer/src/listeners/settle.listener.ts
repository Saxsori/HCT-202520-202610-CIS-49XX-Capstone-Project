import { ethers } from 'ethers';
import { env } from '../config/env';
import EnergySettlementAbi from '../contracts/EnergySettlement.json';
import deployment from '../contracts/contract-address.json';
import { reverseResolveHouseholdId } from '../repositories/wallet.repository';
import { writeEnergySettlement } from '../repositories/influx.repository';


const ES = deployment.EnergySettlement;
const RECONNECT_DELAY_MS = 5000;

let settlementContractReader: ethers.Contract | null = null;


function createAndSubscribe() {
	console.log('[EnergyMatchSettledListener] Creating WebSocketProvider and subscribing...');

	// Fresh provider on every (re)connect — do NOT reuse the old one.
	const wsProvider = new ethers.WebSocketProvider(env.ethereumWsUrl);
	const websocket = wsProvider.websocket as any; // Cast to any to access the underlying WebSocket

	// Detect the silent socket close and reconnect.
	// WebSocketLike does not declare .on(), so we cast to any for the event listener.
	websocket.on('close', (code: number, reason: string) => {
		console.warn(
			`[EnergyMatchSettledListener] WebSocket closed (code=${code}, reason=${reason}). ` +
			`Reconnecting in ${RECONNECT_DELAY_MS}ms...`
		);
		settlementContractReader = null;
		setTimeout(createAndSubscribe, RECONNECT_DELAY_MS);
	});

	// Optional: log socket errors. 'close' fires right after and drives the reconnect.
	websocket.on('error', (err: Error) => {
		console.error('[EnergyMatchSettledListener] WebSocket error:', err.message);
	});

	settlementContractReader = new ethers.Contract(ES, EnergySettlementAbi.abi, wsProvider);

	settlementContractReader.on(
		'MatchSettled',
		async (from: string, to: string, amount: bigint, price: bigint, timestamp: bigint) => {
			try {
				const householdFrom = await reverseResolveHouseholdId(from);
				const householdTo = await reverseResolveHouseholdId(to);

				if (!householdFrom || !householdTo) {
					console.error(
					`[EnergyMatchSettledListener] Could not resolve household IDs for addresses: from=${from}, to=${to}`
					);
					return;
				}

				console.log(
					`[EnergyMatchSettledListener] Match settled: from=${householdFrom.household_id}, ` +
					`to=${householdTo.household_id}, amount=${amount}, price=${price}, timestamp=${timestamp}`
				);

				writeEnergySettlement(
					householdFrom.household_id,
					householdTo.household_id,
					Number(ethers.formatUnits(amount, 18)),
					Number(ethers.formatUnits(price, 18)),
					new Date(Number(timestamp) * 1000)
				);
			} catch (err: any) {
				console.error('[EnergyMatchSettledListener] error processing MatchSettled:', err.message);
			}
		}
	);

	console.log('[EnergyMatchSettledListener] listening for MatchSettled events...');
}

export function startEnergyMatchSettledListener() {
	createAndSubscribe();
}