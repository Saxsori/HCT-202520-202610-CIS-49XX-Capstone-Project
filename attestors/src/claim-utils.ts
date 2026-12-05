import { ethers } from 'ethers';
import axios, { AxiosInstance } from 'axios';
import { WalletUser } from './types/admin.types';


export function currentEpoch(intervalSeconds = 30): number {
    return Math.floor(Date.now() / 1000 / intervalSeconds) * intervalSeconds;
}

export function computeClaimId(householdId: string, epoch: number): string {
    return ethers.keccak256(
        ethers.AbiCoder.defaultAbiCoder().encode(['string', 'uint256'], [householdId, epoch])
    );
}

export async function resolveHouseholdIdToAddress(householdId: string): Promise<WalletUser> {
	const apiUrl = process.env.DOCKER_ADMIN_API_URL;
	if (!apiUrl) {
		throw new Error('DOCKER_ADMIN_API_URL is not defined');
	}
	const axiosInstance: AxiosInstance = axios.create({
		baseURL: apiUrl,
		timeout: 5000,
	});

	try {
		const response = await axiosInstance.get(`/api/wallet/${householdId}`);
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

