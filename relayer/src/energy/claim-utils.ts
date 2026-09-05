import { ethers } from 'ethers';
import axios, { AxiosInstance } from 'axios';
import { WalletUser } from '../types/admin.types';


export function currentEpoch(timestamp: number, intervalSeconds: number): number {
    return Math.floor(timestamp / 1000 / intervalSeconds) * intervalSeconds;
}

export function computeClaimId(householdId: string, epoch: number): string {
    return ethers.keccak256(
        ethers.AbiCoder.defaultAbiCoder().encode(['string', 'uint256'], [householdId, epoch])
    );
}

export async function resolveHouseholdIdToAddress(householdId: string): Promise<WalletUser> {
	const apiUrl = process.env.ADMIN_API_URL;
	if (!apiUrl) {
		throw new Error('ADMIN_API_URL is not defined');
	}
	const axiosInstance: AxiosInstance = axios.create({
		baseURL: apiUrl,
		timeout: 5000,
	});

	try {
		const response = await axiosInstance.get(`/wallet/${householdId}`);
		if (response.status === 200 && response.data) {
			return response.data as WalletUser;
		} else {
			throw new Error(`Failed to resolve household ID: ${householdId}. Status: ${response.status}`);
		}
	} catch (error) {
		console.error(`Error resolving household ID: ${householdId}`, error);
		throw error;
	}
}

export async function reverseResolveHouseholdId(walletAddress: string): Promise<WalletUser> {
	const apiUrl = process.env.ADMIN_API_URL;
	if (!apiUrl) {
		throw new Error('ADMIN_API_URL is not defined');
	}
	const axiosInstance: AxiosInstance = axios.create({
		baseURL: apiUrl,
		timeout: 5000,
	});

	try {
		const response = await axiosInstance.get(`/wallet/address/${walletAddress}`);
		if (response.status === 200 && response.data) {
			return response.data as WalletUser;
		} else {
			throw new Error(`Failed to reverse resolve wallet address: ${walletAddress}. Status: ${response.status}`);
		}
	} catch (error) {
		console.error(`Error reverse resolving wallet address: ${walletAddress}`, error);
		throw error;
	}
}
