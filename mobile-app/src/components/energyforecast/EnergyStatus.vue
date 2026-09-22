<template>
  <ion-card>
    <ion-card-content>
      <div class="forecast-meta">
        <div>
          <p class="forecast-sub" v-if="hours.length">AI prediction · next {{ hours.length }} hours</p>
          <p class="forecast-sub" v-else>AI prediction</p>
        </div>

        <ion-badge color="medium" class="accuracy-badge">
          {{ confidence != null ? confidence + '% confident' : '—' }}
        </ion-badge>
      </div>

      <div v-if="loading" class="status-card">
        <ion-spinner name="crescent" />
        <p>Loading forecast…</p>
      </div>

      <div v-else-if="error" class="status-card">
        <p class="text-danger">{{ error }}</p>
      </div>

      <div v-else-if="!hours.length" class="status-card">
        <p>No forecast data is available right now.</p>
      </div>

      <template v-else>
        <div class="summary-row">
          <div>
            <p class="summary-label">EXPECTED {{ totalSurplus >= 0 ? 'SURPLUS' : 'DEFICIT' }}</p>
            <p class="summary-val" :class="totalSurplus >= 0 ? 'text-primary' : 'text-danger'">
              {{ Math.abs(totalSurplus).toFixed(2) }} kWh
            </p>
          </div>

         <div class="text-right">
            <p class="stat-label">Consumption</p>
            <p class="stat-val">{{ totalConsumption.toFixed(2) }} kWh</p>
          </div>
        </div>
      </template>
    </ion-card-content>
  </ion-card>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { IonCard, IonCardContent, IonBadge, IonSpinner } from '@ionic/vue';
import { useEnergyForecast } from '@/composables/useEnergyForecast';

const { hours, confidence, loading, error } = useEnergyForecast();

const totalForecast = computed(() =>
  hours.value.reduce((sum, h) => sum + h.predicted_generation, 0).toFixed(2)
);

const totalConsumption = computed(() =>
  hours.value.reduce((sum, h) => sum + h.predicted_consumption, 0)
);

const totalSurplus = computed(() =>
  hours.value.reduce((sum, h) => sum + h.energy_balance, 0)
);
</script>

<style scoped>
.forecast-meta { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.forecast-sub { font-size: 12px; color: var(--ion-color-medium); margin: 0; }
.accuracy-badge { font-size: 10px; text-transform: uppercase; letter-spacing: 1px; }
.status-card { text-align: center; padding: 24px 18px; display: flex; flex-direction: column; align-items: center; gap: 10px; }
.status-card p { margin: 0; color: var(--ion-color-medium); }
.summary-row { display: flex; justify-content: space-between; align-items: flex-start; margin-top: 18px; margin-bottom: 16px; }
.summary-label { font-size: 10px; font-weight: 700; color: var(--ion-color-medium); letter-spacing: 1px; margin: 0 0 4px; }
.summary-val { font-size: 28px; font-weight: 700; margin: 0; }
.text-primary { color: var(--ion-color-primary); }
.text-danger { color: var(--ion-color-danger); }
.text-right { text-align: right; }
.stats-row { padding: 12px 0 4px; border-top: 1px solid var(--ion-border-color); }
.stat-label { font-size: 12px; font-weight: 600; color: var(--ion-color-medium); letter-spacing: 1px; margin: 0 0 4px; }
.stat-val { font-size: 28px; font-weight: 700; margin: 0; }
</style>