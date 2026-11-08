<template>
  <ion-page>
	<main-header header-title="Settlement & Wallet" />

	<ion-content class="ion-padding">
		<ion-refresher slot="fixed" @ionRefresh="onRefresh">
			<ion-refresher-content />
		</ion-refresher>
		<div style="display: flex; justify-content: flex-end; width: 100%;">
    	<button v-if="linkedAddress" class="link-btn" @click="router.push('/Transferhistory')">
        View Transfer History
    	</button>
		</div>
		<!-- Balances -->
		<div class="balance-grid">
			<div class="tile">
				<p class="eyebrow">ENERGY TOKENS</p>
				<p class="tile-value text-primary">{{ formatAmount(ebalance) }}</p>
				<p class="tile-unit">kWh</p>
				<p class="tile-sub">1 token = 1 kWh</p>
			</div>
			<div class="tile">
				<p class="eyebrow">PAYMENT BALANCE</p>
				<p class="tile-value">{{ formatAmount(pbalance) }}</p>
				<p class="tile-unit">AED</p>
				<p class="tile-sub">Settlement credit</p>
			</div>
		</div>

		<!-- Connected wallet -->
		<ion-card>
			<ion-card-content>
				<div class="card-header">
					<p class="eyebrow">CONNECTED WALLET</p>
					<span class="status-badge" :class="walletStatus.tone">
						<span class="status-dot" />
						{{ walletStatus.label }}
					</span>
				</div>

				<template v-if="linkedAddress">
					<div class="detail-row">
						<span class="detail-label">Address</span>
						<button class="address" aria-label="Copy wallet address" @click="copyAddress">
							{{ shortAddress(linkedAddress) }}
							<ion-icon :icon="copyOutline" />
						</button>
					</div>
					<div class="detail-row">
						<span class="detail-label">Network</span>
						<span class="detail-value">{{ networkName }}</span>
					</div>
				</template>

				<ion-list v-else lines="none" class="connect-list">
					<wallet-connect-button />
				</ion-list>
			</ion-card-content>
		</ion-card>

		<!-- Recent transactions -->
		<ion-card>
			<ion-card-content>
			<div class="card-header">
				<p class="eyebrow">RECENT TRANSACTIONS</p>
			</div>
				<div class="filter-toggle">
					<button
						v-for="f in filters"
						:key="f.key"
						class="filter-btn"
						:class="{ active: filter === f.key }"
						@click="filter = f.key"
					>
						{{ f.label }}
					</button>
				</div>

				<div v-if="historyLoading && transactions.length === 0" class="tx-empty">
					<ion-spinner name="dots" />
				</div>
				<p v-else-if="historyError" class="tx-empty error-message">{{ historyError }}</p>
				<p v-else-if="!linkedAddress" class="tx-empty">Link a wallet to see your settlements.</p>
				<p v-else-if="visibleTransactions.length === 0" class="tx-empty">No transactions yet.</p>

				<div v-else class="tx-list">
					<div class="tx-item" v-for="tx in visibleTransactions" :key="tx.id">
						<div class="tx-icon" :class="tx.direction">
							<ion-icon :icon="tx.direction === 'earned' ? arrowUpOutline : arrowDownOutline" />
						</div>
						<div class="tx-left">
							<p class="tx-title">{{ tx.direction === 'earned' ? 'Energy shared' : 'Energy received' }}</p>
							<p class="tx-sub">{{ tx.direction === 'earned' ? 'To' : 'From' }} {{ tx.counterparty }}</p>
							<p class="tx-time">{{ formatTime(tx.timestamp) }}</p>
						</div>
						<div class="tx-right">
							<p class="tx-amount" :class="tx.direction">
								{{ tx.direction === 'earned' ? '+' : '−' }}{{ tx.paymentAed.toFixed(2) }} AED
							</p>
							<p class="tx-kwh">{{ tx.energyKwh.toFixed(1) }} kWh</p>
						</div>
					</div>
				</div>
			</ion-card-content>
		</ion-card>

	</ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { useRouter } from 'vue-router';

