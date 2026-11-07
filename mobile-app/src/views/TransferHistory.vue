<template>
  <ion-page>
    <ion-header>
      <ion-toolbar>
        <ion-buttons slot="start">
          <ion-back-button default-href="/settlement" text="" />
        </ion-buttons>
        <ion-title>Transfer History</ion-title>
      </ion-toolbar>
    </ion-header>

    <ion-content class="ion-padding">
      <ion-refresher slot="fixed" @ionRefresh="onRefresh">
        <ion-refresher-content />
      </ion-refresher>

      <!-- Totals -->
      <div class="balance-grid">
        <div class="tile">
          <p class="eyebrow">TOTAL EARNED</p>
          <p class="tile-value text-primary">{{ totalSent.toFixed(2) }}</p>
          <p class="tile-unit">kWh</p>
          <p class="tile-sub">Energy shared · All time</p>
        </div>
        <div class="tile">
          <p class="eyebrow">TOTAL SPENT</p>
          <p class="tile-value">{{ totalReceived.toFixed(2) }}</p>
          <p class="tile-unit">kWh</p>
          <p class="tile-sub">Energy received · All time</p>
        </div>
      </div>

      <!-- Transfers -->
      <ion-card>
        <ion-card-content>
          <div class="card-header">
            <p class="eyebrow">ALL TRANSFERS</p>
            <span v-if="walletAddress" class="status-badge success">
              <span class="status-dot" />
              {{ shortAddress(walletAddress) }}
            </span>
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

          <!-- Household filter -->
          <p class="eyebrow date-eyebrow">HOUSEHOLD</p>
          <ion-select
            v-model="selectedHousehold"
            class="household-select"
            interface="popover"
            aria-label="Filter by household"
          >
            <ion-select-option value="">All households</ion-select-option>
            <ion-select-option v-for="o in householdOptions" :key="o.value" :value="o.value">
              {{ o.label }}
            </ion-select-option>
          </ion-select>

          <!-- Date filter -->
          <p class="eyebrow date-eyebrow">PICK A DATE</p>
          <div class="date-row">
            <button id="date-trigger" class="date-select" type="button">
              <ion-icon :icon="calendarOutline" />
              <span class="date-text">{{ dateLabel }}</span>
              <ion-icon :icon="chevronExpandOutline" />
            </button>
            <button v-if="selectedDate" class="clear-btn" type="button" @click="selectedDate = null">
              CLEAR
            </button>
          </div>

          <ion-popover ref="popover" trigger="date-trigger" side="bottom" alignment="start" :keep-contents-mounted="true">
            <ion-datetime
              presentation="date"
              :value="selectedDate"
              :max="todayKey"
              :highlighted-dates="highlightedDates"
              @ionChange="onDateChange"
            />
          </ion-popover>

          <div v-if="!walletAddress" class="tx-empty column">
            <p class="empty-text">{{ walletError || 'Connect your MetaMask wallet to see your transfers.' }}</p>
            <ion-button size="small" fill="outline" @click="connectWallet">Connect MetaMask</ion-button>
          </div>
          <div v-else-if="loading && !transfers.length" class="tx-empty">
            <ion-spinner name="dots" />
          </div>
          <div v-else-if="error" class="tx-empty column">
            <p class="error-message empty-text">{{ error }}</p>
            <ion-button size="small" fill="outline" @click="reload">Retry</ion-button>
          </div>
          <p v-else-if="!filtered.length" class="tx-empty">
            {{ transfers.length ? 'No transfers match these filters.' : 'No transfers yet.' }}
          </p>

          <div v-else class="tx-list">
            <div class="tx-item" v-for="t in filtered" :key="t.id">
              <div class="tx-icon" :class="direction(t.type)">
                <ion-icon :icon="direction(t.type) === 'earned' ? arrowUpOutline : arrowDownOutline" />
              </div>
              <div class="tx-left">
                <p class="tx-title">{{ direction(t.type) === 'earned' ? 'Energy shared' : 'Energy received' }}</p>
                <p class="tx-sub">
                  {{ direction(t.type) === 'earned' ? 'To' : 'From' }}
                  <strong v-if="t.householdId">{{ t.householdId }}</strong>
                  <strong v-else>{{ shortAddress(t.counterparty) }}</strong>
                </p>
                <p class="tx-date">{{ t.label }}</p>
              </div>
              <div class="tx-right">
                <p class="tx-amount" :class="direction(t.type)">
                  {{ direction(t.type) === 'earned' ? '+' : '−' }}{{ t.payment.toFixed(2) }} AED
                </p>
                <p class="tx-kwh">{{ t.amount.toFixed(2) }} kWh</p>
              </div>
            </div>
          </div>
        </ion-card-content>
      </ion-card>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue';
