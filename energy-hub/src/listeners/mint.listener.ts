import { ethers } from 'ethers';
import { minAttestorContractReader, tokenContractReader } from '../repositories/blockchain.repository';
import { reverseResolveHouseholdId } from '../repositories/wallet.repository';
import { finalizeClaim  } from '../services/claim.service';


const toHex = (claimId: bigint) => ethers.toBeHex(claimId, 32);
const logErr = (e: any) => console.error('[ClaimListener]', e.message);


export function startMintExecutionListener(provider: ethers.Provider) {
	const subscribe = () => {
		// Listen for ClaimExecution and ClaimRejected events from the minAttestorContractReader
		minAttestorContractReader.on('ClaimExecution', (claimId) => {
			finalizeClaim(toHex(claimId), 'executed').catch(logErr);
		});
		minAttestorContractReader.on('ClaimRejected', (claimId) => {
			finalizeClaim(toHex(claimId), 'rejected').catch(logErr);
		});
	};

	provider.on('error', (error) => {
		console.error('[MintExecutionListener] error on provider: ', error.message);
		minAttestorContractReader.removeAllListeners('ClaimExecution');
		minAttestorContractReader.removeAllListeners('ClaimRejected');
		subscribe();
	});

	subscribe();
    console.log('[EnergyHub][MintExecutionListener] listening for ClaimExecution - ClaimRejected events...');
}


export function startMintApproverListener(provider: ethers.Provider) {
	const subscribe = () => {
		minAttestorContractReader.on('ClaimApproved', async (claimId, householdAddress, amount) => {
			try {
				const household = await reverseResolveHouseholdId(householdAddress);
				console.log(`[EnergyHub][MintApproverListener] approved claim ${toHex(claimId)} for household ${household.household_id} amount ${ethers.formatUnits(amount, 18)}`);
			} catch (error: any) {
				console.error('[MintApproverListener] error processing ClaimApproved:', error.message);
			}
		});
		minAttestorContractReader.on('ClaimApproval', async (claimId, attestor) => {
			try {
				console.log(`[EnergyHub][MintApproverListener] approved claim ${claimId} by attestor ${attestor}`);
			} catch (error: any) {
				console.error('[MintApproverListener] error processing ClaimApproval:', error.message);
			}
		});
	};

	provider.on('error', (error) => {
		console.error('[MintApproverListener] error on provider:', error.message);
		minAttestorContractReader.removeAllListeners('ClaimApproved');
		minAttestorContractReader.removeAllListeners('ClaimApproval');
		subscribe();
	});

	subscribe();
	console.log('[EnergyHub][MintApproverListener] listening for ClaimApproved events...');
}


export function startTokenMintListener(provider: ethers.Provider) {

	const subscribe = () => {
		tokenContractReader.on('Minted', async (to, amount) => {
			try {
				const household = await reverseResolveHouseholdId(to);
				console.log(`[EnergyHub][TokenMintListener] minted ${ethers.formatUnits(amount, 18)} to ${household.household_id}`);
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
	console.log('[EnergyHub][TokenMintListener] listening for Minted events...');
}

