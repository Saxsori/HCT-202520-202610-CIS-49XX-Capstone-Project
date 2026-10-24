
<template>
  <ion-card class="forecast-card">
    <ion-card-content>
      <!-- Forecast heading -->
      <div class="forecast-meta">
        <div class="forecast-heading">
          <h2 class="forecast-title">Your energy forecast</h2>

          <p class="forecast-sub">
            Expected energy use and generation · {{ periodLabel }}
          </p>

          <ion-select
            class="period-select"
            aria-label="Forecast duration"
            :value="period"
            interface="popover"
            @ionChange="onPeriodChange"
          >
            <ion-select-option value="today">
              Today · 6 hours
            </ion-select-option>
            <ion-select-option value="7days">
              7 days
            </ion-select-option>
            <ion-select-option value="14days">
              14 days
            </ion-select-option>
            <ion-select-option value="30days">
              30 days
            </ion-select-option>
          </ion-select>
        </div>

        <!-- Forecast accuracy -->
        <div class="accuracy-container">
          <ion-badge
            v-if="initial || validAccuracy === null"
            color="warning"
            class="accuracy-badge"
          >
            Initial Forecast 
          </ion-badge>

          <ion-badge
            v-else
            color="success"
            class="accuracy-badge"
          >
            {{ validAccuracy.toFixed(1) }}% Accuracy
          </ion-badge>
        </div>
      </div>

      <!-- Loading state -->
      <div v-if="loading && !hours.length" class="status-card">
        <ion-spinner name="crescent" />
        <p>Preparing your energy forecast...</p>
      </div>

      <!-- Error state -->
      <div
        v-else-if="error && !hours.length"
        class="status-card"
      >
        <p class="text-danger">{{ error }}</p>
      </div>

      <!-- Empty state -->
      <div v-else-if="!hours.length" class="status-card">
        <p>Your forecast isn't available yet.</p>
        <p class="helper-text">
          Energy readings are needed to estimate your future energy use.
        </p>
      </div>

      <!-- Forecast content -->
      <template v-else>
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

            <p class="summary-caption">{{ periodLabel }}</p>
          </div>

          <div class="summary-item">
            <p class="summary-label">SOLAR ENERGY GENERATED</p>

            <p class="summary-value">
              {{ totalGeneration.toFixed(2) }}
              <span>kWh</span>
            </p>

            <p class="summary-caption">{{ periodLabel }}</p>
          </div>
        </div>

        <!-- Energy balance -->
        <div
          class="balance-box"
          :class="
            totalBalance >= 0
              ? 'balance-surplus'
              : 'balance-deficit'
          "
        >
          <div class="balance-icon">
            <ion-icon
              :icon="
                totalBalance >= 0
                  ? checkmarkCircleOutline
                  : alertCircleOutline
              "
            />
          </div>

          <div class="balance-content">
            <p class="balance-title">
              {{
                totalBalance >= 0
                  ? 'You may have extra energy'
                  : 'You may need extra energy'
              }}
            </p>

            <p class="balance-value">
              {{ Math.abs(totalBalance).toFixed(2) }} kWh
            </p>

            <p class="balance-description">
              {{
                totalBalance >= 0
                  ? 'Your predicted generation is higher than your consumption.'
                  : 'Your predicted consumption is higher than your generation.'
              }}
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
  IonIcon,
  IonSelect,
  IonSelectOption
} from '@ionic/vue';

import {
  checkmarkCircleOutline,
  alertCircleOutline
} from 'ionicons/icons';

import { useEnergyForecast } from '@/composables/useEnergyForecast';
import type { ForecastPeriod } from '@/services/forcastApi';

const {
  hours,
  accuracy,
  loading,
  error,
  initial,
  period,
  periodLabel,
  changePeriod
} = useEnergyForecast();

// Validate the accuracy percentage.
const validAccuracy = computed<number | null>(() => {
  const value = accuracy.value;

  if (
    value == null ||
    !Number.isFinite(value) ||
    value < 0 ||
    value > 100
  ) {
    return null;
  }

  return value;
});

// Handle forecast duration changes.
function onPeriodChange(event: CustomEvent) {
  const value: unknown = event.detail.value;

  const validPeriods: ForecastPeriod[] = [
    'today',
    '7days',
    '14days',
    '30days'
  ];

  if (
    typeof value === 'string' &&
    validPeriods.includes(value as ForecastPeriod)
  ) {
    void changePeriod(value as ForecastPeriod);
  } else {
    console.error('Invalid forecast period selected:', value);
  }
}

// Total predicted consumption.
const totalConsumption = computed(() =>
  hours.value.reduce(
    (sum, hour) =>
      sum + Number(hour.predicted_consumption || 0),
    0
  )
);

// Total predicted generation.
const totalGeneration = computed(() =>
  hours.value.reduce(
    (sum, hour) =>
      sum + Number(hour.predicted_generation || 0),
    0
  )
);

// Total predicted energy balance.
const totalBalance = computed(() =>
  hours.value.reduce(
    (sum, hour) =>
      sum + Number(hour.energy_balance || 0),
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
  flex-wrap: wrap;
  gap: 12px;
}

.forecast-heading {
  flex: 1;
  min-width: 0;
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

.period-select {
  max-width: 190px;
  margin-top: 8px;
  font-size: 13px;
}

.accuracy-container {
  display: flex;
  justify-content: flex-end;
  flex-shrink: 0;
}

.accuracy-badge {
  font-size: 10px;
  letter-spacing: 0.3px;
  text-transform: uppercase;
  white-space: nowrap;
  padding: 7px 9px;
  border-radius: 6px;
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
  min-width: 0;
  padding: 14px 12px;
  border: 1px solid var(--ion-color-light-shade);
  border-radius: 12px;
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
  flex-shrink: 0;
  font-size: 25px;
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

  .forecast-title {
    font-size: 18px;
  }
}
</style>