import {
  IonPage, IonHeader, IonToolbar, IonTitle, IonContent, IonButtons, IonBackButton,
  IonCard, IonCardContent, IonIcon, IonButton, IonSpinner,
  IonRefresher, IonRefresherContent, toastController, IonPopover, IonDatetime,
  IonSelect, IonSelectOption,
  type RefresherCustomEvent,
} from '@ionic/vue';
import { arrowUpOutline, arrowDownOutline, calendarOutline, chevronExpandOutline } from 'ionicons/icons';
import { useTransferHistory } from '@/composables/useTransferHistory';

const { transfers, loading, error, totalSent, totalReceived, loadTransfers } = useTransferHistory();

// Wallet address comes from MetaMask and follows account switches automatically
const walletAddress = ref('');
const walletError = ref('');

const reload = () => loadTransfers(walletAddress.value);

const shortAddress = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

// Same semantics as the wallet page:
// Sent (energy shared) = earned, Received (energy received) = spent
type TransferType = 'Sent' | 'Received';
type Direction = 'earned' | 'spent';
const direction = (type: TransferType): Direction => (type === 'Sent' ? 'earned' : 'spent');

// Filter: All / Earned / Spent (underlying keys stay Sent / Received)
type Filter = 'All' | TransferType;
const filters: { key: Filter; label: string }[] = [
  { key: 'All',      label: 'All' },
  { key: 'Sent',     label: 'Earned' },
  { key: 'Received', label: 'Spent' },
];
const filter = ref<Filter>('All');

// ---- Date filter ----
const dayKey = (ms: number) => {
  const d = new Date(ms);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
};

const selectedDate = ref<string | null>(null);
const popover = ref<any>(null);
const todayKey = dayKey(Date.now());

const dateLabel = computed(() =>
  selectedDate.value
    ? new Date(`${selectedDate.value}T00:00:00`).toLocaleDateString('en-GB', {
        weekday: 'short', day: '2-digit', month: 'short', year: 'numeric',
      })
    : 'All dates'
);

function onDateChange(e: CustomEvent) {
  const v = e.detail.value;
  selectedDate.value = typeof v === 'string' ? v.slice(0, 10) : null;
  popover.value?.$el.dismiss(); // close after picking
}

// Highlight the days that actually have transfers
const daysWithTransfers = computed(() => new Set(transfers.value.map(t => dayKey(t.timestamp))));
const highlightedDates = (iso: string) =>
  daysWithTransfers.value.has(iso.slice(0, 10))
    ? { textColor: 'var(--ion-color-primary)', backgroundColor: 'rgba(var(--ion-color-primary-rgb), 0.12)' }
    : undefined;

// ---- Household filter ----
const selectedHousehold = ref(''); // '' = all, otherwise the counterparty wallet address (lowercase)

// One option per counterparty that appears in the transfers
const householdOptions = computed(() => {
  const seen = new Map<string, string>();
  for (const t of transfers.value) {
    const key = t.counterparty.toLowerCase();
    if (!seen.has(key)) {
      seen.set(key, t.householdId ? String(t.householdId) : shortAddress(t.counterparty));
    }
  }
  return [...seen]
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
});

// If the selected household disappears (account switch, reload), go back to "all"
watch(householdOptions, opts => {
  if (selectedHousehold.value && !opts.some(o => o.value === selectedHousehold.value)) {
    selectedHousehold.value = '';
  }
});

// ---- Combined filter ----
const filtered = computed(() =>
  transfers.value.filter(t =>
    (filter.value === 'All' || t.type === filter.value) &&
    (!selectedHousehold.value || t.counterparty.toLowerCase() === selectedHousehold.value) &&
    (!selectedDate.value || dayKey(t.timestamp) === selectedDate.value)
  )
);

// ---- Wallet ----
async function connectWallet() {
  const eth = (window as any).ethereum;
  if (!eth) {
    walletError.value = 'MetaMask not found. Install it or open this page in the MetaMask browser.';
    return;
  }
  try {
    const accounts: string[] = await eth.request({ method: 'eth_requestAccounts' });
    walletAddress.value = accounts[0] ?? '';
    if (walletAddress.value) reload();
  } catch (e: any) {
    walletError.value = e?.message ?? 'Wallet connection was rejected';
  }
}

