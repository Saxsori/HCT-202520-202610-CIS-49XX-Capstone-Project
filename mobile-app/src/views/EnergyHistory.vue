<template>
  <ion-page>
    <main-header header-title="Energy History" />

    <ion-content class="ion-padding">
      <p class="page-sub">
        {{ selectedDate ? displayDate : 'Hourly averages' }}
        <span v-if="filtered.length"> · {{ filtered.length }} hour{{ filtered.length === 1 ? '' : 's' }} of readings</span>
      </p>

      <!-- Peak cards -->
      <ion-grid class="peak-grid">
        <ion-row>
          <ion-col size="6">
            <ion-card class="peak-card">
              <ion-card-content>
                <div class="peak-head">
                  <span class="peak-icon gen"><ion-icon :icon="sunnyOutline" /></span>
                  <span class="eyebrow">Peak generation</span>
                </div>
                <template v-if="peakGeneration">
                  <div class="peak-main">
                    <span class="peak-value gen">{{ peakGeneration.generation.toFixed(2) }}</span>
                    <span class="peak-unit">kWh</span>
                  </div>
                  <p class="peak-time">{{ peakGeneration.label }}</p>
                </template>
                <p v-else class="muted">No data</p>
              </ion-card-content>
            </ion-card>
          </ion-col>
          <ion-col size="6">
            <ion-card class="peak-card">
              <ion-card-content>
                <div class="peak-head">
                  <span class="peak-icon con"><ion-icon :icon="flashOutline" /></span>
                  <span class="eyebrow">Peak consumption</span>
                </div>
                <template v-if="peakConsumption">
                  <div class="peak-main">
                    <span class="peak-value con">{{ peakConsumption.consumption.toFixed(2) }}</span>
                    <span class="peak-unit">kWh</span>
                  </div>
                  <p class="peak-time">{{ peakConsumption.label }}</p>
                </template>
                <p v-else class="muted">No data</p>
              </ion-card-content>
            </ion-card>
          </ion-col>
        </ion-row>
      </ion-grid>

      <!-- Controls -->
      <div class="controls">
        <div class="filter-row">
          <div class="date-field">
            <label class="date-label" for="date-trigger">Pick a date</label>
            <button id="date-trigger" class="date-trigger" type="button">
              <ion-icon :icon="calendarOutline" class="date-icon" />
              <span :class="{ placeholder: !selectedDate }">{{ displayDate }}</span>
              <ion-icon :icon="chevronExpandOutline" class="date-chevron" />
            </button>

            <ion-popover trigger="date-trigger" trigger-action="click" class="date-popover">
              <ion-datetime
                presentation="date"
                :value="selectedDate || undefined"
                @ionChange="onDateChange"
              />
            </ion-popover>
          </div>
          <ion-button fill="clear" :disabled="!selectedDate" @click="selectedDate = ''">Clear</ion-button>
        </div>

        <div class="view-row">
          <button id="view-trigger" class="view-trigger" type="button" aria-label="Change view" title="Change view">
            <ion-icon :icon="currentView.icon" />
          </button>

          <ion-popover trigger="view-trigger" trigger-action="click" class="view-popover" alignment="end">
            <div class="view-menu">
              <button
                v-for="o in viewOptions"
                :key="o.value"
                type="button"
                class="view-option"
                :class="{ active: view === o.value }"
                @click="setView(o.value)"
              >
                <ion-icon :icon="o.icon" />
                <span>{{ o.label }}</span>
              </button>
            </div>
          </ion-popover>
        </div>
      </div>

      <ion-card class="data-card">
        <ion-card-content>
          <div v-if="loading" class="center"><ion-spinner name="dots" /></div>
          <p v-else-if="error" class="muted">{{ error }}</p>
          <div v-else-if="!filtered.length" class="empty">
            <ion-icon :icon="calendarClearOutline" class="empty-icon" />
            <p class="empty-title">
              {{ selectedDate ? `No data for ${displayDate}` : 'No readings yet' }}
            </p>
            <p class="empty-text">
              {{ selectedDate
                ? 'There are no energy readings recorded for this day. Try another date or show all dates.'
                : 'Energy readings will appear here once your household starts reporting data.' }}
            </p>
            <ion-button v-if="selectedDate" size="small" fill="outline" @click="selectedDate = ''">Show all dates</ion-button>
          </div>

          <!-- Table -->
          <div v-else-if="view === 'table'" class="table-wrap">
            <table>
              <thead>
                <tr><th>Hour</th><th>Generation</th><th>Consumption</th></tr>
              </thead>
              <tbody>
                <tr v-for="p in filtered" :key="p.hourStart">
                  <td>{{ p.label }}</td>
                  <td :class="{ 'is-peak gen': p.hourStart === peakGeneration?.hourStart }">{{ p.generation.toFixed(2) }}</td>
                  <td :class="{ 'is-peak con': p.hourStart === peakConsumption?.hourStart }">{{ p.consumption.toFixed(2) }}</td>
                </tr>
              </tbody>
            </table>
            <p class="unit-note">Values in kWh, averaged per hour</p>
          </div>

          <!-- Line chart -->
          <div v-else class="chart-wrap">
            <Line :data="chartData" :options="chartOptions" />
          </div>
        </ion-card-content>
      </ion-card>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import {
  IonPage, IonContent, IonCard, IonCardContent, IonGrid, IonRow, IonCol,
  IonButton, IonSpinner, IonIcon, IonPopover, IonDatetime, popoverController,
} from '@ionic/vue';
import {
  calendarOutline, calendarClearOutline, chevronExpandOutline, gridOutline, trendingUpOutline,
  sunnyOutline, flashOutline,
} from 'ionicons/icons';
import {
  Chart as ChartJS, Tooltip, Legend, LineElement,
  CategoryScale, LinearScale, PointElement, Filler,
} from 'chart.js';
import { Line } from 'vue-chartjs';
import MainHeader from '@/components/MainHeader.vue';
import { getCssVar } from '@/utils/theme';
import { useAuth } from '@/composables/useAuth';
import { useEnergyHistory } from '@/composables/useEnergyHistory';

