<template>
  <ion-card>
    <ion-card-content>
      <p class="eyebrow">LIVE ENERGY</p>

      <div class="live-row" v-if="latestData">
        <div class="gauge-wrap">
          <svg viewBox="0 0 80 80" class="gauge-svg">
            <circle cx="40" cy="40" r="32" class="gauge-bg" />
            <circle
              cx="40" cy="40" r="32" class="gauge-fill"
              :class="{ deficit: isDeficit }"
              :stroke-dasharray="`${(balancePct / 100) * CIRCUMFERENCE} ${CIRCUMFERENCE}`"
            />
          </svg>
          <div class="gauge-label">
            <span class="gauge-pct" :class="{ deficit: isDeficit }">{{ balancePct }}%</span>
            <span class="gauge-sub">{{ isDeficit ? 'deficit' : 'surplus' }}</span>
          </div>
        </div>

        <div class="live-info">
          <div class="badges">
            <ion-badge :color="isDeficit ? 'warning' : 'primary'">
              {{ isDeficit ? '' : '+' }}{{ net.toFixed(2) }} kW {{ isDeficit ? 'deficit' : 'surplus' }}
            </ion-badge>
            <ion-badge color="medium">{{ isDeficit ? 'Importing' : 'Transferred' }}</ion-badge>
          </div>

          <p class="metric-label">Solar Generation</p>
          <p class="metric-value text-primary">
            {{ generation.toFixed(2) }} <span class="metric-unit">kW</span>
          </p>

          <p class="metric-label">Home Consumption</p>
          <p class="metric-value">
            {{ consumption.toFixed(2) }} <span class="metric-unit">kW</span>
          </p>
        </div>
      </div>
      <p v-else style="color: var(--ion-color-medium)">No data available</p>
    </ion-card-content>
  </ion-card>
</template>

<script setup lang="ts">
import { IonCard, IonCardContent, IonBadge } from '@ionic/vue';

import { useHouseholdWebSocket } from '@/composables/useHouseholdWebSocket';
import { useAuth } from '@/composables/useAuth';
import { computed, ref } from 'vue';

const CIRCUMFERENCE = 2 * Math.PI * 32;

const { user } = useAuth();
const householdId = ref(user?.value?.household_id || '');

const { latestData } = useHouseholdWebSocket(householdId.value, import.meta.env.VITE_ENERGYHUB_WS_URL!);

const generation = computed(() => Number(latestData.value?.generation ?? 0));
const consumption = computed(() => Number(latestData.value?.consumption ?? 0));
const net = computed(() => generation.value - consumption.value);
const isDeficit = computed(() => net.value < 0);

// Surplus as a share of generation, or deficit as a share of consumption
const balancePct = computed(() => {
	const base = isDeficit.value ? consumption.value : generation.value;
	if (base <= 0) return 0;
	return Math.min(100, Math.round((Math.abs(net.value) / base) * 100));
});
</script>

<style scoped>
.eyebrow { font-size: 11px; font-weight: 600; color: var(--ion-color-medium); letter-spacing: 0.5px; margin: 0 0 14px; }

/* Gauge */
.live-row    { display: flex; align-items: center; gap: 20px; }
.gauge-wrap  { position: relative; width: 100px; height: 100px; flex-shrink: 0; }
.gauge-svg   { width: 100px; height: 100px; transform: rotate(-90deg); }
.gauge-bg    { fill: none; stroke: var(--ion-color-primary-tint); stroke-width: 6; opacity: 0.2; }
.gauge-fill  { fill: none; stroke: var(--ion-color-primary); stroke-width: 6; stroke-linecap: round; transition: stroke-dasharray 0.6s ease; }
.gauge-fill.deficit { stroke: var(--ion-color-warning); }
.gauge-label { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; }
.gauge-pct   { font-size: 24px; font-weight: 700; color: var(--ion-color-primary); line-height: 1; }
.gauge-pct.deficit { color: var(--ion-color-warning); }
.gauge-sub   { font-size: 12px; color: var(--ion-color-medium); }

/* Flow info */
.live-info     { flex: 1; min-width: 0; }
.badges        { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 10px; }
.metric-label  { font-size: 13px; color: var(--ion-color-medium); margin: 0 0 4px; }
.metric-value  { font-size: 24px; font-weight: 700; line-height: 1.1; margin: 0 0 8px; color: var(--ion-text-color); }
.metric-value:last-child { margin-bottom: 0; }
.metric-unit   { font-size: 14px; font-weight: 400; color: var(--ion-color-medium); }
.text-primary  { color: var(--ion-color-primary); }
</style>
