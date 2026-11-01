import { ethers } from 'ethers';
import { minAttestorContractReader, relayerSigner, minAttestorContractWritter, tokenContractReader, sendTx } from '../repositories/blockchain.repository';
import { reverseResolveHouseholdId } from '../repositories/wallet.repository';
import { finalizeClaim, ClaimStatus  } from '../services/claim.service';
import { setNetEnergy } from '../repositories/redis.repository';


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
    console.log('[MintExecutionListener] listening for ClaimExecution - ClaimRejected events...');
}


export function startMintApproverListener(provider: ethers.Provider) {
	const subscribe = () => {
		minAttestorContractReader.on('ClaimApproved', async (claimId, householdAddress, amount) => {
			try {
				await sendTx(async () => {
					const t = await minAttestorContractWritter.executeClaim(claimId);
					await t.wait();
					return t;
				});
				console.log(`[MintApproverListener] executed claim ${claimId} for household ${householdAddress} with amount ${amount}`);			
			} catch (err: any) {
				relayerSigner.reset();
				console.error('[MintApproverListener] error processing ClaimApproved:', err.message);
				try {
					// don't mark failed if it actually got executed (e.g. someone else executed it first)
					const onchain = await minAttestorContractReader.claims(claimId);
					if (!onchain.executed) {
						await finalizeClaim(toHex(claimId), 'failed', err.shortMessage ?? err.message);
					}
				} catch (e: any) {
					logErr(e);
				}
			}
		});
		minAttestorContractReader.on('ClaimApproval', async (claimId, attestor) => {
			try {
				console.log(`[MintApproverListener] approved claim ${claimId} by attestor ${attestor}`);
			} catch (error: any) {
				console.error('[MintApproverListener] error processing ClaimApproval:', error.message);
			}
		});
	};

	provider.on('error', (error) => {
		console.error('[MintApproverListener] error on provider:', error.message);
		relayerSigner.reset();
		minAttestorContractReader.removeAllListeners('ClaimApproved');
		subscribe();
	});

	subscribe();
	console.log('[MintApproverListener] listening for ClaimApproved events...');
}


export function startTokenMintListener(provider: ethers.Provider) {

	const subscribe = () => {
		tokenContractReader.on('Minted', async (to, amount) => {
			try {
				const household = await reverseResolveHouseholdId(to);
				console.log(`[TokenMintListener] minted ${ethers.formatUnits(amount, 18)} to ${household.household_id}`);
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
	console.log('[TokenMintListener] listening for Minted events...');
}

