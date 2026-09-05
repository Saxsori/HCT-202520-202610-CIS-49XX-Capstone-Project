import { ethers } from 'ethers';
import EnergyMintAttestorAbi from '../contracts/EnergyMintAttestor.json';
import EnergyTokenAbi from '../contracts/EnergyToken.json';
import { redisClient } from '../index';
import { reverseResolveHouseholdId } from '../energy/claim-utils';


export function startMintExecutionListener(provider: ethers.Provider, attestationAddress: string) {
    const contract = new ethers.Contract(attestationAddress, EnergyMintAttestorAbi.abi, provider);

    contract.on('ClaimExecution', async (claimId, householdAddress, amount) => {
        try {
            const household = await reverseResolveHouseholdId(householdAddress);
			const householdId = household.household_id;
            const amountKw = Number(ethers.formatUnits(amount, 18));
            const current = Number((await redisClient.zScore('energy:net', householdId)) ?? 0);
            await redisClient.zAdd('energy:net', { score: current + amountKw, value: householdId });

            console.log(`[MintExecutionListener] confirmed surplus for ${householdId}: +${amountKw}kW (claim ${claimId})`);
        } catch (err: any) {
            console.error('[MintExecutionListener] error processing ClaimExecution:', err.message);
        }
    });

    console.log('[MintExecutionListener] listening for ClaimExecution events...');
}

export function startMintApproverListener(provider: ethers.Provider, attestationAddress: string) {
	const wallet = new ethers.Wallet(process.env.WALLET_ADDRESS_R_PRIVATE_KEY!, provider);
	const contract = new ethers.Contract(attestationAddress, EnergyMintAttestorAbi.abi, wallet);

	contract.on('ClaimApproved', async (claimId, householdAddress, amount) => {
		try {
			const tx = await contract.executeClaim(claimId);
			await tx.wait();

			console.log(`[MintApproverListener] executed claim ${claimId} for household ${householdAddress} with amount ${amount}`);			
		} catch (err: any) {
			console.error('[MintApproverListener] error processing ClaimApproved:', err.message);
		}
	});

	console.log('[MintApproverListener] listening for ClaimApproved events...');
}

export function startTokenMintListener(provider: ethers.Provider, tokenAddress: string) {
	const contract = new ethers.Contract(tokenAddress, EnergyTokenAbi.abi, provider);
	contract.on('Minted', async (to, amount) => {
		try {
			const amountKw = Number(ethers.formatUnits(amount, 18));
			const household = await reverseResolveHouseholdId(to);
			const householdId = household.household_id;

			console.log(`[TokenMintListener] confirmed surplus for ${householdId}: +${amountKw}kW (minted to ${to})`);
		} catch (err: any) {
			console.error('[TokenMintListener] error processing Transfer event:', err.message);
		}
	});
}