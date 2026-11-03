<template>
  <ion-card>
    <ion-card-content>
      <p class="eyebrow">LIVE PRODUCTION</p>

      <div class="live-row" v-if="latestData">
        <div class="gauge-wrap">
          <svg viewBox="0 0 80 80" class="gauge-svg">
            <circle cx="40" cy="40" r="32" class="gauge-bg" />
            <circle
              cx="40" cy="40" r="32" class="gauge-fill"
              :stroke-dasharray="`${(Number(latestData.generation) / 10) * 201} 201`"
            />
          </svg>
          <div class="gauge-label">
            <span class="gauge-pct">{{ Math.round((Number(latestData.generation) / 10) * 100) }}%</span>
            <span class="gauge-sub">solar</span>
          </div>
        </div>
        <div class="live-info">
          <div class="live-kwh">
            <span class="kwh-value">{{ latestData.generation }}</span>
            <span class="kwh-unit">kWh</span>
          </div>
          <p class="consumption-line">
            Consumption: <strong>{{ latestData.consumption }} kWh</strong>
          </p>
          <div class="badges">
            <ion-badge color="primary">
              +{{ (Number(latestData.generation) - Number(latestData.consumption)).toFixed(1) }} kWh surplus
            </ion-badge>
            <ion-badge color="medium" class="badge-outline">Transferring</ion-badge>
          </div>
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
import { ref } from 'vue';

const { user } = useAuth();
const householdId = ref(user?.value?.household_id || '');

const { latestData } = useHouseholdWebSocket(householdId.value, import.meta.env.VITE_ENERGYHUB_URL!);

</script>

<style scoped>
.eyebrow { font-size: 10px; color: var(--ion-color-medium); letter-spacing: 1px; margin: 0 0 10px; }

/* Gauge */
.live-row    { display: flex; align-items: center; gap: 16px; }
.gauge-wrap  { position: relative; width: 80px; height: 80px; flex-shrink: 0; }
.gauge-svg   { width: 80px; height: 80px; transform: rotate(-90deg); }
.gauge-bg    { fill: none; stroke: var(--ion-color-primary-tint); stroke-width: 6; opacity: 0.2; }
.gauge-fill  { fill: none; stroke: var(--ion-color-primary); stroke-width: 6; stroke-linecap: round; transition: stroke-dasharray 0.6s ease; }
.gauge-label { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; }
.gauge-pct   { font-size: 14px; font-weight: 700; color: var(--ion-color-primary); line-height: 1; }
.gauge-sub   { font-size: 9px; color: var(--ion-color-medium); }

/* Production info */
.live-info       { flex: 1; }
.live-kwh        { display: flex; align-items: baseline; gap: 4px; margin-bottom: 4px; }
.kwh-value       { font-size: 36px; font-weight: 700; color: var(--ion-color-primary); line-height: 1; }
.kwh-unit        { font-size: 14px; }
.consumption-line         { font-size: 13px; color: var(--ion-color-medium); margin: 0 0 8px; }
.consumption-line strong  { color: var(--ion-text-color); font-weight: 500; }
.badges          { display: flex; gap: 8px; flex-wrap: wrap; }
</style>