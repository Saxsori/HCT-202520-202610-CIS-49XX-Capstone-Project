
<template>
  <ion-card class="forecast-card">
    <ion-card-content>
      <div class="forecast-meta">
        <div>
          <h2>Your energy forecast</h2>
          <p class="subtitle">Expected energy use and generation · {{ periodLabel }}</p>
        </div>

        <ion-badge :color="initial || validAccuracy === null ? 'warning' : 'success'">
          {{ initial || validAccuracy === null
            ? 'Initial Forecast'
            : `${validAccuracy.toFixed(1)}% Accuracy` }}
        </ion-badge>
      </div>

      

      <div v-if="loading && !hours.length" class="status">
        <ion-spinner name="crescent" />
        <p>Preparing your energy forecast...</p>
      </div>

      <div v-else-if="error && !hours.length" class="status">
        <p class="danger">{{ error }}</p>
      </div>

      <div v-else-if="!hours.length" class="status">
        <p>Your forecast isn't available yet.</p>
        <p class="subtitle">Energy readings are needed to estimate future energy use.</p>
      </div>

      <template v-else>
        <p v-if="loading" class="notice">Updating your forecast...</p>
        <p v-if="error" class="notice danger">
          {{ error }} Showing the last available forecast.
        </p>

        <div class="summary-grid">
          <div v-for="item in summaries" :key="item.label" class="summary-item">
            <p class="summary-label">{{ item.label }}</p>
            <p class="summary-value">
              {{ item.value.toFixed(2) }} <span>kWh</span>
            </p>
            <p class="subtitle">{{ periodLabel }}</p>
          </div>
        </div>

        <div class="balance-box" :class="surplus ? 'surplus' : 'deficit'">
          <ion-icon :icon="surplus ? checkmarkCircleOutline : alertCircleOutline" />

          <div>
            <strong>{{ surplus ? 'You may have extra energy' : 'You may need extra energy' }}</strong>
            <p class="balance-value">{{ Math.abs(totalBalance).toFixed(2) }} kWh</p>
            <p class="subtitle">
              {{ surplus
                ? 'Your predicted generation is higher than your consumption.'
                : 'Your predicted consumption is higher than your generation.' }}
            </p>
          </div>
        </div>
      </template>
    </ion-card-content>
  </ion-card>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import {
  IonCard, IonCardContent, IonBadge, IonSpinner, IonIcon
} from '@ionic/vue';
import { checkmarkCircleOutline, alertCircleOutline } from 'ionicons/icons';
import { useEnergyForecast } from '@/composables/useEnergyForecast';

const { hours, accuracy, loading, error, initial, periodLabel } =
  useEnergyForecast();

const validAccuracy = computed(() =>
  accuracy.value != null &&
  Number.isFinite(accuracy.value) &&
  accuracy.value >= 0 &&
  accuracy.value <= 100
    ? accuracy.value
    : null
);

const totals = computed(() => hours.value.reduce((t, h) => {
  t.consumption += Number(h.predicted_consumption || 0);
  t.generation += Number(h.predicted_generation || 0);
  t.balance += Number(h.energy_balance || 0);
  return t;
}, { consumption: 0, generation: 0, balance: 0 }));

const totalBalance = computed(() => totals.value.balance);
const surplus = computed(() => totalBalance.value >= 0);

const summaries = computed(() => [
  { label: 'ENERGY YOU WILL USE', value: totals.value.consumption },
  { label: 'SOLAR ENERGY GENERATED', value: totals.value.generation }
]);
</script>

<style scoped>
.forecast-card { border-radius: 14px; }

.forecast-meta {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  flex-wrap: wrap;
  gap: 12px;
}

h2 { margin: 0; font-size: 20px; font-weight: 700; }
.subtitle { margin: 6px 0 0; color: var(--ion-color-medium); font-size: 12px; line-height: 1.5; }

ion-badge { padding: 7px 9px; border-radius: 6px; font-size: 10px; }

.status {
  min-height: 130px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  text-align: center;
}

.status p { margin: 0; }
.notice { margin: 12px 0 0; font-size: 12px; color: var(--ion-color-medium); }
.danger { color: var(--ion-color-danger) !important; }

.summary-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  margin-top: 20px;
}

.summary-item { min-width: 0; padding: 14px 12px; border: 1px solid var(--ion-color-light-shade); border-radius: 12px; }
.summary-label { margin: 0; font-size: 10px; font-weight: 700; letter-spacing: .5px; color: var(--ion-color-medium); line-height: 1.5; }
.summary-value { margin: 8px 0 0; font-size: clamp(22px, 5vw, 28px); font-weight: 700; overflow-wrap: anywhere; }
.summary-value span { font-size: 15px; font-weight: 500; }

.balance-box { display: flex; align-items: flex-start; gap: 12px; margin-top: 14px; padding: 15px; border-radius: 12px; }
.balance-box ion-icon { flex-shrink: 0; font-size: 25px; }
.surplus { background: rgba(var(--ion-color-success-rgb), .1); }
.deficit { background: rgba(var(--ion-color-danger-rgb), .1); }
.surplus ion-icon, .surplus .balance-value { color: var(--ion-color-success-shade); }
.deficit ion-icon, .deficit .balance-value { color: var(--ion-color-danger); }
.balance-value { margin: 5px 0; font-size: 24px; font-weight: 700; }
.balance-box strong { font-size: 14px; color: var(--ion-text-color); }
.balance-box .subtitle { color: var(--ion-color-medium-shade); }

@media (max-width: 360px) {
  .summary-grid { grid-template-columns: 1fr; }
  h2 { font-size: 18px; }
}
</style>
