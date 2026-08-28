import {getDb} from '../config/database';

export function resolveHouseholdIdToAddress(householdId: string): string {
	const db = getDb();
	const row = db.prepare('SELECT wallet_address FROM wallets WHERE household_id = ?').get(householdId);
	if (!row || !row.wallet_address || row.wallet_address.trim() === '') {
		console.error(`No wallet address found for household ID: ${householdId}`);
		throw new Error(`No wallet address found for household ID: ${householdId}`);
	}
	return row.wallet_address;
}