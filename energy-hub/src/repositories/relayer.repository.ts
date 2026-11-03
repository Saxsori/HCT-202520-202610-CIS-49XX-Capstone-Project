import { env } from '../config/env';
import { type TradeMatchWithAddress } from '../types/trade-match.types';


const URL_ = env.relayerApiUrl;
const TOKEN = env.relayerApiToken;

async function call<T>(path: string, body: unknown, timeoutMs = 180_000): Promise<T> {
	const r = await fetch(URL_ + path, {
		method: 'POST',
		headers: { 'content-type': 'application/json', 'x-relayer-token': TOKEN },
		body: JSON.stringify(body),
		signal: AbortSignal.timeout(timeoutMs),
	});
	const j: any = await r.json().catch(() => ({}));
	if (!r.ok || j.ok === false) throw new Error(j.error ?? `relayer HTTP ${r.status}`);
	return j as T;
}

export const relayer = {
	submitClaim: (claimId: string, household: string, amountKwh: number) =>
		call<{ txHash: string }>('/claims/submit', { claimId, household, amountKwh }),
	executeClaim: (claimId: string) =>
		call<{ txHash: string }>('/claims/execute', { claimId }),
	settle: (transfers: TradeMatchWithAddress[]) =>
		call<{ txHash: string; outcomes: boolean[] }>('/settle', {
			transfers: transfers.map(t => ({ from: t.from.toString(), to: t.to.toString(), amount: t.amount.toString(), price: t.price.toString() })),
		}),
};