// Fires when the user switches or disconnects the account in MetaMask
function onAccountsChanged(accounts: string[]) {
  walletAddress.value = accounts[0] ?? '';
  if (walletAddress.value) reload();
  else transfers.value = [];
}

async function onRefresh(event: RefresherCustomEvent) {
  if (walletAddress.value) await reload();
  event.target.complete();
}

onMounted(() => {
  const eth = (window as any).ethereum;
  eth?.on?.('accountsChanged', onAccountsChanged);
  connectWallet();
});
onBeforeUnmount(() => {
  (window as any).ethereum?.removeListener?.('accountsChanged', onAccountsChanged);
});
</script>

<style scoped>
.household-select {
  min-height: 44px;
  padding: 0 12px;
  margin-bottom: 8px;
  border: 1px solid var(--ion-border-color);
  border-radius: var(--ion-radius, 12px);
  background: var(--ion-item-background);
  color: var(--ion-text-color);
  font-size: 14px;
}

.date-eyebrow { margin: 12px 0 6px; }
.date-row     { display: flex; align-items: center; gap: 12px; margin-bottom: 8px; }
.date-select  { flex: 1; min-width: 0; display: flex; align-items: center; gap: 10px; height: 44px; padding: 0 12px;
                border: 1px solid var(--ion-border-color); border-radius: var(--ion-radius, 12px);
                background: var(--ion-item-background); color: var(--ion-text-color); font-size: 14px; cursor: pointer; }
.date-select ion-icon { color: var(--ion-color-medium); flex-shrink: 0; }
.date-text    { flex: 1; text-align: left; }
.clear-btn    { border: none; background: transparent; padding: 0 4px; font-size: 13px; font-weight: 700;
                letter-spacing: 0.5px; color: var(--ion-color-primary); cursor: pointer; }

.eyebrow { font-size: 11px; font-weight: 600; color: var(--ion-color-medium); letter-spacing: 0.5px; margin: 0; }
.text-primary { color: var(--ion-color-primary); }
.error-message { color: var(--ion-color-danger); }

/* Total tiles */
.balance-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin: 10px 10px 4px; }
.tile         { background: var(--ion-item-background); border: 1px solid var(--ion-border-color); border-radius: var(--ion-radius); padding: 12px 14px; }
.tile .eyebrow { margin-bottom: 10px; }
.tile-value   { font-size: 26px; font-weight: 700; line-height: 1.1; margin: 0; color: var(--ion-text-color); }
.tile-value.text-primary { color: var(--ion-color-primary); }
.tile-unit    { font-size: 13px; color: var(--ion-color-medium); margin: 2px 0 0; }
.tile-sub     { font-size: 11px; color: var(--ion-color-medium); margin: 10px 0 0; padding-top: 8px; border-top: 1px solid var(--ion-border-color); }

.card-header  { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; }

/* Wallet badge */
.status-badge { display: inline-flex; align-items: center; gap: 5px; font-size: 11px; font-weight: 600; padding: 3px 8px; border-radius: 6px; }
.status-dot   { width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
.status-badge.success { color: var(--ion-color-primary); background: rgba(var(--ion-color-primary-rgb), 0.12); }

/* Filter */
.filter-toggle { display: flex; padding: 3px; border-radius: 999px; background: rgba(var(--ion-color-medium-rgb), 0.15); margin-bottom: 8px; }
.filter-btn    { flex: 1; border: none; background: transparent; font-size: 13px; padding: 7px 10px; border-radius: 999px; color: var(--ion-color-medium); cursor: pointer; }
.filter-btn.active { background: var(--ion-color-primary); color: var(--ion-color-primary-contrast); font-weight: 600; }

/* Transfers */
.tx-empty     { display: flex; justify-content: center; padding: 20px 0; font-size: 13px; color: var(--ion-color-medium); margin: 0; }
.tx-empty.column { flex-direction: column; align-items: center; gap: 10px; text-align: center; }
.empty-text   { margin: 0; }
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
.tx-date      { font-size: 11px; color: var(--ion-color-medium); margin: 0 0 2px; }
.tx-right     { text-align: right; }
.tx-amount    { font-size: 14px; font-weight: 700; margin: 0 0 2px; }
.tx-amount.earned { color: var(--ion-color-primary); }
.tx-amount.spent  { color: var(--ion-color-warning-shade); }
.tx-kwh       { font-size: 11px; color: var(--ion-color-medium); margin: 0; }
</style>