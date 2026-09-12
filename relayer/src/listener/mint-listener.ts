import { ethers } from 'ethers';
import { redisClient } from '../index';
import { reverseResolveHouseholdId, minAttestorContractReader, relayerSigner, minAttestorContractWritter, tokenContractReader } from '../energy/claim-utils';


export function startMintExecutionListener(provider: ethers.Provider, attestationAddress: string) {
	const subscribe = () => {
		minAttestorContractReader.on('ClaimExecution', async (claimId, householdAddress, amount) => {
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
	};

	provider.on('error', (error) => {
		console.error('[MintExecutionListener] error on provider:', error.message);
		minAttestorContractReader.removeAllListeners('ClaimExecution');
		subscribe();
	});

	subscribe();
    console.log('[MintExecutionListener] listening for ClaimExecution events...');
}


export function startMintApproverListener(provider: ethers.Provider, attestationAddress: string) {
	const subscribe = () => {
		minAttestorContractReader.on('ClaimApproved', async (claimId, householdAddress, amount) => {
			try {
				const tx = await minAttestorContractWritter.executeClaim(claimId);
				await tx.wait();

				console.log(`[MintApproverListener] executed claim ${claimId} for household ${householdAddress} with amount ${amount}`);			
			} catch (err: any) {
				relayerSigner.reset();
				console.error('[MintApproverListener] error processing ClaimApproved:', err.message);
			}
		});
	};

	provider.on('error', (error) => {
		relayerSigner.reset();
		console.error('[MintApproverListener] error on provider:', error.message);
		minAttestorContractReader.removeAllListeners('ClaimApproved');
		subscribe();
	});

	subscribe();

	console.log('[MintApproverListener] listening for ClaimApproved events...');
}


export function startTokenMintListener(provider: ethers.Provider, tokenAddress: string) {

	const subscribe = () => {
		tokenContractReader.on('Minted', async (to, amount) => {
			try {
				const amountKw = Number(ethers.formatUnits(amount, 18));
				const household = await reverseResolveHouseholdId(to);
				const householdId = household.household_id;

				console.log(`[TokenMintListener] confirmed surplus for ${householdId}: +${amountKw}kW (minted to ${to})`);
			} catch (err: any) {
				console.error('[TokenMintListener] error processing Transfer event:', err.message);
			}
		});
	};

	provider.on('error', (error) => {
		console.error('[TokenMintListener] error on provider:', error.message);
		tokenContractReader.removeAllListeners('Minted');
		subscribe();
	});

	subscribe();
}