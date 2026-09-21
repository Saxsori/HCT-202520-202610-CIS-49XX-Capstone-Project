import { ethers } from 'ethers';
import axios, { AxiosInstance } from 'axios';
import { WalletUser } from '../types/admin.types';
import EnergyMintAttestorAbi from '../contracts/EnergyMintAttestor.json';
import EnergyTokenAbi from '../contracts/EnergyToken.json';
import EnergySettlementAbi from '../contracts/EnergySettlement.json';
import PaymentTokenAbi from '../contracts/PaymentToken.json';
import deployment from '../contracts/contract-address.json';


const EMA_CONTRACT_ADDRESS = deployment.EnergyMintAttestor;
const ET_CONTRACT_ADDRESS = deployment.EnergyToken;
const ES_CONTRACT_ADDRESS = deployment.EnergySettlement;
const PT_CONTRACT_ADDRESS = deployment.PaymentToken;

export const provider = new ethers.JsonRpcProvider(process.env.ETHEREUM_RPC_URL!);
const baseWallet = new ethers.Wallet(process.env.WALLET_ADDRESS_R_PRIVATE_KEY!, provider);
export const relayerSigner = new ethers.NonceManager(baseWallet);

export const tokenContractWritter =  new ethers.Contract(ET_CONTRACT_ADDRESS, EnergyTokenAbi.abi, relayerSigner);
export const minAttestorContractWritter = new ethers.Contract(EMA_CONTRACT_ADDRESS, EnergyMintAttestorAbi.abi, relayerSigner);
export const settlementContractWritter = new ethers.Contract(ES_CONTRACT_ADDRESS, EnergySettlementAbi.abi, relayerSigner);
export const paymentContractWritter = new ethers.Contract(PT_CONTRACT_ADDRESS, PaymentTokenAbi.abi, relayerSigner);

export const tokenContractReader = new ethers.Contract(ET_CONTRACT_ADDRESS, EnergyTokenAbi.abi, provider);
export const minAttestorContractReader = new ethers.Contract(EMA_CONTRACT_ADDRESS, EnergyMintAttestorAbi.abi, provider);
export const settlementContractReader = new ethers.Contract(ES_CONTRACT_ADDRESS, EnergySettlementAbi.abi, provider);
export const paymentContractReader = new ethers.Contract(PT_CONTRACT_ADDRESS, PaymentTokenAbi.abi, provider);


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
		const response = await axiosInstance.get(`/api/wallet/address/${walletAddress}`);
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
