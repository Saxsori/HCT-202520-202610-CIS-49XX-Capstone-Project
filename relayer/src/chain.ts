import { ethers } from 'ethers';
import EnergyMintAttestorAbi from './contracts/EnergyMintAttestor.json';
import EnergyTokenAbi from './contracts/EnergyToken.json';
import EnergySettlementAbi from './contracts/EnergySettlement.json';
import deployment from './contracts/contract-address.json';


// The signer is used for sending transactions, while the eventProvider is used for listening to events.

const provider = new ethers.JsonRpcProvider(process.env.ETHEREUM_RPC_URL!);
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
export function sendTx<T>(fn: () => Promise<T>): Promise<T> {
	const run = queue.then(async () => {
		try { return await fn(); }
		catch (err: any) {
			signer.reset();
			if (err?.code === 'NONCE_EXPIRED') return await fn();
			throw err;
		}
	});
	queue = run.catch(() => undefined);
	return run;
}
