import {getDb} from '../config/database';

export function resolveHouseholdIdToAddress(householdId: string): string {
	const db = getDb();
	const row = db.prepare('SELECT ethereum_address FROM households WHERE household_id = ?').get(householdId);
	if (!row || !row.ethereum_address || row.ethereum_address.trim() === '') {
		console.error(`No Ethereum address found for household ID: ${householdId}`);
		throw new Error(`No Ethereum address found for household ID: ${householdId}`);
	}
	return row.ethereum_address;
}