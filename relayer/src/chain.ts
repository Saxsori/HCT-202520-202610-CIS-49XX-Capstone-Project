import { ethers } from 'ethers';
import EnergyMintAttestorAbi from './contracts/EnergyMintAttestor.json';
import EnergyTokenAbi from './contracts/EnergyToken.json';
import EnergySettlementAbi from './contracts/EnergySettlement.json';
import deployment from './contracts/contract-address.json';


// The RETRYABLE set contains error codes that indicate a transient error, which may succeed if retried.
// These errors are typically network-related or temporary issues with the Ethereum node, and retrying the transaction may resolve the issue.
const RETRYABLE = new Set([
	'ECONNREFUSED','ETIMEDOUT','ENOTFOUND','EAI_AGAIN',
	'SERVER_ERROR','NETWORK_ERROR','TIMEOUT','BAD_DATA','UNKNOWN_ERROR',
]);
function isRetryable(err: any) {
  return RETRYABLE.has(err?.code) || RETRYABLE.has(err?.error?.code);
}

async function withBackoff<T>(fn: () => Promise<T>, max = 8): Promise<T> {
	let delay = 500;
	for (let i = 0; i < max; i++) {
		try { return await fn(); }
		catch (err: any) {
			if (err?.code === 'NONCE_EXPIRED') { signer.reset(); }
			else if (!isRetryable(err) || i === max - 1) throw err;
			await new Promise(r => setTimeout(r, delay + Math.random() * delay));
			delay = Math.min(delay * 2, 10_000);
		}
	}
	throw new Error('unreachable');
}
// The signer is used for sending transactions, while the eventProvider is used for listening to events.

export const provider = new ethers.JsonRpcProvider(process.env.ETHEREUM_RPC_URL!);
const signer = new ethers.NonceManager(new ethers.Wallet(process.env.RELAYER_PRIVATE_KEY!, provider));

export const mintAttestationWritter = new ethers.Contract(deployment.EnergyMintAttestor, EnergyMintAttestorAbi.abi, signer);
export const settlementWritter = new ethers.Contract(deployment.EnergySettlement, EnergySettlementAbi.abi, signer);
export const tokenInterface = new ethers.Interface(EnergyTokenAbi.abi);
export const settlementAddress = deployment.EnergySettlement;


// Transaction queue to ensure that transactions are sent in order and to handle nonce management.
// The sendTx function wraps a transaction function and ensures that it is executed in sequence, waiting for the previous transaction to complete before sending the next one.
// This is important because Ethereum transactions must be sent in order, and if a transaction fails, we need to reset the nonce to avoid issues with subsequent transactions.
// The txQueue variable holds a promise that resolves when the last transaction has been sent and confirmed. Each new transaction is added to the queue, ensuring that they are processed in order.
let queue: Promise<unknown> = Promise.resolve();
export async function sendTx(
	fn: () => Promise<ethers.TransactionResponse>,
	confirmations = 1,
	timeoutMs = 120_000,
): Promise<ethers.TransactionReceipt> {
	const run = queue.then(async () => {
	const tx = await withBackoff(fn);
	const receipt = await withBackoff(() => tx.wait(confirmations, timeoutMs));
		if (!receipt) throw new Error('no receipt');
		return receipt;
	});
	queue = run.catch(() => undefined);
	return run;
}

export function revertReason(err: any): string {
	return (
		err?.revert?.name ??
		err?.reason ??
		err?.shortMessage ??
		err?.message ??
		'unknown error'
	);
}