ChartJS.register(Tooltip, Legend, LineElement, CategoryScale, LinearScale, PointElement, Filler);

const { user } = useAuth();
const {
  loading, error, selectedDate, filtered,
  peakGeneration, peakConsumption, loadHistory,
} = useEnergyHistory();

const view = ref<'table' | 'chart'>('table');

const viewOptions = [
  { value: 'table' as const, label: 'View as table', icon: gridOutline },
  { value: 'chart' as const, label: 'View as line chart', icon: trendingUpOutline },
];
const currentView = computed(() => viewOptions.find((o) => o.value === view.value)!);

async function setView(v: 'table' | 'chart') {
  view.value = v;
  await popoverController.dismiss();
}

onMounted(() => loadHistory(user.value?.household_id || ''));

// ---- Date picker ----
const displayDate = computed(() => {
  if (!selectedDate.value) return 'All dates';
  const [y, m, d] = selectedDate.value.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', {
    month: 'long', day: 'numeric', year: 'numeric',
  });
});

async function onDateChange(ev: CustomEvent) {
  const v = ev.detail.value;
  selectedDate.value = typeof v === 'string' ? v.slice(0, 10) : '';
  await popoverController.dismiss();
}

// ---- Chart ----
// Colors (generation = primary green, consumption = warm orange so they never blur together)
const genColor = () => getCssVar('--ion-color-primary', '#497d00');
const conColor = () => getCssVar('--ion-color-warning', '#e0902b');

