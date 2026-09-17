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

        <!-- AI Accuracy -->
        <div class="card accuracy-card">
          <div class="accuracy-label">AI MODEL ACCURACY</div>
          <div
            class="accuracy-value"
            :class="accuracy != null ? (accuracy >= 75 ? 'green' : 'red') : ''"
          >
            {{ accuracy != null ? accuracy + '%' : '—' }}
          </div>
          <div class="accuracy-sub">
            {{ accuracy != null
                ? 'Based on the last 48 hours of household history'
                : 'Not enough history yet' }}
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

        <!-- Loaded but empty -->
        <div v-else-if="!hours.length" class="card status-card">
          <p>No forecast data is available right now.</p>
        </div>

        <!-- Loaded forecast -->
        <template v-else>

          <!-- Summary Card -->
          <div class="card summary-card">

            <div class="primary-metric">
              <div class="summary-label">
                EXPECTED {{ totalSurplus >= 0 ? 'SURPLUS' : 'DEFICIT' }}
              </div>
              <div class="summary-val-lg" :class="totalSurplus >= 0 ? 'green' : 'red'">
                {{ Math.abs(totalSurplus).toFixed(2) }} kWh
              </div>
            </div>

            <div class="stats-row">
              <div class="stat">
                <div class="stat-label">Generation</div>
                <div class="stat-val">{{ totalForecast }} kWh</div>
              </div>
              <div class="stat">
                <div class="stat-label">Consumption</div>
                <div class="stat-val">{{ totalConsumption.toFixed(2) }} kWh</div>
              </div>
            </div>

            <!-- Diverging Balance Chart -->
            <div class="chart">
              <div
                v-for="h in hours"
                :key="h.time"
                class="chart-col"
                :class="{ 'is-now': isCurrentHour(h.time) }"
                :title="chartTooltip(h)"
              >
                <div class="value-top">
                  <span v-if="h.energy_balance >= 0">{{ h.energy_balance.toFixed(2) }}</span>
                </div>

                <div class="track">
                  <div class="baseline"></div>
                  <div
                    class="bar-fill"
                    :class="h.energy_balance >= 0 ? 'bar-surplus' : 'bar-deficit'"
                    :style="barStyle(h)"
                  ></div>
                </div>

                <div class="value-bottom">
                  <span v-if="h.energy_balance < 0">{{ Math.abs(h.energy_balance).toFixed(2) }}</span>
                </div>

                <span class="day-label">{{ hourLabel(h.time) }}</span>
              </div>
            </div>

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
              :class="[
                'breakdown-item',
                i < hours.length - 1 ? 'bordered' : '',
                { 'is-now': isCurrentHour(h.time) }
              ]"
            >
              <div class="breakdown-left">
                <div class="breakdown-name" :class="{ warning: h.energy_status === 'deficit' }">
                  {{ hourLabel(h.time) }}
                  <span v-if="isCurrentHour(h.time)" class="now-tag">NOW</span>
                  <span v-if="h.energy_status === 'deficit'" aria-hidden="true">⚠️</span>
                </div>
                <div class="breakdown-sub">
                  {{ h.predicted_generation.toFixed(2) }} gen ·
                  {{ h.predicted_consumption.toFixed(2) }} used
                </div>
              </div>
              <div class="breakdown-right">
                <div class="breakdown-val" :class="h.energy_balance >= 0 ? 'green' : 'red'">
                  {{ Math.abs(h.energy_balance).toFixed(2) }} kWh
                </div>
                <div class="breakdown-tag" :class="h.energy_balance >= 0 ? 'green' : 'red'">
                  {{ h.energy_status }}
                </div>
              </div>
            </div>
          </div>

        </template>

      </div>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { IonPage, IonContent } from '@ionic/vue';
import { getForecast, getAccuracy } from '@/services/forcastApi';

const loading  = ref(true);
const error    = ref('');
const hours    = ref<any[]>([]);
const accuracy = ref<number | null>(null);

let hourlyTimer: ReturnType<typeof setTimeout>  | null = null;
let safetyTimer: ReturnType<typeof setInterval> | null = null;

