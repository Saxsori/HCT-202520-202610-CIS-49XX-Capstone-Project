<template>
  <ion-page>
    <ion-content class="ion-no-padding">
      <div class="forecast-page">

        <!-- Header -->
        <div class="header">
          <div class="header-info">
            <h1>Energy Forecast</h1>
            <p v-if="hours.length">AI prediction · next {{ hours.length }} hours</p>
            <p v-else>AI prediction</p>
          </div>
        </div>

        <!-- Loading -->
        <div v-if="loading" class="card status-card">
          <p>Loading forecast…</p>
        </div>

        <!-- Error -->
        <div v-else-if="error" class="card status-card">
          <p>{{ error }}</p>
        </div>

        <!-- Loaded forecast -->
        <template v-else>

          <!-- Forecast Summary Card -->
          <div class="card summary-card">
            <div class="summary-row">
              <div>
                <div class="summary-label">TOTAL FORECAST</div>
                <div class="summary-val green">{{ totalForecast }} kWh</div>
              </div>
              <div class="text-right">
                <div class="summary-label">EXP. SURPLUS</div>
                <div class="summary-val white">
                  {{ totalSurplus >= 0 ? '+' : '' }}{{ totalSurplus.toFixed(1) }} kWh
                </div>
              </div>
            </div>

            <!-- Bar Chart -->
            <div class="chart">
              <div
                v-for="h in hours"
                :key="h.time"
                class="chart-col"
              >
                <span class="bar-val">{{ h.predicted_generation.toFixed(1) }}</span>
                <div class="bar-wrap">
                  <div
                    class="bar"
                    :class="h.energy_status === 'deficit' ? 'bar-deficit' : 'bar-surplus'"
                    :style="{ height: barHeight(h.predicted_generation) + 'px' }"
                  ></div>
                </div>
                <span class="day-label">{{ hourLabel(h.time) }}</span>
              </div>
            </div>

            <!-- Legend -->
            <div class="legend">
              <span class="legend-item"><span class="dot green-dot"></span> Surplus</span>
              <span class="legend-item"><span class="dot red-dot"></span> Deficit</span>
            </div>
          </div>

          <!-- Hourly Breakdown -->
          <div class="section-label">HOURLY BREAKDOWN</div>
          <div class="card breakdown-card">
            <div
              v-for="(h, i) in hours"
              :key="h.time"
              :class="['breakdown-item', i < hours.length - 1 ? 'bordered' : '']"
            >
              <div class="breakdown-left">
                <div class="breakdown-name" :class="{ warning: h.energy_status === 'deficit' }">
                  {{ hourLabel(h.time) }} <span v-if="h.energy_status === 'deficit'">⚠️</span>
                </div>
                <div class="breakdown-sub">
                  {{ h.predicted_generation.toFixed(1) }} gen · {{ h.predicted_consumption.toFixed(1) }} used
                </div>
              </div>
              <div class="breakdown-right">
                <div class="breakdown-val" :class="h.energy_balance >= 0 ? 'green' : 'red'">
                  {{ h.energy_balance >= 0 ? '+' : '' }}{{ h.energy_balance.toFixed(1) }} kWh
                </div>
                <div class="breakdown-tag" :class="h.energy_balance >= 0 ? 'green' : 'red'">
                  {{ h.energy_status }}
                </div>
              </div>
            </div>
          </div>

          <!-- Forecast Alert -->
          <div v-if="worstHour && worstHour.energy_balance < 0" class="alert-card">
            <div class="alert-label">● FORECAST ALERT</div>
            <p class="alert-text">
              {{ hourLabel(worstHour.time) }} is projected to run a
              {{ Math.abs(worstHour.energy_balance).toFixed(1) }} kWh deficit.
            </p>
          </div>

        </template>

      </div>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { IonPage, IonContent } from '@ionic/vue';
import { getForecast } from '@/services/forcastApi';

const loading = ref(true);
const error = ref('');
const hours = ref<any[]>([]);

onMounted(async () => {
  const householdId = localStorage.getItem('householdID') || 'HH-0000';

  try {
    hours.value = await getForecast(householdId);
  } catch (e: any) {
    error.value = e.message;
  } finally {
    loading.value = false;
  }
});

function hourLabel(time: string) {
  return new Date(time).toLocaleTimeString('en-US', { hour: 'numeric' }); // e.g. "2 PM"
}