const router = useRouter();
import { computed, ref } from 'vue';
import { ethers } from 'ethers';
import {
	IonPage, IonContent, IonCard, IonCardContent, IonButton, IonIcon, IonList,
	IonSpinner, IonRefresher, IonRefresherContent, onIonViewWillEnter, toastController,
	type RefresherCustomEvent,
} from '@ionic/vue';
import { arrowUpOutline, arrowDownOutline, copyOutline } from 'ionicons/icons';
import MainHeader from '@/components/MainHeader.vue';
import WalletConnectButton from '@/components/WalletConnectButton.vue';
import { useAuth } from '@/composables/useAuth';
import { useWallet } from '@/composables/useWallet';
import { useTokensBalance } from '@/composables/useTokensBalance';
import { useHouseholdWalletLink } from '@/composables/useHouseholdWalletLink';
import { useSettlementHistory, type SettlementDirection } from '@/composables/useSettlementHistory';

const RECENT_LIMIT = 4;
const CHAIN_NAMES: Record<string, string> = {
	'31337': 'Localhost',
	'97': 'BNB Testnet',
	'56': 'BNB Chain',
};

const { user } = useAuth();
const { address, isConnected } = useWallet();
const { pbalance, ebalance, refreshBalances } = useTokensBalance();
const { getWalletAddressbyHousehold } = useHouseholdWalletLink();
const { transactions, loading: historyLoading, error: historyError, fetchHistory } = useSettlementHistory();

const householdId = computed(() => user.value?.household_id || '');
const linkedAddress = ref<string | null>(null);
const networkName = ref('—');

// Linked = the household has a wallet on record, Connected = that same wallet is also open in this session
const walletStatus = computed(() => {
	if (!linkedAddress.value) return { label: 'Not linked', tone: 'warning' };
	const sessionMatches = isConnected.value && address.value?.toLowerCase() === linkedAddress.value.toLowerCase();
	return sessionMatches ? { label: 'Connected', tone: 'success' } : { label: 'Linked', tone: 'muted' };
});

type Filter = 'all' | SettlementDirection;
const filters: { key: Filter; label: string }[] = [
	{ key: 'all',    label: 'All' },
	{ key: 'earned', label: 'Earned' },
	{ key: 'spent',  label: 'Spent' },
];
const filter = ref<Filter>('all');
//const showAll = ref(false);

const filteredTransactions = computed(() =>
	filter.value === 'all' ? transactions.value : transactions.value.filter(tx => tx.direction === filter.value)
);
const visibleTransactions = computed(() =>
  filteredTransactions.value.slice(0, RECENT_LIMIT)
);

async function loadNetwork() {
	try {
		const { chainId } = await new ethers.JsonRpcProvider(import.meta.env.VITE_RPC_URL).getNetwork();
		networkName.value = CHAIN_NAMES[chainId.toString()] ?? `Chain ${chainId}`;
	} catch {
		networkName.value = 'Unavailable';
	}
}

async function loadAll() {
	if (!householdId.value) return;
	try {
		linkedAddress.value = await getWalletAddressbyHousehold(householdId.value);
	} catch {
		linkedAddress.value = null;
	}

	await Promise.all([
		refreshBalances(householdId.value),
		linkedAddress.value ? fetchHistory(linkedAddress.value) : Promise.resolve(),
		loadNetwork(),
	]);
}

async function onRefresh(event: RefresherCustomEvent) {
	await loadAll();
	event.target.complete();
}

onIonViewWillEnter(loadAll);

function formatAmount(value: string | null) {
	return value === null ? '—' : Number(value).toFixed(2);
}

function shortAddress(addr: string) {
	return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

function formatTime(date: Date) {
	const time = date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
	const startOfToday = new Date().setHours(0, 0, 0, 0);
	const dayMs = 24 * 60 * 60 * 1000;

	if (date.getTime() >= startOfToday) return `Today, ${time}`;
	if (date.getTime() >= startOfToday - dayMs) return `Yesterday, ${time}`;
	return `${date.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${time}`;
}

async function toast(message: string) {
	(await toastController.create({ message, duration: 1500, position: 'bottom', color: 'medium' })).present();
}

async function copyAddress() {
	if (!linkedAddress.value) return;
	try {
		await navigator.clipboard.writeText(linkedAddress.value);
		await toast('Address copied');
	} catch {
		await toast('Could not copy address');
	}
}
</script>

<style scoped>
.eyebrow { font-size: 11px; font-weight: 600; color: var(--ion-color-medium); letter-spacing: 0.5px; margin: 0; }
.text-primary { color: var(--ion-color-primary); }
.error-message { color: var(--ion-color-danger); }

/* Balance tiles */
.balance-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin: 10px 10px 4px; }
.tile         { background: var(--ion-item-background); border: 1px solid var(--ion-border-color); border-radius: var(--ion-radius); padding: 12px 14px; }
.tile .eyebrow { margin-bottom: 10px; }
.tile-value   { font-size: 26px; font-weight: 700; line-height: 1.1; margin: 0; color: var(--ion-text-color); }
.tile-value.text-primary { color: var(--ion-color-primary); }
.tile-unit    { font-size: 13px; color: var(--ion-color-medium); margin: 2px 0 0; }
.tile-sub     { font-size: 11px; color: var(--ion-color-medium); margin: 10px 0 0; padding-top: 8px; border-top: 1px solid var(--ion-border-color); }

