
<template>
  <ion-card class="forecast-card">
    <ion-card-content>
      <!-- Forecast heading -->
      <div class="forecast-meta">
        <div>
          <h2 class="forecast-title">Your energy forecast</h2>
          <p class="forecast-sub">
            Expected energy use and generation
            <span v-if="hours.length">
              · Next {{ hours.length }} hours
            </span>
          </p>
        </div>

        <ion-badge
          v-if="initial"
          color="medium"
          class="accuracy-badge"
        >
          Initial
        </ion-badge>
        <ion-badge
          v-else-if="confidence != null"
          color="medium"
          class="accuracy-badge"
        >
          {{ confidence }}% confidence
        </ion-badge>
      </div>

      <!-- Loading state -->
      <div v-if="loading && !hours.length" class="status-card">
        <ion-spinner name="crescent" />
        <p>Preparing your energy forecast...</p>
      </div>

      <!-- Error state -->
      <div v-else-if="error && !hours.length" class="status-card">
        <p class="text-danger">{{ error }}</p>
      </div>

      <!-- Empty state -->
      <div v-else-if="!hours.length" class="status-card">
        <p>Your forecast isn't available yet.</p>
        <p class="helper-text">
          Energy readings are needed to estimate your future energy use.
        </p>
      </div>

      <template v-else>
        <!-- Initial forecast notice -->
        <div v-if="initial" class="forecast-notice">
          <strong>Your first forecast is ready</strong>
          <p>
            This is an early estimate based on the available readings.
            It may become more reliable as more readings are collected.
          </p>
        </div>

        <!-- Refresh information -->
        <p v-if="loading" class="refresh-message">
          Updating your forecast...
        </p>

        <p v-if="error" class="refresh-message text-danger">
          {{ error }} Showing the last available forecast.
        </p>

        <!-- Energy summary -->
        <div class="summary-grid">
          <div class="summary-item">
            <p class="summary-label">ENERGY YOU WILL USE</p>
            <p class="summary-value">
              {{ totalConsumption.toFixed(2) }}
              <span>kWh</span>
            </p>
            <p class="summary-caption">Over the next {{ hours.length }} hours</p>
          </div>

          <div class="summary-item">
            <p class="summary-label">SOLAR ENERGY GENERATED</p>
            <p class="summary-value">
              {{ totalGeneration.toFixed(2) }}
              <span>kWh</span>
            </p>
            <p class="summary-caption">Over the next {{ hours.length }} hours</p>
          </div>
        </div>

        <!-- Surplus or deficit -->
        <div
          class="balance-box"
          :class="totalBalance >= 0 ? 'balance-surplus' : 'balance-deficit'"
        >
          <div class="balance-icon">
            <ion-icon
              :icon="totalBalance >= 0 ? checkmarkCircleOutline : alertCircleOutline"
            />
          </div>

          <div class="balance-content">
            <p class="balance-title">
              {{ totalBalance >= 0
                ? 'You may have extra energy'
                : 'You may need extra energy' }}
            </p>

            <p class="balance-value">
              {{ Math.abs(totalBalance).toFixed(2) }} kWh
            </p>

            <p class="balance-description">
              {{ totalBalance >= 0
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
  IonCard,
  IonCardContent,
  IonBadge,
  IonSpinner,
  IonIcon
} from '@ionic/vue';
import {
  checkmarkCircleOutline,
  alertCircleOutline
} from 'ionicons/icons';
import { useEnergyForecast } from '@/composables/useEnergyForecast';

const {
  hours,
  confidence,
  loading,
  error,
  initial
} = useEnergyForecast();

const totalConsumption = computed(() =>
  hours.value.reduce(
    (sum, hour) => sum + Number(hour.predicted_consumption || 0),
    0
  )
);

const totalGeneration = computed(() =>
  hours.value.reduce(
    (sum, hour) => sum + Number(hour.predicted_generation || 0),
    0
  )
);

const totalBalance = computed(() =>
  hours.value.reduce(
    (sum, hour) => sum + Number(hour.energy_balance || 0),
    0
  )
);
</script>

<style scoped>
.forecast-card {
  border-radius: 14px;
}

.forecast-meta {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.forecast-title {
  margin: 0;
  font-size: 20px;
  font-weight: 700;
  color: var(--ion-text-color);
}

.forecast-sub {
  margin: 6px 0 0;
  font-size: 13px;
  line-height: 1.5;
  color: var(--ion-color-medium);
}

.accuracy-badge {
  flex-shrink: 0;
  font-size: 10px;
  letter-spacing: 0.5px;
  text-transform: uppercase;
}

.status-card {
  min-height: 130px;
  padding: 24px 12px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  text-align: center;
}

.status-card p {
  margin: 0;
  color: var(--ion-color-medium);
}

.helper-text,
.summary-caption {
  font-size: 12px;
  line-height: 1.5;
  color: var(--ion-color-medium);
}

.forecast-notice {
  margin-top: 18px;
  padding: 14px;
  border-radius: 10px;
  background: var(--ion-color-light);
}

.forecast-notice strong {
  font-size: 14px;
  color: var(--ion-text-color);
}

.forecast-notice p {
  margin: 6px 0 0;
  font-size: 13px;
  line-height: 1.5;
  color: var(--ion-color-medium-shade);
}

.refresh-message {
  margin: 12px 0 0;
  font-size: 12px;
  color: var(--ion-color-medium);
}

.summary-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  margin-top: 20px;
}

.summary-item {
  padding: 14px 12px;
  border: 1px solid var(--ion-color-light-shade);
  border-radius: 12px;
  min-width: 0;
}

.summary-label {
  margin: 0;
  font-size: 10px;
  font-weight: 700;
  line-height: 1.5;
  letter-spacing: 0.5px;
  color: var(--ion-color-medium);
}

.summary-value {
  margin: 8px 0 0;
  font-size: clamp(22px, 5vw, 28px);
  font-weight: 700;
  color: var(--ion-text-color);
  overflow-wrap: anywhere;
}

.summary-value span {
  font-size: 15px;
  font-weight: 500;
}

.summary-caption {
  margin: 5px 0 0;
}

.balance-box {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  margin-top: 14px;
  padding: 15px;
  border-radius: 12px;
}

.balance-surplus {
  background: rgba(var(--ion-color-success-rgb), 0.1);
}

.balance-deficit {
  background: rgba(var(--ion-color-danger-rgb), 0.1);
}

.balance-icon {
  font-size: 25px;
  flex-shrink: 0;
}

.balance-surplus .balance-icon,
.balance-surplus .balance-value {
  color: var(--ion-color-success-shade);
}

.balance-deficit .balance-icon,
.balance-deficit .balance-value {
  color: var(--ion-color-danger);
}

.balance-content {
  min-width: 0;
}

.balance-title {
  margin: 0;
  font-size: 14px;
  font-weight: 700;
  color: var(--ion-text-color);
}

.balance-value {
  margin: 5px 0;
  font-size: 24px;
  font-weight: 700;
}

.balance-description {
  margin: 0;
  font-size: 12px;
  line-height: 1.5;
  color: var(--ion-color-medium-shade);
}

.text-danger {
  color: var(--ion-color-danger) !important;
}

@media (max-width: 360px) {
  .summary-grid {
    grid-template-columns: 1fr;
  }
}
</style>
