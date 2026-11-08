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

      <!-- Totals (for the selected period, default: today) -->
      <div class="balance-grid">
        <div class="tile">
          <p class="eyebrow">TOTAL EARNED</p>
          <p class="tile-value text-primary">{{ totalEarned.toFixed(2) }}</p>
          <p class="tile-unit">AED</p>
          <p class="tile-sub">{{ energySold.toFixed(2) }} kWh sold · {{ periodLabel }}</p>
        </div>
        <div class="tile">
          <p class="eyebrow">TOTAL SPENT</p>
          <p class="tile-value">{{ totalSpent.toFixed(2) }}</p>
          <p class="tile-unit">AED</p>
          <p class="tile-sub">{{ energyBought.toFixed(2) }} kWh bought · {{ periodLabel }}</p>
        </div>

        <!-- Average price -->
        <div class="tile tile-wide">
          <div class="tile-head">
            <p class="eyebrow">AVERAGE PRICE YOU PAID</p>
            <button class="help-btn" type="button" aria-label="How is this price calculated?" @click="showPriceInfo = true">
              <ion-icon :icon="helpCircleOutline" />
            </button>
          </div>
		<p class="tile-value">{{ displayPrice !== null ? displayPrice.toFixed(3) : '—' }}</p>
		<p class="tile-unit">AED per kWh</p>
		<p class="tile-sub">
		{{ avgPrice !== null
			? `${totalSpent.toFixed(2)} AED ÷ ${energyBought.toFixed(2)} kWh`
			: priceIsFallback
			? `No purchases in this period · showing your all-time average`
			: 'You haven\'t bought any energy yet' }}
		</p>
        </div>
      </div>

      <!-- Monthly comparison -->
      <ion-card>
        <ion-card-content>
          <div class="card-header">
            <p class="eyebrow">MONTH BY MONTH · {{ year }}</p>
            <div class="mini-toggle">
              <button :class="{ active: monthMetric === 'spent' }" @click="monthMetric = 'spent'">Spent</button>
              <button :class="{ active: monthMetric === 'earned' }" @click="monthMetric = 'earned'">Earned</button>
            </div>
          </div>

          <div class="month-chart">
            <button
              v-for="m in monthly"
              :key="m.index"
              class="month-col"
              :class="{ active: selectedMonth === m.index, future: m.index > currentMonth }"
              @click="selectedMonth = m.index"
            >
              <div class="month-bar-wrap">
                <div class="month-bar" :class="monthMetric" :style="{ height: barHeight(m) + '%' }" />
              </div>
              <span class="month-label">{{ m.label }}</span>
            </button>
          </div>

          <div class="month-detail">
            <p class="month-name">{{ monthStats.name }}</p>
            <p class="month-amount">
              {{ monthStats.aed.toFixed(2) }} <span>AED {{ monthMetric === 'spent' ? 'spent' : 'earned' }}</span>
            </p>
            <p class="month-sub">
              {{ monthStats.kwh.toFixed(2) }} kWh {{ monthMetric === 'spent' ? 'bought' : 'sold' }}
              <template v-if="monthStats.price !== null"> · avg {{ monthStats.price.toFixed(3) }} AED/kWh</template>
            </p>
            <p v-if="monthCompare" class="month-compare">{{ monthCompare }}</p>
          </div>
        </ion-card-content>
      </ion-card>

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

      <!-- "?" explanation sheet -->
      <ion-modal
        :is-open="showPriceInfo"
        :initial-breakpoint="0.85"
        :breakpoints="[0, 0.85, 1]"
        @didDismiss="showPriceInfo = false"
      >
        <ion-content class="ion-padding">
          <h2 class="info-title">How is your price calculated?</h2>

          <div class="info-step">
            <p class="info-step-title">1. What you actually paid</p>
            <template v-if="avgPrice !== null">
              <p class="info-text">We divide what you paid by the energy you received:</p>
              <p class="info-formula">
                {{ totalSpent.toFixed(2) }} AED ÷ {{ energyBought.toFixed(2) }} kWh
                = <strong>{{ avgPrice.toFixed(3) }} AED per kWh</strong>
              </p>
            </template>
            <p v-else class="info-text">You haven't bought energy in this period yet, so there's no price to show.</p>
            <p class="info-note">If you bought several times, this is the average across all of those purchases.</p>
          </div>

          <div class="info-step">
            <p class="info-step-title">2. How the market sets the price</p>
            <p class="info-text">
              Every trade starts from a fair base price of <strong>{{ BASE_PRICE_PER_KWH }} AED/kWh</strong>.
              The price then moves with supply and demand in the neighbourhood:
            </p>
            <p class="info-formula">Price = {{ BASE_PRICE_PER_KWH }} × (energy needed ÷ energy available)</p>
            <ul class="info-list">
              <li><strong>More energy needed than available</strong> → price goes up</li>
              <li><strong>More energy available than needed</strong> → price goes down</li>
              <li>The price never goes below <strong>{{ MIN_PRICE_PER_KWH }}</strong> or above <strong>{{ MAX_PRICE_PER_KWH }}</strong> AED/kWh</li>
            </ul>
          </div>

          <div class="info-step">
            <p class="info-step-title">3. Examples</p>
            <div class="info-example"><span>Needed = Available</span><span>{{ BASE_PRICE_PER_KWH.toFixed(3) }} AED</span></div>
            <div class="info-example"><span>Needed is 2× available</span><span>{{ Math.min(MAX_PRICE_PER_KWH, BASE_PRICE_PER_KWH * 2).toFixed(3) }} AED (capped)</span></div>
            <div class="info-example"><span>Needed is half of available</span><span>{{ (BASE_PRICE_PER_KWH * 0.5).toFixed(3) }} AED</span></div>
          </div>

          <div v-if="avgPrice !== null" class="info-step highlight">
            <p class="info-step-title">What this means for you</p>
            <p class="info-text">{{ priceInsight }}</p>
          </div>

          <ion-button expand="block" fill="outline" @click="showPriceInfo = false">Got it</ion-button>
        </ion-content>
      </ion-modal>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue';
