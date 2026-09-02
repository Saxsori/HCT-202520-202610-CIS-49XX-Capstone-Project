import { ethers } from 'ethers';
import AttestationAbi from '../contracts/EnergyMintAttestation.json';
import { redisClient } from '../index';
import { reverseResolveHouseholdId } from './wallet.repository';

export function startMintListener(provider: ethers.Provider, attestationAddress: string) {
    const contract = new ethers.Contract(attestationAddress, AttestationAbi.abi, provider);

    contract.on('MintExecuted', async (claimId, householdAddress, amount) => {
        try {
            const householdId = await reverseResolveHouseholdId(householdAddress);
            const amountKw = Number(amount) / 1000;

            const current = Number((await redisClient.zScore('energy:net', householdId)) ?? 0);
            await redisClient.zAdd('energy:net', { score: current + amountKw, value: householdId });

            console.log(`[MintListener] confirmed surplus for ${householdId}: +${amountKw}kW (claim ${claimId})`);
        } catch (err: any) {
            console.error('[MintListener] error processing MintExecuted:', err.message);
        }
    });

    console.log('[MintListener] listening for MintExecuted events...');
}