// '#rrggbb' -> rgba(); other formats are returned unchanged
function withAlpha(color: string, a: number) {
  const m = /^#([0-9a-f]{6})$/i.exec(color.trim());
  if (!m) return color;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

// Soft fill that fades toward the x-axis
function gradientFill(color: string) {
  return (context: any) => {
    const { chart } = context;
    const { ctx, chartArea } = chart;
    if (!chartArea) return undefined;
    const g = ctx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
    g.addColorStop(0, withAlpha(color, 0.28));
    g.addColorStop(1, withAlpha(color, 0.02));
    return g;
  };
}

// One day selected -> "14:00" on the axis; all dates -> "05 Nov, 14:00"
const axisLabels = computed(() =>
  filtered.value.map((p) =>
    selectedDate.value
      ? new Date(p.hourStart).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
      : p.label,
  ),
);

const chartData = computed(() => {
  const gen = genColor();
  const con = conColor();
  const dots = filtered.value.length <= 48; // hide dots when there are many points
  return {
    labels: axisLabels.value,
    datasets: [
      {
        label: 'Generation',
        data: filtered.value.map((p) => p.generation),
        borderColor: gen,
        backgroundColor: gradientFill(gen),
        fill: true,
        borderWidth: 2.5,
        tension: 0.35,
        pointRadius: dots ? 3 : 0,
        pointHoverRadius: 5,
        pointBackgroundColor: gen,
      },
      {
        label: 'Consumption',
        data: filtered.value.map((p) => p.consumption),
        borderColor: con,
        backgroundColor: gradientFill(con),
        fill: true,
        borderWidth: 2.5,
        tension: 0.35,
        pointRadius: dots ? 3 : 0,
        pointHoverRadius: 5,
        pointBackgroundColor: con,
      },
    ],
  };
});

const chartOptions = computed(() => {
  const medium = getCssVar('--ion-color-medium', '#737373');
  const border = getCssVar('--ion-border-color', '#e5e5e5');
  const text = getCssVar('--ion-text-color', '#1a1a1a');
  const card = getCssVar('--ion-card-background', '#ffffff');
  return {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index' as const, intersect: false }, // hover anywhere to compare both lines
    plugins: {
      legend: {
        position: 'top' as const,
        align: 'end' as const,
        labels: { color: text, usePointStyle: true, pointStyle: 'line', boxWidth: 24, padding: 14 },
      },
      tooltip: {
        backgroundColor: card,
        titleColor: text,
        bodyColor: text,
        borderColor: border,
        borderWidth: 1,
        padding: 10,
        boxPadding: 4,
        usePointStyle: true,
        callbacks: {
          title: (items: any[]) => filtered.value[items[0].dataIndex]?.label ?? '',
          label: (c: any) => ` ${c.dataset.label}: ${Number(c.parsed.y).toFixed(2)} kWh`,
        },
      },
    },
    scales: {
      x: {
        grid: { display: false },
        border: { color: border },
        ticks: { color: medium, maxTicksLimit: 6, maxRotation: 0, autoSkip: true },
      },
      y: {
        beginAtZero: true,
        grid: { color: withAlpha(border, 0.8) },
        border: { display: false },
        ticks: { color: medium, maxTicksLimit: 5, callback: (v: any) => `${v}` },
        title: { display: true, text: 'kWh', color: medium, font: { size: 11 } },
      },
    },
  };
});
</script>

<style scoped>
.page-sub { margin: 0 4px 10px; font-size: 13px; color: var(--ion-color-medium); }

/* Peak cards */
.peak-grid { --ion-grid-column-padding: 5px; padding: 0; }
.peak-card { margin: 0; border-radius: 14px; box-shadow: none; border: 1px solid var(--ion-border-color, #e5e5e5); }
.peak-head { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; }
.peak-icon {
  display: inline-flex; align-items: center; justify-content: center;
  width: 26px; height: 26px; border-radius: 8px; font-size: 15px;
}
.peak-icon.gen { color: var(--ion-color-primary); background: color-mix(in srgb, var(--ion-color-primary) 14%, transparent); }
.peak-icon.con { color: var(--ion-color-warning, #e0902b); background: color-mix(in srgb, var(--ion-color-warning, #e0902b) 16%, transparent); }
.eyebrow { font-size: 12px; font-weight: 500; color: var(--ion-color-medium); }
.peak-main { display: flex; align-items: baseline; gap: 4px; }
.peak-value { font-size: 30px; font-weight: 700; line-height: 1; font-variant-numeric: tabular-nums; }
.peak-value.gen { color: var(--ion-color-primary); }
.peak-value.con { color: var(--ion-color-warning, #e0902b); }
.peak-unit { font-size: 12px; color: var(--ion-color-medium); }
.peak-time { font-size: 12px; color: var(--ion-color-medium); margin: 8px 0 0; }

/* Controls */
.controls { margin: 8px 4px 4px; }
.filter-row { display: flex; align-items: flex-end; gap: 8px; margin-bottom: 12px; }
.date-field { flex: 1; display: flex; flex-direction: column; gap: 6px; }
.date-label { font-size: 13px; font-weight: 500; color: var(--ion-text-color); }
.date-trigger {
  display: flex; align-items: center; gap: 8px;
  width: 100%; padding: 10px 12px;
  background: var(--ion-card-background, #fff);
  color: var(--ion-text-color);
  border: 1px solid var(--ion-border-color, #e5e5e5);
  border-radius: 10px; font-size: 14px; text-align: left;
}
.date-trigger:focus-visible,
.date-trigger:active {
  border-color: var(--ion-color-primary);
  outline: 2px solid color-mix(in srgb, var(--ion-color-primary) 25%, transparent);
}
.date-trigger span { flex: 1; }
.date-trigger .placeholder { color: var(--ion-color-medium); }
.date-icon, .date-chevron { font-size: 16px; color: var(--ion-color-medium); }
.view-row { display: flex; justify-content: flex-end; }
.view-trigger {
  display: inline-flex; align-items: center; justify-content: center;
  width: 38px; height: 38px; font-size: 18px;
  background: var(--ion-card-background, #fff);
  color: var(--ion-color-primary);
  border: 1px solid var(--ion-color-primary);
  border-radius: 8px;
}
.view-trigger:focus-visible { outline: 2px solid color-mix(in srgb, var(--ion-color-primary) 30%, transparent); }

/* Data card */
.data-card { margin: 12px 4px; border-radius: 14px; box-shadow: none; border: 1px solid var(--ion-border-color, #e5e5e5); }
.chart-wrap { height: 300px; }
.center { display: flex; justify-content: center; padding: 24px 0; }
.empty { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 6px; padding: 28px 12px; }
.empty-icon { font-size: 36px; color: var(--ion-color-medium); opacity: 0.7; }
.empty-title { margin: 4px 0 0; font-size: 15px; font-weight: 600; color: var(--ion-text-color); }
.empty-text { margin: 0 0 8px; max-width: 280px; font-size: 13px; line-height: 1.4; color: var(--ion-color-medium); }
.muted { color: var(--ion-color-medium); margin: 0; text-align: center; padding: 16px 0; }

/* Table */
.table-wrap { max-height: 380px; overflow: auto; }
table { width: 100%; border-collapse: collapse; font-size: 13px; font-variant-numeric: tabular-nums; }
thead th {
  position: sticky; top: 0; z-index: 1;
  background: var(--ion-card-background, #fff);
  font-size: 12px; font-weight: 600; color: var(--ion-color-medium);
  border-bottom: 1px solid var(--ion-border-color, #e5e5e5);
}
th, td { padding: 10px 8px; text-align: right; }
tbody tr + tr td { border-top: 1px solid color-mix(in srgb, var(--ion-border-color, #e5e5e5) 60%, transparent); }
th:first-child, td:first-child { text-align: left; white-space: nowrap; }
td.is-peak { font-weight: 700; }
td.is-peak.gen { color: var(--ion-color-primary); }
td.is-peak.con { color: var(--ion-color-warning, #e0902b); }
.unit-note { margin: 10px 0 0; font-size: 11px; color: var(--ion-color-medium); }
</style>

<!-- Popover renders outside the page, so it can't use scoped styles -->
<style>
.date-popover { --width: 320px; --border-radius: 12px; }
.date-popover ion-datetime { --background: transparent; }

.view-popover { --width: 210px; --border-radius: 10px; }
.view-menu { padding: 6px; }
.view-option {
  display: flex; align-items: center; gap: 10px;
  width: 100%; padding: 11px 12px;
  background: transparent; border: 0; border-radius: 8px;
  font-size: 14px; text-align: left; cursor: pointer;
  color: var(--ion-text-color);
}
.view-option ion-icon { font-size: 16px; color: var(--ion-color-medium); }
.view-option.active { background: var(--ion-color-primary); color: #fff; font-weight: 600; }
.view-option.active ion-icon { color: #fff; }
</style>