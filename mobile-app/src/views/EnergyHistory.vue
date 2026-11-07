<template>
  <ion-page>
    <main-header header-title="Energy Status" />

    <ion-content class="ion-padding">
      <div class="top-row">
        <p class="page-sub">
          View your household's energy generation and consumption history
        </p>
        <button
          class="view-trigger forecast-btn"
          type="button"
          aria-label="View energy forecast"
          data-tooltip="View energy forecast"
          @click="router.push('/forecast')"
        >
          <ion-icon :icon="sparklesOutline" />
        </button>
      </div>

      <!-- Summary cards: averages first, then peaks -->
      <ion-grid class="peak-grid">
        <ion-row>
          <ion-col v-for="c in cards" :key="c.id" size="6">
            <ion-card class="peak-card">
              <ion-card-content>
                <div class="peak-head">
                  <span class="peak-icon" :class="c.cls"><ion-icon :icon="c.icon" /></span>
                  <span class="eyebrow">{{ c.title }}</span>
                </div>
                <template v-if="c.value !== null">
                  <div class="peak-main">
                    <span class="peak-value" :class="c.cls">{{ fmt(c.value) }}</span>
                    <span class="peak-unit">kWh</span>
                  </div>
                  <p class="peak-time">{{ c.note }}</p>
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
              <ion-datetime presentation="date" :value="selectedDate || undefined" @ionChange="onDateChange" />
            </ion-popover>
          </div>
          <ion-button fill="clear" :disabled="!selectedDate" @click="selectedDate = ''">Clear</ion-button>
        </div>

        <div class="view-row">
          <!-- Generation / consumption filter -->
          <ion-segment
            class="metric-segment"
            :value="metric"
            @ionChange="onMetricChange"
          >
            <ion-segment-button v-for="m in metricOptions" :key="m.value" :value="m.value">
              <ion-label>{{ m.label }}</ion-label>
            </ion-segment-button>
          </ion-segment>

          <button id="view-trigger" class="view-trigger" type="button" aria-label="Change view" title="Change view">
            <ion-icon :icon="currentView.icon" />
          </button>
          <ion-popover trigger="view-trigger" trigger-action="click" class="view-popover" alignment="end">
            <div class="view-menu">
              <button
                v-for="o in viewOptions" :key="o.value" type="button" class="view-option"
                :class="{ active: view === o.value }" @click="setView(o.value)"
              >
                <ion-icon :icon="o.icon" />
                <span>{{ o.label }}</span>
              </button>
            </div>
          </ion-popover>
        </div>
      </div>

      <!-- Data card -->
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
            <ion-button v-if="selectedDate" size="small" fill="outline" @click="selectedDate = ''">
              Show all dates
            </ion-button>
          </div>

          <div v-else-if="view === 'table'" class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Hour</th>
                  <th v-for="c in visibleCols" :key="c.key">{{ c.label }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(p, i) in filtered" :key="p.label ?? i">
                  <td>{{ p.label }}</td>
                  <td
                    v-for="c in visibleCols" :key="c.key"
                    :class="{ [`is-peak ${c.cls}`]: p.label === c.peak?.label }"
                  >
                    {{ fmt(p[c.key]) }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div v-else class="chart-scroll">
            <div class="chart-wrap" :style="{ width: `max(100%, ${filtered.length * 40}px)` }">
              <Line :data="chartData" :options="chartOptions" />
            </div>
          </div>
        </ion-card-content>
      </ion-card>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import {
  IonPage, IonContent, IonCard, IonCardContent, IonGrid, IonRow, IonCol, IonButton,
  IonSpinner, IonIcon, IonPopover, IonDatetime, IonSegment, IonSegmentButton, IonLabel,
  popoverController,
} from '@ionic/vue';
import {
  calendarOutline, calendarClearOutline, chevronExpandOutline,
  gridOutline, trendingUpOutline, sunnyOutline, flashOutline, sparklesOutline,
} from 'ionicons/icons';
import { useRouter } from 'vue-router';
import {
  Chart as ChartJS, Tooltip, Legend, LineElement,
  CategoryScale, LinearScale, PointElement, Filler,
} from 'chart.js';
import ChartDataLabels from 'chartjs-plugin-datalabels';
import { Line } from 'vue-chartjs';
import MainHeader from '@/components/MainHeader.vue';
import { getCssVar } from '@/utils/theme';
import { useAuth } from '@/composables/useAuth';
import { useEnergyHistory } from '@/composables/useEnergyHistory';

ChartJS.register(
  Tooltip, Legend, LineElement, CategoryScale, LinearScale, PointElement, Filler, ChartDataLabels,
);

const router = useRouter();
const { user } = useAuth();
const {
  loading, error, selectedDate, filtered, peakGeneration, peakConsumption, loadHistory,
} = useEnergyHistory();

onMounted(() => loadHistory(user.value?.household_id || ''));

const fmt = (n: number) => Number(n).toFixed(2);

// Mean of all hourly values currently shown (respects the date filter)
function avg(k: 'generation' | 'consumption') {
  const v = filtered.value.map(p => Number(p[k]));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

// Generation / consumption config shared by cards, table and chart
const cols = computed(() => [
  {
    key: 'generation' as const, name: 'generation', label: 'Generation', cls: 'gen',
    icon: sunnyOutline, peak: peakGeneration.value,
    color: getCssVar('--ion-color-primary', '#497d00'),
  },
  {
    key: 'consumption' as const, name: 'consumption', label: 'Consumption', cls: 'con',
    icon: flashOutline, peak: peakConsumption.value,
    color: getCssVar('--ion-color-warning', '#e0902b'),
  },
]);

// Metric filter: all / generation / consumption
type Metric = 'all' | 'generation' | 'consumption';
const metric = ref<Metric>('all');
const metricOptions: { value: Metric; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'generation', label: 'Generation' },
  { value: 'consumption', label: 'Consumption' },
];

function onMetricChange(ev: CustomEvent) {
  const v = ev.detail.value as Metric | undefined;
  if (v) metric.value = v;
}

// Columns shown in the cards, table and chart after applying the metric filter
const visibleCols = computed(() =>
  metric.value === 'all' ? cols.value : cols.value.filter(c => c.key === metric.value),
);

// Summary cards: averages first, then peaks (only for the selected metric)
const cards = computed(() => [
  ...visibleCols.value.map(c => ({
    id: `avg-${c.key}`,
    title: `Avg ${c.name}`,
    cls: c.cls,
    icon: c.icon,
    value: avg(c.key),
    note: selectedDate.value ? displayDate.value : `Across All time`,
  })),
  ...visibleCols.value.map(c => ({
    id: `peak-${c.key}`,
    title: `Peak ${c.name}`,
    cls: c.cls,
    icon: c.icon,
    value: c.peak ? Number(c.peak[c.key]) : null,
    note: c.peak?.label ?? '',
  })),
]);

// View switcher
const view = ref<'table' | 'chart'>('table');
const viewOptions = [
  { value: 'table' as const, label: 'View as table', icon: gridOutline },
  { value: 'chart' as const, label: 'View as line chart', icon: trendingUpOutline },
];
const currentView = computed(() => viewOptions.find(o => o.value === view.value)!);

async function setView(v: 'table' | 'chart') {
  view.value = v;
  await popoverController.dismiss();
}

// Date picker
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

// Chart helpers
function withAlpha(color: string, a: number) {
  const m = /^#([0-9a-f]{6})$/i.exec(color.trim());
  if (!m) return color;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

const gradientFill = (color: string) => ({ chart }: any) => {
  const { ctx, chartArea } = chart;
  if (!chartArea) return undefined;
  const g = ctx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
  g.addColorStop(0, withAlpha(color, 0.28));
  g.addColorStop(1, withAlpha(color, 0.02));
  return g;
};

// X-axis time label. Falls back to the reading's own label if hourStart isn't a valid date
function timeLabel(p: any) {
  const d = new Date(p.hourStart);
  if (!isNaN(d.getTime())) {
    return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  }
  return String(p.label ?? '').split(', ').pop() ?? '';
}

const chartData = computed(() => ({
  labels: filtered.value.map(p => (selectedDate.value ? timeLabel(p) : p.label)),
  datasets: visibleCols.value.map(c => ({
    label: c.label,
    data: filtered.value.map(p => p[c.key]),
    borderColor: c.color,
    backgroundColor: gradientFill(c.color),
    fill: true,
    borderWidth: 2.5,
    tension: 0.35,
    pointRadius: 3,            // always show dots
    pointHoverRadius: 6,
    pointBackgroundColor: c.color,
    pointBorderColor: c.color,
  })),
}));

const chartOptions = computed(() => {
  const medium = getCssVar('--ion-color-medium', '#737373');
  const border = getCssVar('--ion-border-color', '#e5e5e5');
  const text = getCssVar('--ion-text-color', '#1a1a1a');
  const card = getCssVar('--ion-card-background', '#ffffff');

  return {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index' as const, intersect: false },
    plugins: {
      legend: {
        position: 'top' as const,
        align: 'end' as const,
        labels: { color: text, usePointStyle: true, pointStyle: 'line', boxWidth: 24, padding: 14 },
      },
      datalabels: {
        // value labels above every dot; 'auto' only hides a label if it would overlap another
        display: 'auto' as const,
        color: (ctx: any) => ctx.dataset.borderColor,
        anchor: 'end' as const,
        align: 'top' as const,
        offset: 4,
        clamp: true,
        font: { size: 10, weight: 'bold' as const },
        formatter: fmt,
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
          label: (c: any) => ` ${c.dataset.label}: ${fmt(c.parsed.y)} kWh`,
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
        ticks: { color: medium, maxTicksLimit: 5, callback: (v: any) => fmt(Number(v)) },
        title: { display: true, text: 'kWh', color: medium, font: { size: 11 } },
      },
    },
  };
});
</script>

<style scoped>
.gen { --c: var(--ion-color-primary); }
.con { --c: var(--ion-color-warning, #e0902b); }

.top-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 10px; }
.page-sub { margin: 0 4px; font-size: 13px; color: var(--ion-color-medium); }

/* Summary cards */
.peak-grid { --ion-grid-column-padding: 5px; padding: 0; }
.peak-card, .data-card {
  margin: 0;
  border-radius: 14px;
  box-shadow: none;
  border: 1px solid var(--ion-border-color, #e5e5e5);
}
.data-card { margin: 12px 4px; }
.peak-head { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; }
.peak-icon {
  display: inline-flex; align-items: center; justify-content: center;
  width: 26px; height: 26px; border-radius: 8px; font-size: 15px;
  color: var(--c);
  background: color-mix(in srgb, var(--c) 14%, transparent);
}
.eyebrow { font-size: 12px; font-weight: 500; color: var(--ion-color-medium); }
.peak-main { display: flex; align-items: baseline; gap: 4px; }
.peak-value {
  font-size: 30px; font-weight: 700; line-height: 1;
  font-variant-numeric: tabular-nums; color: var(--c);
}
.peak-unit, .peak-time { font-size: 12px; color: var(--ion-color-medium); }
.peak-time { margin: 8px 0 0; }

/* Controls */
.controls { margin: 8px 4px 4px; }
.filter-row { display: flex; align-items: flex-end; gap: 8px; margin-bottom: 12px; }
.date-field { flex: 1; display: flex; flex-direction: column; gap: 6px; }
.date-label { font-size: 13px; font-weight: 500; color: var(--ion-text-color); }
.date-trigger {
  display: flex; align-items: center; gap: 8px; width: 100%; padding: 10px 12px;
  background: var(--ion-card-background, #fff); color: var(--ion-text-color);
  border: 1px solid var(--ion-border-color, #e5e5e5); border-radius: 10px;
  font-size: 14px; text-align: left;
}
.date-trigger:focus-visible, .date-trigger:active {
  border-color: var(--ion-color-primary);
  outline: 2px solid color-mix(in srgb, var(--ion-color-primary) 25%, transparent);
}
.date-trigger span { flex: 1; }
.date-trigger .placeholder { color: var(--ion-color-medium); }
.date-icon, .date-chevron { font-size: 16px; color: var(--ion-color-medium); }

.view-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.metric-segment { flex: 1; min-height: 38px; --background: transparent; }
.metric-segment ion-segment-button {
  min-height: 34px; font-size: 13px; text-transform: none;
  --color-checked: var(--ion-color-primary);
  --indicator-color: color-mix(in srgb, var(--ion-color-primary) 14%, transparent);
}
.view-trigger {
  display: inline-flex; align-items: center; justify-content: center;
  width: 38px; height: 38px; font-size: 18px; flex-shrink: 0;
  background: var(--ion-card-background, #fff); color: var(--ion-color-primary);
  border: 1px solid var(--ion-color-primary); border-radius: 8px;
}
.view-trigger:focus-visible {
  outline: 2px solid color-mix(in srgb, var(--ion-color-primary) 30%, transparent);
}

/* Forecast button tooltip */
.forecast-btn { position: relative; }
.forecast-btn::after {
  content: attr(data-tooltip);
  position: absolute;
  top: calc(100% + 8px);
  right: 0;
  padding: 6px 10px;
  border-radius: 6px;
  background: var(--ion-text-color, #1a1a1a);
  color: var(--ion-background-color, #fff);
  font-size: 12px;
  white-space: nowrap;
  pointer-events: none;
  opacity: 0;
  transform: translateY(-4px);
  transition: opacity 0.15s, transform 0.15s;
  z-index: 10;
}
@media (hover: hover) {
  .forecast-btn:hover::after,
  .forecast-btn:focus-visible::after {
    opacity: 1;
    transform: translateY(0);
  }
}

/* Data card */
.chart-wrap { height: 300px; }
.chart-scroll { overflow-x: auto; overscroll-behavior-x: contain; -webkit-overflow-scrolling: touch; }
.center { display: flex; justify-content: center; padding: 24px 0; }
.empty {
  display: flex; flex-direction: column; align-items: center;
  text-align: center; gap: 6px; padding: 28px 12px;
}
.empty-icon { font-size: 36px; color: var(--ion-color-medium); opacity: 0.7; }
.empty-title { margin: 4px 0 0; font-size: 15px; font-weight: 600; color: var(--ion-text-color); }
.empty-text { margin: 0 0 8px; max-width: 280px; font-size: 13px; line-height: 1.4; color: var(--ion-color-medium); }
.muted { color: var(--ion-color-medium); margin: 0; text-align: center; padding: 16px 0; }

/* Transparent scrollbars (table + chart) */
.table-wrap,
.chart-scroll {
  scrollbar-width: thin; /* Firefox */
  scrollbar-color: color-mix(in srgb, var(--ion-color-medium) 40%, transparent) transparent;
}
.table-wrap::-webkit-scrollbar,
.chart-scroll::-webkit-scrollbar {
  width: 6px;
  height: 6px;
  background: transparent;
}
.table-wrap::-webkit-scrollbar-track,
.chart-scroll::-webkit-scrollbar-track,
.table-wrap::-webkit-scrollbar-corner,
.chart-scroll::-webkit-scrollbar-corner {
  background: transparent;
}
.table-wrap::-webkit-scrollbar-thumb,
.chart-scroll::-webkit-scrollbar-thumb {
  background: color-mix(in srgb, var(--ion-color-medium) 40%, transparent);
  border-radius: 999px;
}

/* Table */
.table-wrap { max-height: 380px; overflow: auto; overscroll-behavior: contain; -webkit-overflow-scrolling: touch; }
table { width: 100%; border-collapse: collapse; font-size: 13px; font-variant-numeric: tabular-nums; }
thead th {
  position: sticky; top: 0; z-index: 1; background: var(--ion-card-background, #fff);
  font-size: 12px; font-weight: 600; color: var(--ion-color-medium);
  border-bottom: 1px solid var(--ion-border-color, #e5e5e5);
}
th, td { padding: 10px 8px; text-align: right; }
th:first-child, td:first-child { text-align: left; white-space: nowrap; }
tbody tr + tr td {
  border-top: 1px solid color-mix(in srgb, var(--ion-border-color, #e5e5e5) 60%, transparent);
}
td.is-peak { font-weight: 700; color: var(--c); }
.unit-note { margin: 10px 0 0; font-size: 11px; color: var(--ion-color-medium); }
</style>

<!-- Popovers render outside the page, so they need global styles -->
<style>
.date-popover { --width: 320px; --border-radius: 12px; }
.date-popover ion-datetime { --background: transparent; }
.view-popover { --width: 210px; --border-radius: 10px; }
.view-menu { padding: 6px; }
.view-option {
  display: flex; align-items: center; gap: 10px; width: 100%; padding: 11px 12px;
  background: transparent; border: 0; border-radius: 8px;
  font-size: 14px; text-align: left; cursor: pointer; color: var(--ion-text-color);
}
.view-option ion-icon { font-size: 16px; color: var(--ion-color-medium); }
.view-option.active { background: var(--ion-color-primary); color: #fff; font-weight: 600; }
.view-option.active ion-icon { color: #fff; }
</style>