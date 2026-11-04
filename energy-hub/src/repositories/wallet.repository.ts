import axios from 'axios';
import { env } from '../config/env';
import { WalletUser } from '../types/admin.types';

const client = axios.create({ baseURL: env.adminApiUrl, timeout: 5000 });

async function getWallet(path: string, label: string): Promise<WalletUser> {
	try {
		const response = await client.get(path);
		if (response.status === 200 && response.data) return response.data as WalletUser;
		throw new Error(`Failed to resolve ${label}. Status: ${response.status}`);
	} catch (error) {
		console.error(`Error resolving ${label}`, error);
		throw error;
	}
}

export function resolveHouseholdIdToAddress(householdId: string): Promise<WalletUser> {
	return getWallet(`/api/wallet/${householdId}`, `household ID: ${householdId}`);
}

export function reverseResolveHouseholdId(walletAddress: string): Promise<WalletUser> {
	return getWallet(`/api/wallet/address/${walletAddress}`, `wallet address: ${walletAddress}`);
}