const maxGen = computed(() => Math.max(1, ...hours.value.map(h => h.predicted_generation)));
const barHeight = (val: number) => Math.round((val / maxGen.value) * 60);

const totalForecast = computed(() =>
  hours.value.reduce((sum, h) => sum + h.predicted_generation, 0).toFixed(1)
);

const totalSurplus = computed(() =>
  hours.value.reduce((sum, h) => sum + h.energy_balance, 0)
);

const worstHour = computed(() =>
  hours.value.length
    ? hours.value.reduce((worst, h) => (h.energy_balance < worst.energy_balance ? h : worst))
    : null
);
</script>

<style scoped>
.forecast-page {
  background: #12151e;
  min-height: 100%;
  padding-bottom: 80px;
  font-family: 'DM Sans', sans-serif;
}

.header {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 20px 20px 0;
}

.header-info { flex: 1; }

.header-info h1 {
  font-size: 22px;
  font-weight: 700;
  color: #fff;
  letter-spacing: -0.5px;
}

.header-info p {
  font-size: 12px;
  color: #4a5568;
  margin-top: 1px;
}

/* Status (loading / error) */
.status-card {
  margin: 20px 20px 0;
  text-align: center;
  color: #c9d1e9;
  padding: 24px 18px;
}

/* Cards */
.card {
  margin: 20px 20px 0;
  border-radius: 16px;
  padding: 18px;
  background: #1a1f2e;
  border: 1px solid #1e2336;
}

.summary-card { margin-bottom: 0; }

.summary-row {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 20px;
}

.summary-label {
  font-size: 10px;
  font-weight: 700;
  color: #4a5568;
  letter-spacing: 1px;
  margin-bottom: 4px;
}

.summary-val {
  font-size: 28px;
  font-weight: 700;
}

.summary-val.green { color: #2dff6e; }
.summary-val.white { color: #fff; }
.text-right { text-align: right; }

/* Chart */
.chart {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  gap: 4px;
  margin-bottom: 12px;
}

.chart-col {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  flex: 1;
}

.bar-val {
  font-size: 10px;
  color: #4a5568;
  font-weight: 600;
}

.bar-wrap {
  width: 100%;
  display: flex;
  justify-content: center;
  align-items: flex-end;
  height: 64px;
}

.bar {
  width: 100%;
  border-radius: 4px 4px 0 0;
  min-height: 6px;
}

.bar-surplus { background: #2dff6e; }
.bar-deficit { background: #f87171; }

.day-label {
  font-size: 11px;
  color: #4a5568;
  font-weight: 500;
}

/* Legend */
.legend {
  display: flex;
  gap: 16px;
}

.legend-item {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: #4a5568;
}

.dot {
  width: 10px;
  height: 10px;
  border-radius: 2px;
}

.green-dot { background: #2dff6e; }
.red-dot   { background: #f87171; }

/* Section label */
.section-label {
  font-size: 11px;
  font-weight: 700;
  color: #4a5568;
  letter-spacing: 1.2px;
  padding: 20px 20px 8px;
}

/* Breakdown */
.breakdown-card { padding: 0; overflow: hidden; margin-top: 0; }

.breakdown-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 14px 16px;
}

.breakdown-item.bordered {
  border-bottom: 1px solid #1e2336;
}

.breakdown-name {
  font-size: 14px;
  font-weight: 600;
  color: #c9d1e9;
  margin-bottom: 3px;
}

.breakdown-name.warning { color: #f87171; }

.breakdown-sub {
  font-size: 12px;
  color: #4a5568;
}

.breakdown-right { text-align: right; }

.breakdown-val {
  font-size: 15px;
  font-weight: 700;
  margin-bottom: 2px;
}

.breakdown-tag {
  font-size: 11px;
  font-weight: 500;
}

.green { color: #2dff6e; }
.red   { color: #f87171; }

/* Alert */
.alert-card {
  margin: 16px 20px 0;
  background: #1a1f2e;
  border: 1px solid #1e3a28;
  border-radius: 16px;
  padding: 16px;
}

.alert-label {
  font-size: 10px;
  font-weight: 700;
  color: #2dff6e;
  letter-spacing: 1px;
  margin-bottom: 10px;
}

.alert-text {
  font-size: 13px;
  color: #c9d1e9;
  line-height: 1.5;
}
</style>