<template>
  <ion-card>
    <ion-card-content>
      <div class="summary-header">
        <p class="eyebrow">ENERGY SUMMARY</p>
        <div class="period-toggle">
          <button
            v-for="p in periods"
            :key="p.key"
            class="period-btn"
            :class="{ active: period === p.key }"
            @click="period = p.key"
          >
            {{ p.label }}
          </button>
        </div>
      </div>

      <div class="tile-grid">
        <div class="tile" v-for="tile in tiles" :key="tile.label">
          <p class="tile-label">{{ tile.label }}</p>
          <p class="tile-value">{{ tile.value }} <span class="tile-unit">kWh</span></p>
          <p v-if="tile.sub" class="tile-sub" :class="{ positive: tile.positive }">{{ tile.sub }}</p>
        </div>
      </div>

      <div class="tile matched">
        <div>
          <p class="tile-label">Matched</p>
          <p class="tile-sub">Traded directly with neighbors</p>
        </div>
        <p class="tile-value text-primary">{{ fmt(matched) }} <span class="tile-unit">kWh</span></p>
      </div>
    </ion-card-content>
  </ion-card>
</template>

<script setup lang="ts">
import { IonCard, IonCardContent } from '@ionic/vue';
import { computed, onUnmounted, ref, watch } from 'vue';
import { useAuth } from '@/composables/useAuth';
import { useHouseholdWebSocket } from '@/composables/useHouseholdWebSocket';
import { useHouseholdWalletLink } from '@/composables/useHouseholdWalletLink';
import { useSettlementHistory } from '@/composables/useSettlementHistory';
import { useEnergySummary, type SummaryPeriod } from '@/composables/useEnergySummary';

type Period = SummaryPeriod;

const periods: { key: Period; label: string }[] = [
	{ key: 'today', label: 'Today' },
	{ key: 'month', label: 'This Month' },
];

const period = ref<Period>('today');

// Consumption and generation arrive as separate socket events, so wait for the burst to settle before refetching
const REFRESH_DEBOUNCE_MS = 2000;

const { user } = useAuth();
const householdId = computed(() => user.value?.household_id || '');

const { current: totals, previous, window, fetchSummary } = useEnergySummary();
const { transactions, fetchHistory } = useSettlementHistory();
const { getWalletAddressbyHousehold } = useHouseholdWalletLink();
const { latestData } = useHouseholdWebSocket(householdId, import.meta.env.VITE_RELAYER_URL!);

const linkedAddress = ref<string | null>(null);

async function loadMatched() {
	if (!householdId.value) return;
	try {
		linkedAddress.value ??= await getWalletAddressbyHousehold(householdId.value);
		await fetchHistory(linkedAddress.value);
	} catch {
		linkedAddress.value = null;
	}
}

function refresh() {
	fetchSummary(householdId.value, period.value);
	loadMatched();
}

watch([householdId, period], refresh, { immediate: true });

let refreshTimer: ReturnType<typeof setTimeout> | undefined;
watch(latestData, () => {
	clearTimeout(refreshTimer);
	refreshTimer = setTimeout(refresh, REFRESH_DEBOUNCE_MS);
});
onUnmounted(() => clearTimeout(refreshTimer));

// Matched = energy settled peer-to-peer (bought or sold) inside the current window
const matched = computed(() => {
	const w = window.value;
	if (!w) return 0;
	return transactions.value
		.filter(tx => tx.timestamp >= w.start && tx.timestamp <= w.stop)
		.reduce((sum, tx) => sum + tx.energyKwh, 0);
});

const exportTrend = computed(() => {
	const prev = previous.value.exported;
	if (prev <= 0) return undefined;
	const pct = Math.round(((totals.value.exported - prev) / prev) * 100);
	const label = period.value === 'today' ? 'yesterday' : 'last month';
	return `${pct >= 0 ? '↑' : '↓'} ${Math.abs(pct)}% vs ${label}`;
});

const fmt = (kwh: number) => kwh.toFixed(1);

const tiles = computed(() => [
	{ label: 'Generated', value: fmt(totals.value.generated) },
	{ label: 'Consumed',  value: fmt(totals.value.consumed) },
	{ label: 'Exported',  value: fmt(totals.value.exported), sub: exportTrend.value, positive: totals.value.exported >= previous.value.exported },
	{ label: 'Imported',  value: fmt(totals.value.imported), sub: 'From the grid' },
]);
</script>

<style scoped>
.eyebrow { font-size: 11px; font-weight: 600; color: var(--ion-color-medium); letter-spacing: 0.5px; margin: 0; }

.summary-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; }

/* Period toggle */
.period-toggle { display: flex; padding: 3px; border-radius: 8px; background: rgba(var(--ion-color-medium-rgb), 0.15); }
.period-btn    { border: none; background: transparent; font-size: 13px; padding: 6px 10px; border-radius: 6px; color: var(--ion-color-medium); cursor: pointer; }
.period-btn.active { background: var(--ion-item-background); color: var(--ion-text-color); font-weight: 600; box-shadow: 0 1px 2px rgb(0 0 0 / 0.08); }

/* Tiles */
.tile-grid  { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 12px; }
.tile       { background: var(--ion-item-background); border: 1px solid var(--ion-border-color); border-radius: var(--ion-radius); padding: 12px 14px; }
.tile-label { font-size: 14px; color: var(--ion-color-medium); margin: 0 0 6px; }
.tile-value { font-size: 26px; font-weight: 700; line-height: 1.1; margin: 0; color: var(--ion-text-color); }
.tile-unit  { font-size: 13px; font-weight: 400; color: var(--ion-color-medium); }
.tile-sub   { font-size: 12px; color: var(--ion-color-medium); margin: 8px 0 0; }
.tile-sub.positive { color: var(--ion-color-primary); }

.matched           { display: flex; justify-content: space-between; align-items: center; }
.matched .tile-sub { margin-top: 2px; }
.text-primary      { color: var(--ion-color-primary); }
</style>
