import { ethers } from 'ethers';
import { minAttestorContractReader, relayerSigner, minAttestorContractWritter, tokenContractReader } from '../repositories/blockchain.repository';
import { reverseResolveHouseholdId } from '../repositories/wallet.repository';
import { finalizeClaim, ClaimStatus  } from '../services/energy.service';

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
				const tx = await minAttestorContractWritter.executeClaim(claimId);
				await tx.wait();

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
	console.log('[TokenMintListener] listening for Minted events...');
}


// Handles claims nobody finished (no votes, or events missed while the relayer was down)
const EXPIRY_MS = 10 * 60 * 1000; // epoch length + attestation time; must be < PENDING_TTL_SECONDS
const SWEEP_EVERY_MS = 60 * 1000;

// This function periodically checks for stale pending claims and finalizes them based on their on-chain status
// It ensures that claims that have not been executed or rejected within the expected time frame are marked as expired or failed
// This is important for maintaining the integrity of the claim processing system and ensuring that all claims are eventually resolved
export function startClaimSweeper() {
	setInterval(async () => {
		try {
			const { getStalePendingClaimIds } = await import('../repositories/redis.repository');
			for (const id of await getStalePendingClaimIds(EXPIRY_MS)) {
				const onchain = await minAttestorContractReader.claims(id);
 
				let status: ClaimStatus;
				let reason: string | undefined;
				if (onchain.household === ethers.ZeroAddress) { status = 'failed'; reason = 'claim never reached the chain'; }
				else if (onchain.executed) status = 'executed';
				else if (onchain.rejected) status = 'rejected';
				else { status = 'expired'; reason = 'no attestation within window'; }
 
				await finalizeClaim(id, status, reason);
			}
		} catch (err: any) {
			console.error('[Sweeper]', err.message);
		}
	}, SWEEP_EVERY_MS);
}
