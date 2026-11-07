import { ref, computed } from 'vue';
import { Contract, JsonRpcProvider, formatUnits } from 'ethers';
import contractAddresses from '@/contracts/contract-address.json'; // written by scripts/deploy.ts
import { useHouseholdWalletLink } from './useHouseholdWalletLink';

// Only the event we need (EnergySettlement.sol). from/to are indexed,
// so the node can filter by household address for us.
const SETTLEMENT_ABI = [
  'event MatchSettled(address indexed from, address indexed to, uint256 amount, uint256 price, uint256 timestamp)',
];

export interface TransferRow {
  id: string;                  // txHash + log index (unique key for v-for)
  type: 'Sent' | 'Received';
  counterparty: string;        // the receiver household's wallet address
  householdId: string | null;  // the sender household's ID, null if not registered
  amount: number;              // energy tokens
  payment: number;             // payment tokens (total paid for this match)
  timestamp: number;           // unix ms
  label: string;               // e.g. "05 Nov, 14:32"
  txHash: string;
}

export function useTransferHistory() {
  const { getHouseholdByWalletAddress } = useHouseholdWalletLink();

  const transfers = ref<TransferRow[]>([]);
  const loading = ref(false);
  const error = ref<string | null>(null);

  // Resolve each unique counterparty address once; null if unknown or the lookup fails
  async function resolveHouseholds(addresses: string[]) {
    const unique = [...new Set(addresses)];
    const ids = await Promise.all(
      unique.map(addr =>
        getHouseholdByWalletAddress(addr)
          .then(id => (id ? String(id) : null))
          .catch(() => null),
      ),
    );
    return new Map(unique.map((addr, i) => [addr, ids[i]]));
  }

  async function loadTransfers(walletAddress: string) {
    if (!walletAddress) return;
    loading.value = true;
    error.value = null;

    try {
      // 1) Query the blockchain for transfer events
      const provider = new JsonRpcProvider(import.meta.env.VITE_RPC_URL ?? 'http://127.0.0.1:8545');
      const settlement = new Contract(contractAddresses.EnergySettlement, SETTLEMENT_ABI, provider);

      // 2) Only transfers involving my household (sent + received)
      const [sent, received] = await Promise.all([
        settlement.queryFilter(settlement.filters.MatchSettled(walletAddress, null)),
        settlement.queryFilter(settlement.filters.MatchSettled(null, walletAddress)),
      ]);

      const me = walletAddress.toLowerCase();
      const seen = new Set<string>(); // a self-trade would show up in both queries
      const rows: TransferRow[] = [];

      for (const e of [...sent, ...received] as any[]) {
        const id = `${e.transactionHash}-${e.index}`;
        if (seen.has(id)) continue;
        seen.add(id);

        const isSent = e.args.from.toLowerCase() === me;
        const ms = Number(e.args.timestamp) * 1000;

        rows.push({
          id,
          type: isSent ? 'Sent' : 'Received',
          counterparty: isSent ? e.args.to : e.args.from,
          householdId: null, // filled in below
          amount: Number(formatUnits(e.args.amount, 18)),
          payment: Number(formatUnits(e.args.price, 18)), // "price" in the event is the total payment
          timestamp: ms,
          label: new Date(ms).toLocaleString('en-GB', {
            day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit',
          }),
          txHash: e.transactionHash,
        });
      }

      // 3) Look up the household ID for each counterparty
      const households = await resolveHouseholds(rows.map(r => r.counterparty));
      for (const r of rows) {
        r.householdId = households.get(r.counterparty) ?? null;
      }

      // 4) Newest first
      transfers.value = rows.sort((a, b) => b.timestamp - a.timestamp);
    } catch (err: any) {
      console.error('Failed to load transfer history', err);
      error.value = err?.message ?? 'Could not load transfer history';
    } finally {
      loading.value = false;
    }
  }

  const totalSent = computed(() =>
    transfers.value.filter((t) => t.type === 'Sent').reduce((s, t) => s + t.amount, 0),
  );
  const totalReceived = computed(() =>
    transfers.value.filter((t) => t.type === 'Received').reduce((s, t) => s + t.amount, 0),
  );

  return { transfers, loading, error, totalSent, totalReceived, loadTransfers };
}