/* ── Data loading ───────────────────────────────────────────── */

async function loadForecast(isInitial = false) {
  const householdId = localStorage.getItem('householdID') || 'HH-0000';

  // Only show the full-card loader on the very first load.
  // Subsequent refreshes update silently in place.
  if (isInitial) loading.value = true;
  error.value = '';

  try {
    const data = await getForecast(householdId);
    hours.value = Array.isArray(data) ? data : [];
  } catch (e: any) {
    error.value = e.message ?? 'Failed to load forecast';
  } finally {
    if (isInitial) loading.value = false;
  }

  // Accuracy is non-critical — never block or break the forecast UI
  try {
    accuracy.value = await getAccuracy(householdId);
  } catch {
    accuracy.value = null;
  }
}

/* ── Scheduling: refresh exactly at the top of each hour ───── */

function scheduleHourlyRefresh() {
  const now = new Date();
  const next = new Date(now);
  // +5s buffer so the server's now() is safely past the hour boundary,
  // guaranteeing ceil("h") advances to the next window.
  next.setHours(now.getHours() + 1, 0, 5, 0);

  const delay = next.getTime() - now.getTime();

  hourlyTimer = setTimeout(async () => {
    await loadForecast(false);
    scheduleHourlyRefresh();   // re-arm for the following hour
  }, delay);
}

onMounted(async () => {
  await loadForecast(true);

  // Precise hourly refresh
  scheduleHourlyRefresh();

  // Safety net: in case the tab was backgrounded, slept, or the
  // setTimeout got throttled, re-fetch every 5 minutes.
  safetyTimer = setInterval(() => loadForecast(false), 5 * 60 * 1000);
});

onUnmounted(() => {
  if (hourlyTimer) clearTimeout(hourlyTimer);
  if (safetyTimer) clearInterval(safetyTimer);
});

/* ── Formatting helpers ─────────────────────────────────────── */

function hourLabel(time: string) {
  return new Date(time).toLocaleTimeString('en-US', { hour: 'numeric' });
}

function isCurrentHour(time: string) {
  const now = new Date();
  const t   = new Date(time);
  return now.getFullYear() === t.getFullYear()
      && now.getMonth()    === t.getMonth()
      && now.getDate()     === t.getDate()
      && now.getHours()    === t.getHours();
}

function chartTooltip(h: any) {
  return `${hourLabel(h.time)} — ${h.predicted_generation.toFixed(2)} gen, `
       + `${h.predicted_consumption.toFixed(2)} used, `
       + `${h.energy_balance >= 0 ? '+' : ''}${h.energy_balance.toFixed(2)} kWh balance`;
}

/* ── Chart bar sizing ───────────────────────────────────────── */

const TRACK_HALF = 50;

const maxAbsBalance = computed(() =>
  Math.max(1, ...hours.value.map(h => Math.abs(h.energy_balance)))
);

function barStyle(h: any) {
  const height = Math.max(
    4,
    Math.round((Math.abs(h.energy_balance) / maxAbsBalance.value) * TRACK_HALF)
  );
  return h.energy_balance >= 0
    ? { bottom: `${TRACK_HALF}px`, height: `${height}px` }
    : { top:    `${TRACK_HALF}px`, height: `${height}px` };
}

/* ── Totals ─────────────────────────────────────────────────── */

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
.forecast-page {
  background: #12151e;
  min-height: 100%;
  padding-bottom: 80px;
  font-family: 'DM Sans', sans-serif;
}

/* ── Header ─────────────────────────────────────────────────── */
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
  color: #c9d1e9;
  margin-top: 1px;
}

/* ── Cards ──────────────────────────────────────────────────── */
.card {
  margin: 20px 20px 0;
  border-radius: 16px;
  padding: 18px;
  background: #1a1f2e;
  border: 1px solid #1e2336;
}

.status-card {
  text-align: center;
  color: #c9d1e9;
  padding: 24px 18px;
}

.summary-card { margin-bottom: 0; }