import {
  IonPage, IonHeader, IonToolbar, IonTitle, IonContent, IonButtons, IonBackButton,
  IonCard, IonCardContent, IonIcon, IonButton, IonSpinner,
  IonRefresher, IonRefresherContent, IonPopover, IonDatetime,
  IonSelect, IonSelectOption, IonModal,
  type RefresherCustomEvent,
} from '@ionic/vue';
import {
  arrowUpOutline, arrowDownOutline, calendarOutline, chevronExpandOutline, helpCircleOutline,
} from 'ionicons/icons';
import { useTransferHistory } from '@/composables/useTransferHistory';
import { PRICE_CONSTANTS } from '@/utils/pricing'; // adjust the path to where your pricing file lives

const { BASE_PRICE_PER_KWH, MIN_PRICE_PER_KWH, MAX_PRICE_PER_KWH } = PRICE_CONSTANTS;

const { transfers, loading, error, loadTransfers } = useTransferHistory();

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

// ---- Date filter (defaults to today) ----
const dayKey = (ms: number) => {
  const d = new Date(ms);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
};

const todayKey = dayKey(Date.now());
const selectedDate = ref<string | null>(todayKey); // default: today
const popover = ref<any>(null);

const dateLabel = computed(() => {
  if (!selectedDate.value) return 'All dates';
  if (selectedDate.value === todayKey) return 'Today';
  return new Date(`${selectedDate.value}T00:00:00`).toLocaleDateString('en-GB', {
    weekday: 'short', day: '2-digit', month: 'short', year: 'numeric',
  });
});
const periodLabel = computed(() => (selectedDate.value ? dateLabel.value : 'All time'));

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
// householdScoped → used by the monthly chart (ignores the date)
// scoped          → used by the totals (household + date)
// filtered        → used by the list (household + date + Earned/Spent)
const householdScoped = computed(() =>
  transfers.value.filter(t =>
    !selectedHousehold.value || t.counterparty.toLowerCase() === selectedHousehold.value
  )
);
const scoped = computed(() =>
  householdScoped.value.filter(t => !selectedDate.value || dayKey(t.timestamp) === selectedDate.value)
);
const filtered = computed(() =>
  scoped.value.filter(t => filter.value === 'All' || t.type === filter.value)
);

