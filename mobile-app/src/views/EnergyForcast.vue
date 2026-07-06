<template>
  <ion-page>
    <ion-content class="ion-no-padding">
      <div class="forecast-page">

        <!-- Header -->
        <div class="header">
          <div class="header-info">
            <h1>Energy Forecast</h1>
            <p>AI prediction · 95% accuracy</p>
          </div>
          <span class="badge-days">7-day</span>
        </div>

        <!-- Period Tabs -->
        <div class="period-tabs">
          <button
            v-for="period in periods"
            :key="period"
            :class="['period-tab', activePeriod === period ? 'active' : 'inactive']"
            @click="activePeriod = period"
          >{{ period }}</button>
        </div>

        <!-- Forecast Summary Card -->
        <div class="card summary-card">
          <div class="summary-row">
            <div>
              <div class="summary-label">TOTAL FORECAST</div>
              <div class="summary-val green">28.4 kWh</div>
            </div>
            <div class="text-right">
              <div class="summary-label">EXP. SURPLUS</div>
              <div class="summary-val white">+9.1 kWh</div>
            </div>
          </div>

          <!-- Bar Chart -->
          <div class="chart">
            <div
              v-for="(day, i) in chartDays"
              :key="day.label"
              class="chart-col"
            >
              <span class="bar-val">{{ day.val }}</span>
              <div class="bar-wrap">
                <div
                  class="bar"
                  :class="day.deficit ? 'bar-deficit' : 'bar-surplus'"
                  :style="{ height: barHeight(day.val) + 'px' }"
                ></div>
              </div>
              <span :class="['day-label', day.today ? 'today' : '']">{{ day.label }}</span>
            </div>
          </div>

          <!-- Legend -->
          <div class="legend">
            <span class="legend-item"><span class="dot green-dot"></span> Surplus</span>
            <span class="legend-item"><span class="dot red-dot"></span> Deficit</span>
          </div>
        </div>

        <!-- Daily Breakdown -->
        <div class="section-label">DAILY BREAKDOWN</div>
        <div class="card breakdown-card">
          <div
            v-for="(day, i) in breakdown"
            :key="day.name"
            :class="['breakdown-item', i < breakdown.length - 1 ? 'bordered' : '']"
          >
            <div class="breakdown-left">
              <div class="breakdown-name" :class="{ warning: day.warning }">
                {{ day.name }} <span v-if="day.warning">⚠️</span>
              </div>
              <div class="breakdown-sub">{{ day.gen }} gen · {{ day.used }} used</div>
            </div>
            <div class="breakdown-right">
              <div class="breakdown-val" :class="day.surplus >= 0 ? 'green' : 'red'">
                {{ day.surplus >= 0 ? '+' : '' }}{{ day.surplus }} kWh
              </div>
              <div class="breakdown-tag" :class="day.surplus >= 0 ? 'green' : 'red'">
                {{ day.surplus >= 0 ? 'surplus' : 'deficit' }}
              </div>
            </div>
          </div>
        </div>

        <!-- Forecast Alert -->
        <div class="alert-card">
          <div class="alert-label">● FORECAST ALERT</div>
          <p class="alert-text">
            Wednesday cloud cover drops generation to 2.1 kWh. Pre-charge battery on Tuesday's 5.2 kWh peak.
          </p>
          <button class="alert-btn">Action needed by Tue</button>
        </div>

      </div>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { IonPage, IonContent } from '@ionic/vue';

const activePeriod = ref('7 days');
const periods = ['7 days', '14 days', '30 days'];

const chartDays = [
  { label: 'Mon', val: 3.8, deficit: false, today: false },
  { label: 'Tue', val: 4.2, deficit: false, today: false },
  { label: 'Wed', val: 2.1, deficit: true,  today: true  },
  { label: 'Thu', val: 4.9, deficit: false, today: false },
  { label: 'Fri', val: 5.2, deficit: false, today: false },
  { label: 'Sat', val: 4.7, deficit: false, today: false },
  { label: 'Sun', val: 3.6, deficit: false, today: false },
];

const breakdown = [
  { name: 'Monday',    gen: '3.8', used: '2.6', surplus:  1.2, warning: false },
  { name: 'Tuesday',   gen: '4.2', used: '2.8', surplus:  1.4, warning: false },
  { name: 'Wednesday', gen: '2.1', used: '2.9', surplus: -0.8, warning: true  },
  { name: 'Thursday',  gen: '4.9', used: '2.5', surplus:  2.4, warning: false },
];

const barHeight = (val: number) => Math.round((val / 5.2) * 60);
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

.back-btn {
  width: 32px;
  height: 32px;
  border-radius: 10px;
  background: #1a1f2e;
  border: 1px solid #1e2336;
  color: #fff;
  font-size: 20px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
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

.badge-days {
  font-size: 11px;
  font-weight: 700;
  color: #c9d1e9;
  background: #1a1f2e;
  border: 1px solid #1e2336;
  border-radius: 20px;
  padding: 4px 10px;
}

/* Period Tabs */
.period-tabs {
  display: flex;
  gap: 8px;
  padding: 16px 20px;
}

.period-tab {
  padding: 8px 18px;
  border-radius: 20px;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  border: none;
}

.period-tab.active {
  background: #2dff6e;
  color: #0a0f0a;
}

.period-tab.inactive {
  background: transparent;
  color: #4a5568;
  border: 1.5px solid #1e2336;
}

/* Cards */
.card {
  margin: 0 20px;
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

.day-label.today { color: #f87171; font-weight: 700; }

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
.breakdown-card { padding: 0; overflow: hidden; }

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
  margin-bottom: 14px;
}

.alert-btn {
  padding: 8px 16px;
  background: #2a1f0a;
  color: #f59e0b;
  border: 1px solid #3a2f0a;
  border-radius: 20px;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}
</style>