.card-header  { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; }

/* Wallet status */
.status-badge { display: inline-flex; align-items: center; gap: 5px; font-size: 11px; font-weight: 600; padding: 3px 8px; border-radius: 6px; }
.status-dot   { width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
.status-badge.success { color: var(--ion-color-primary); background: rgba(var(--ion-color-primary-rgb), 0.12); }
.status-badge.muted   { color: var(--ion-color-medium);  background: rgba(var(--ion-color-medium-rgb), 0.12); }
.status-badge.warning { color: var(--ion-color-warning-shade); background: rgba(var(--ion-color-warning-rgb), 0.15); }

.detail-row   { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 10px 0; font-size: 14px; }
.detail-row + .detail-row { border-top: 1px solid var(--ion-border-color); }
.detail-label { color: var(--ion-color-medium); }
.detail-value { color: var(--ion-text-color); font-weight: 600; }
.address      { display: inline-flex; align-items: center; gap: 8px; border: none; background: transparent; padding: 0; cursor: pointer;
                font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 13px; font-weight: 600; color: var(--ion-text-color); }
.address ion-icon { color: var(--ion-color-medium); }

.connect-list { padding: 0; background: transparent; }
.connect-list ion-item { --background: transparent; --padding-start: 0; --inner-padding-end: 0; font-size: 14px; }

/* Transactions */
.link-btn     { border: none; background: transparent; padding: 0; font-size: 12px; font-weight: 600; color: var(--ion-color-primary); cursor: pointer; }

.filter-toggle { display: flex; padding: 3px; border-radius: 999px; background: rgba(var(--ion-color-medium-rgb), 0.15); margin-bottom: 8px; }
.filter-btn    { flex: 1; border: none; background: transparent; font-size: 13px; padding: 7px 10px; border-radius: 999px; color: var(--ion-color-medium); cursor: pointer; }
.filter-btn.active { background: var(--ion-color-primary); color: var(--ion-color-primary-contrast); font-weight: 600; }

.tx-empty     { display: flex; justify-content: center; padding: 20px 0; font-size: 13px; color: var(--ion-color-medium); margin: 0; }
.tx-list      { display: flex; flex-direction: column; }
.tx-item      { display: flex; align-items: center; gap: 12px; padding: 12px 0; }
.tx-item + .tx-item { border-top: 1px solid var(--ion-border-color); }
.tx-icon      { width: 32px; height: 32px; border-radius: 50%; flex-shrink: 0; display: flex; align-items: center; justify-content: center; font-size: 14px; }
.tx-icon.earned { color: var(--ion-color-primary); background: rgba(var(--ion-color-primary-rgb), 0.12); }
.tx-icon.spent  { color: var(--ion-color-warning-shade); background: rgba(var(--ion-color-warning-rgb), 0.15); }
.tx-icon.earned ion-icon { transform: rotate(45deg); }
.tx-icon.spent  ion-icon { transform: rotate(45deg); }
.tx-left      { flex: 1; min-width: 0; }
.tx-title     { font-size: 14px; font-weight: 700; color: var(--ion-text-color); margin: 0 0 2px; }
.tx-sub       { font-size: 12px; color: var(--ion-text-color); margin: 0 0 2px; }
.tx-time      { font-size: 11px; color: var(--ion-color-medium); margin: 0; }
.tx-right     { text-align: right; }
.tx-amount    { font-size: 14px; font-weight: 700; margin: 0 0 2px; }
.tx-amount.earned { color: var(--ion-color-primary); }
.tx-amount.spent  { color: var(--ion-color-warning-shade); }
.tx-kwh       { font-size: 11px; color: var(--ion-color-medium); margin: 0; }
.link-btn {
  background-color: #2e7d22;
  color: #f5f5dc;
  border: none;
  border-radius: 999px;
  padding: 9px 20px;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.2s ease, transform 0.1s ease;
}

.link-btn:hover {
  background-color: #276a1c;
}

.link-btn:active {
  transform: scale(0.97);
}

</style>
