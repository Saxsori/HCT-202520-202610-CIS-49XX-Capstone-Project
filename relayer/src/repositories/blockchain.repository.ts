import { ethers } from 'ethers';
import { env } from '../config/env';
import EnergyMintAttestorAbi from '../contracts/EnergyMintAttestor.json';
import EnergyTokenAbi from '../contracts/EnergyToken.json';
import EnergySettlementAbi from '../contracts/EnergySettlement.json';
import PaymentTokenAbi from '../contracts/PaymentToken.json';
import deployment from '../contracts/contract-address.json';



const EMA = deployment.EnergyMintAttestor;
const ET = deployment.EnergyToken;
const ES = deployment.EnergySettlement;
const PT = deployment.PaymentToken;



export const provider = new ethers.JsonRpcProvider(env.ethereumRpcUrl);
export const eventProvider = new ethers.WebSocketProvider(env.ethereumWsUrl);

// a dead websocket means silent listeners: exit so Docker (restart: unless-stopped) restarts the relayer
(eventProvider.websocket as any).on('close', (code: number) => {
	console.error(`[eventProvider] websocket closed (code=${code}), exiting so the relayer restarts`);
	process.exit(1);
});


const baseWallet = new ethers.Wallet(env.relayerPrivateKey, provider);
export const relayerSigner = new ethers.NonceManager(baseWallet);



export const tokenContractWritter = new ethers.Contract(ET, EnergyTokenAbi.abi, relayerSigner);
export const minAttestorContractWritter = new ethers.Contract(EMA, EnergyMintAttestorAbi.abi, relayerSigner);
export const settlementContractWritter = new ethers.Contract(ES, EnergySettlementAbi.abi, relayerSigner);
export const paymentContractWritter = new ethers.Contract(PT, PaymentTokenAbi.abi, relayerSigner);



// Readers for event listening
// We use a separate WebSocket provider for event listening to avoid nonce issues and to ensure we can listen to events even if the relayerSigner is busy with transactions.
// The relayerSigner is used for sending transactions, while the eventProvider is used for listening to events.
// The connection is websocket-based, which allows for real-time event listening without polling. This is crucial for the relayer to react to events as they happen on the blockchain.
export const tokenContractReader = new ethers.Contract(ET, EnergyTokenAbi.abi, eventProvider);
export const minAttestorContractReader = new ethers.Contract(EMA, EnergyMintAttestorAbi.abi, eventProvider);
export const settlementContractReader = new ethers.Contract(ES, EnergySettlementAbi.abi, eventProvider);
export const paymentContractReader = new ethers.Contract(PT, PaymentTokenAbi.abi, eventProvider);



export const minAttestorContractHttp = new ethers.Contract(EMA, EnergyMintAttestorAbi.abi, provider);

// Transaction queue to ensure that transactions are sent in order and to handle nonce management.
// The sendTx function wraps a transaction function and ensures that it is executed in sequence, waiting for the previous transaction to complete before sending the next one.
// This is important because Ethereum transactions must be sent in order, and if a transaction fails, we need to reset the nonce to avoid issues with subsequent transactions.
// The txQueue variable holds a promise that resolves when the last transaction has been sent and confirmed. Each new transaction is added to the queue, ensuring that they are processed in order.
let txQueue: Promise<unknown> = Promise.resolve();
export function sendTx<T>(fn: () => Promise<T>): Promise<T> {
	const run = txQueue.then(async () => {
		try {
			return await fn();
		} catch (err: any) {
			relayerSigner.reset();   // resync nonce from the chain after any failure
			if (err.code === 'NONCE_EXPIRED') return await fn();
			throw err;
		}
	});
	txQueue = run.catch(() => undefined); // keep the queue alive after errors
	return run;
}