/* ── Summary ────────────────────────────────────────────────── */
.primary-metric { margin-bottom: 16px; }

.summary-label {
  font-size: 10px;
  font-weight: 700;
  color: #c9d1e9;
  letter-spacing: 1px;
  margin-bottom: 4px;
}

.summary-val-lg {
  font-size: 32px;
  font-weight: 700;
}

.stats-row {
  display: flex;
  gap: 20px;
  padding: 12px 0 20px;
  border-bottom: 1px solid #1e2336;
  margin-bottom: 16px;
}

.stat-label {
  font-size: 10px;
  font-weight: 600;
  color: #c9d1e9;
  letter-spacing: 0.5px;
  margin-bottom: 3px;
}

.stat-val {
  font-size: 15px;
  font-weight: 700;
  color: #c9d1e9;
}

/* ── Chart ──────────────────────────────────────────────────── */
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
  gap: 2px;
  flex: 1;
  border-radius: 8px;
  padding: 4px 2px 6px;
}

.chart-col.is-now {
  background: rgba(45, 255, 110, 0.08);
}

.value-top,
.value-bottom {
  font-size: 10px;
  color: #fff;
  font-weight: 600;
  height: 12px;
  line-height: 12px;
}

.track {
  position: relative;
  width: 100%;
  height: 100px;
}

.baseline {
  position: absolute;
  top: 50px;
  left: 0;
  right: 0;
  height: 1px;
  background: #2a3149;
}

.bar-fill {
  position: absolute;
  left: 20%;
  right: 20%;
  border-radius: 3px;
}

.bar-surplus { background: #2dff6e; }
.bar-deficit { background: #f87171; }

.day-label {
  font-size: 11px;
  color: #c9d1e9;
  font-weight: 500;
  margin-top: 2px;
}

.chart-col.is-now .day-label {
  color: #2dff6e;
  font-weight: 700;
}

/* ── Legend ─────────────────────────────────────────────────── */
.legend {
  display: flex;
  gap: 16px;
  flex-wrap: wrap;
}

.legend-item {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: #c9d1e9;
}

.dot {
  width: 10px;
  height: 10px;
  border-radius: 2px;
}

.green-dot { background: #2dff6e; }
.red-dot   { background: #f87171; }

/* ── Section label ──────────────────────────────────────────── */
.section-label {
  font-size: 11px;
  font-weight: 700;
  color: #c9d1e9;
  letter-spacing: 1.2px;
  padding: 20px 20px 8px;
}

/* ── Breakdown ──────────────────────────────────────────────── */
.breakdown-card {
  padding: 0;
  overflow: hidden;
  margin-top: 0;
}

.breakdown-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 14px 16px;
}

.breakdown-item.is-now {
  background: rgba(45, 255, 110, 0.06);
}

.breakdown-item.bordered {
  border-bottom: 1px solid #1e2336;
}

.breakdown-name {
  font-size: 14px;
  font-weight: 600;
  color: #c9d1e9;
  margin-bottom: 3px;
  display: flex;
  align-items: center;
  gap: 6px;
}

.breakdown-name.warning { color: #f87171; }

.now-tag {
  font-size: 9px;
  font-weight: 700;
  color: #c9d1e9;
  background: #2dff6e;
  padding: 1px 5px;
  border-radius: 4px;
  letter-spacing: 0.5px;
}

.breakdown-sub {
  font-size: 12px;
  color: #c9d1e9;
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

/* ── Accuracy card ──────────────────────────────────────────── */
.accuracy-card {
  padding: 16px 18px;
}

.accuracy-label {
  font-size: 10px;
  font-weight: 700;
  color: #c9d1e9;
  letter-spacing: 1px;
  margin-bottom: 6px;
}

.accuracy-value {
  font-size: 32px;
  font-weight: 700;
  color: #c9d1e9;
  line-height: 1;
}

.accuracy-sub {
  font-size: 12px;
  color: #c9d1e9;
  margin-top: 6px;
}

/* ── Colors ─────────────────────────────────────────────────── */
.green { color: #2dff6e; }
.red   { color: #f87171; }
</style>