// ---- Totals (for the selected period) ----
const sum = (rows: typeof transfers.value, type: TransferType, key: 'payment' | 'amount') =>
  rows.filter(t => t.type === type).reduce((s, t) => s + t[key], 0);

const totalEarned  = computed(() => sum(scoped.value, 'Sent', 'payment'));     // AED received
const totalSpent   = computed(() => sum(scoped.value, 'Received', 'payment')); // AED paid
const energySold   = computed(() => sum(scoped.value, 'Sent', 'amount'));      // kWh sold
const energyBought = computed(() => sum(scoped.value, 'Received', 'amount'));  // kWh bought

// Average price the customer actually paid per kWh
const avgPrice = computed(() =>
  energyBought.value > 0 ? totalSpent.value / energyBought.value : null
);

const allTimeBought = computed(() => sum(householdScoped.value, 'Received', 'amount'));
const allTimeSpent  = computed(() => sum(householdScoped.value, 'Received', 'payment'));
const allTimeAvg    = computed(() => (allTimeBought.value > 0 ? allTimeSpent.value / allTimeBought.value : null));

const displayPrice  = computed(() => avgPrice.value ?? allTimeAvg.value);
const priceIsFallback = computed(() => avgPrice.value === null && allTimeAvg.value !== null);

const showPriceInfo = ref(false);

// Plain-language comparison with the base price
const priceInsight = computed(() => {
  if (avgPrice.value === null) return '';
  const ratio = avgPrice.value / BASE_PRICE_PER_KWH;
  if (Math.abs(ratio - 1) < 0.05) {
    return 'Your average price is right around the base price, so supply and demand were about balanced.';
  }
  if (ratio > 1) {
    return `Your average price is ${ratio.toFixed(1)}× the base price. Neighbours needed more energy than was available when you bought.`;
  }
  return `Your average price is ${Math.round((1 - ratio) * 100)}% below the base price. There was more energy available than neighbours needed when you bought.`;
});

// ---- Monthly comparison (current year) ----
const year = new Date().getFullYear();
const currentMonth = new Date().getMonth();
const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const FULL_MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];

const monthMetric = ref<'spent' | 'earned'>('spent');
const selectedMonth = ref(currentMonth);

const monthly = computed(() => {
  const rows = MONTHS.map((label, index) => ({
    label, index, spent: 0, earned: 0, kwhBought: 0, kwhSold: 0,
  }));
  for (const t of householdScoped.value) {
    const d = new Date(t.timestamp);
    if (d.getFullYear() !== year) continue;
    const m = rows[d.getMonth()];
    if (t.type === 'Received') { m.spent += t.payment; m.kwhBought += t.amount; }
    else                       { m.earned += t.payment; m.kwhSold += t.amount; }
  }
  return rows;
});

type MonthRow = (typeof monthly.value)[number];

const monthValue = (m: MonthRow) => (monthMetric.value === 'spent' ? m.spent : m.earned);

const maxMonth = computed(() => Math.max(0, ...monthly.value.map(monthValue)));
const barHeight = (m: MonthRow) => {
  const v = monthValue(m);
  return v && maxMonth.value ? Math.max(4, (v / maxMonth.value) * 100) : 0;
};

const monthStats = computed(() => {
  const m = monthly.value[selectedMonth.value];
  const aed = monthValue(m);
  const kwh = monthMetric.value === 'spent' ? m.kwhBought : m.kwhSold;
  return { name: FULL_MONTHS[m.index], aed, kwh, price: kwh > 0 ? aed / kwh : null };
});

const monthCompare = computed(() => {
  const i = selectedMonth.value;
  if (i === 0) return '';
  const cur = monthValue(monthly.value[i]);
  const prev = monthValue(monthly.value[i - 1]);
  const verb = monthMetric.value === 'spent' ? 'spent' : 'earned';
  if (!prev) return cur ? `Nothing ${verb} in ${monthly.value[i - 1].label} to compare with.` : '';
  const pct = ((cur - prev) / prev) * 100;
  return `${Math.abs(pct).toFixed(0)}% ${pct >= 0 ? 'more' : 'less'} than ${monthly.value[i - 1].label} (${prev.toFixed(2)} AED).`;
});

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

/* Wide price tile + help button */
.tile-wide { grid-column: 1 / -1; }
.tile-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; }
.tile-head .eyebrow { margin: 0; }
.help-btn  { border: none; background: transparent; padding: 0; font-size: 20px; line-height: 1;
             color: var(--ion-color-medium); cursor: pointer; display: flex; }

.card-header  { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; }

/* Wallet badge */
.status-badge { display: inline-flex; align-items: center; gap: 5px; font-size: 11px; font-weight: 600; padding: 3px 8px; border-radius: 6px; }
.status-dot   { width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
.status-badge.success { color: var(--ion-color-primary); background: rgba(var(--ion-color-primary-rgb), 0.12); }

/* Filter */
.filter-toggle { display: flex; padding: 3px; border-radius: 999px; background: rgba(var(--ion-color-medium-rgb), 0.15); margin-bottom: 8px; }
.filter-btn    { flex: 1; border: none; background: transparent; font-size: 13px; padding: 7px 10px; border-radius: 999px; color: var(--ion-color-medium); cursor: pointer; }
.filter-btn.active { background: var(--ion-color-primary); color: var(--ion-color-primary-contrast); font-weight: 600; }

/* Monthly chart */
.mini-toggle { display: flex; padding: 2px; border-radius: 999px; background: rgba(var(--ion-color-medium-rgb), 0.15); }
.mini-toggle button { border: none; background: transparent; font-size: 12px; padding: 4px 12px; border-radius: 999px;
                      color: var(--ion-color-medium); cursor: pointer; }
.mini-toggle button.active { background: var(--ion-color-primary); color: var(--ion-color-primary-contrast); font-weight: 600; }

.month-chart { display: grid; grid-template-columns: repeat(12, 1fr); gap: 4px; height: 130px; margin-bottom: 12px; }
.month-col   { display: flex; flex-direction: column; align-items: center; gap: 6px; border: none; background: transparent; padding: 0; cursor: pointer; min-width: 0; }
.month-col.future { opacity: 0.4; }
.month-bar-wrap { flex: 1; width: 100%; display: flex; align-items: flex-end; justify-content: center; }
.month-bar   { width: 70%; min-height: 0; border-radius: 4px 4px 0 0; background: rgba(var(--ion-color-medium-rgb), 0.35); transition: height 0.25s; }
.month-col.active .month-bar.spent  { background: var(--ion-color-warning-shade); }
.month-col.active .month-bar.earned { background: var(--ion-color-primary); }
.month-label { font-size: 10px; color: var(--ion-color-medium); }
.month-col.active .month-label { color: var(--ion-text-color); font-weight: 700; }

.month-detail  { border-top: 1px solid var(--ion-border-color); padding-top: 12px; }
.month-name    { font-size: 12px; font-weight: 600; color: var(--ion-color-medium); margin: 0 0 4px; }
.month-amount  { font-size: 22px; font-weight: 700; margin: 0 0 2px; color: var(--ion-text-color); }
.month-amount span { font-size: 13px; font-weight: 400; color: var(--ion-color-medium); }
.month-sub     { font-size: 12px; color: var(--ion-color-medium); margin: 0 0 6px; }
.month-compare { font-size: 12px; font-weight: 600; color: var(--ion-text-color); margin: 0; }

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

/* Price explanation sheet */
.info-title { font-size: 20px; font-weight: 700; margin: 8px 0 16px; }
.info-step  { margin-bottom: 18px; }
.info-step.highlight { padding: 12px; border-radius: var(--ion-radius, 12px); background: rgba(var(--ion-color-primary-rgb), 0.1); }
.info-step-title { font-size: 14px; font-weight: 700; margin: 0 0 6px; }
.info-text    { font-size: 14px; line-height: 1.5; margin: 0 0 6px; }
.info-note    { font-size: 12px; color: var(--ion-color-medium); margin: 6px 0 0; }
.info-formula { font-size: 14px; padding: 10px 12px; border-radius: 8px; margin: 6px 0;
                background: var(--ion-item-background); border: 1px solid var(--ion-border-color); }
.info-list    { font-size: 14px; line-height: 1.6; padding-left: 18px; margin: 6px 0 0; }
.info-example { display: flex; justify-content: space-between; gap: 12px; font-size: 13px; padding: 8px 0;
                border-bottom: 1px solid var(--ion-border-color); }
</style>