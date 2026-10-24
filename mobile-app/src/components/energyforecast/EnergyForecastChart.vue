<template>
  <ion-card v-if="hasForecast">
    <ion-card-content>
      <div class="period-tabs" role="tablist" aria-label="Forecast period">
        <button
          v-for="option in periodOptions"
          :key="option.value"
          type="button"
          role="tab"
          class="period-tab"
          :class="{ active: period === option.value }"
          :aria-selected="period === option.value"
          @click="selectPeriod(option.value)"
        >
          {{ option.label }}
        </button>
      </div>

      <div v-if="isInitial" class="initial-banner" role="status">
      <strong>Initial forecast</strong>
       <span>{{ initialMessage }}</span>
      </div>

      <div class="chart-scroll">
        <div class="chart-inner" :style="{ minWidth: chartMinWidth }">
          <Bar :key="chartKey" :data="chartData" :options="chartOptions" />
        </div>
      </div>

      <p v-if="scrollable" class="scroll-hint">Swipe to see all days →</p>

      <div class="legend">
        <span class="legend-item">
          <span class="dot dot-primary" /> Surplus
        </span>
        <span class="legend-item">
          <span class="dot dot-danger" /> Deficit
        </span>
      </div>
    </ion-card-content>
  </ion-card>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue';
import { IonCard, IonCardContent } from '@ionic/vue';

import {
  Chart as ChartJS,
  Title,
  Tooltip,
  Legend,
  BarElement,
  CategoryScale,
  LinearScale
} from 'chart.js';

import ChartDataLabels from 'chartjs-plugin-datalabels';
import { Bar } from 'vue-chartjs';
import { getCssVar } from '@/utils/theme';
import { useEnergyForecast } from '@/composables/useEnergyForecast';
import type { ForecastPeriod } from '@/services/forcastApi';

const { hours, chartKey, hasForecast, period, loading, changePeriod } =
  useEnergyForecast();

const periodOptions: { value: ForecastPeriod; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: '7days', label: '7 days' },
  { value: '14days', label: '14 days' },
  { value: '30days', label: '30 days' }
];

// changePeriod() sets `period`, fetches that range and rebuilds `hours`,
// then bumps `chartKey` so the chart redraws.
function selectPeriod(value: ForecastPeriod) {
  if (loading.value || period.value === value) {
    return;
  }
  void changePeriod(value);
}

// Start on "Today" by default
onMounted(() => {
  if (period.value !== 'today') {
    void changePeriod('today');
  }
});

ChartJS.register(
  Title,
  Tooltip,
  Legend,
  BarElement,
  CategoryScale,
  LinearScale,
  ChartDataLabels
);

// Format to 3 decimals: +1.088 / -0.452 / 0.000
function formatBalance(value: number | null | undefined): string {
  const n = Number(value ?? 0);
  const fixed = n.toFixed(3);
  return n > 0 ? `+${fixed}` : fixed;
}

// Today: "3 PM" | 7 days: "Mon" | 14/30 days: "Mon" with the date number below
function hourLabel(time: string): string | string[] {
  const date = new Date(time);

  if (period.value === 'today') {
    return date.toLocaleTimeString('en-US', { hour: 'numeric' });
  }

  const weekday = date.toLocaleDateString('en-US', { weekday: 'short' });

  if (period.value === '7days') {
    return weekday;
  }

  return [weekday, String(date.getDate())];
}

// The backend marks 7/14/30 day forecasts as "initial" until there is
// enough history. Every row carries the same stage, so read the first one.
const firstRow = computed(() => hours.value[0] as any);

const isInitial = computed(
  () =>
    period.value !== 'today' &&
    firstRow.value?.forecast_stage === 'initial'
);

function formatHours(h: number): string {
  return h >= 48 ? `${Math.round(h / 24)} days` : `${Math.round(h)} hr`;
}

const initialMessage = computed(() => {
  const row = firstRow.value;
  if (!row) return '';
  return `Based on ${formatHours(row.hours_collected ?? 0)} of data. A full forecast needs ${formatHours(row.hours_required ?? 0)}.`;
});

// Each bar gets a fixed slot. Few bars fill the card; many bars scroll sideways.
// Wide enough for three-decimal labels such as "+1.088".
const BAR_SLOT_PX = 48;

const scrollable = computed(() => hours.value.length > 8);

const chartMinWidth = computed(() =>
  scrollable.value ? `${hours.value.length * BAR_SLOT_PX}px` : '100%'
);

const chartData = computed(() => {
  const primary = getCssVar('--ion-color-primary', '#497d00');
  const danger = getCssVar('--ion-color-danger', '#e7000b');

  return {
    labels: hours.value.map(hour => hourLabel(hour.time)),

    datasets: [
      {
        label: 'Net Power (kWh)',
        data: hours.value.map(hour => hour.energy_balance),
        backgroundColor: hours.value.map(hour =>
          hour.energy_balance >= 0 ? primary : danger
        ),
        borderRadius: 4,
        maxBarThickness: 24,
        categoryPercentage: 0.9,
        barPercentage: 0.85
      }
    ]
  };
});

const chartOptions = computed(() => {
  const medium = getCssVar('--ion-color-medium', '#737373');
  const text = getCssVar('--ion-text-color', '#0a0a0a');
  const cardBg = getCssVar('--ion-card-background', '#ffffff');
  const border = getCssVar('--ion-border-color', '#e5e5e5');

  return {
    responsive: true,
    maintainAspectRatio: false,

    animation: {
      duration: 400,
      easing: 'easeOutQuart' as const
    },

    layout: {
      padding: {
        top: 20,
        right: 8
      }
    },

    plugins: {
      legend: {
        display: false
      },

      tooltip: {
        backgroundColor: cardBg,
        borderColor: border,
        borderWidth: 1,
        titleColor: medium,
        bodyColor: text,
        padding: 8,

        callbacks: {
          title: (items: any[]) => {
            const time = hours.value[items[0]?.dataIndex]?.time;

            if (!time) {
              return '';
            }

            const date = new Date(time);

            return period.value === 'today'
              ? date.toLocaleTimeString('en-US', { hour: 'numeric' })
              : date.toLocaleDateString('en-US', {
                  weekday: 'long',
                  month: 'short',
                  day: 'numeric'
                });
          },

          label: (ctx: any) => {
            const raw = hours.value[ctx.dataIndex]?.energy_balance ?? 0;
            return `${formatBalance(raw)} kWh`;
          }
        }
      },

      datalabels: {
        display: true,
        anchor: 'end' as const,
        align: 'end' as const,
        offset: 2,
        clamp: true,
        clip: false,
        color: text,

        font: {
          size: hours.value.length > 14 ? 7 : 9,
          weight: 600
        },

        formatter: (_value: number, ctx: any) => {
          const raw = hours.value[ctx.dataIndex]?.energy_balance ?? 0;
          return formatBalance(raw);
        }
      }
    },

    scales: {
      x: {
        grid: {
          display: false
        },

        ticks: {
          color: medium,
          font: {
            size: 10
          },
          maxRotation: 0,
          autoSkip: false
        },

        border: {
          display: false
        }
      },

      y: {
        beginAtZero: true,
        grace: '15%',

        grid: {
          color: border
        },

        ticks: {
          color: medium,
          font: {
            size: 10
          },
          maxTicksLimit: 5,
          callback: (value: any) => String(value)
        },

        title: {
          display: true,
          text: 'kWh',
          color: medium,
          font: {
            size: 10
          }
        },

        border: {
          display: false
        }
      }
    }
  };
});
</script>

<style scoped>
.period-tabs {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-bottom: 16px;
}

.period-tab {
  flex: 1;
  min-width: 0;
  height: 44px;
  padding: 0 4px;
  border: none;
  border-radius: 999px;
  background: transparent;
  color: var(--ion-color-medium);
  font-size: 14px;
  font-weight: 700;
  white-space: nowrap;
  cursor: pointer;
  transition: background 0.2s ease, color 0.2s ease;
}

.period-tab.active {
  background: var(--ion-color-primary);
  color: var(--ion-color-primary-contrast, #fff);
}

.period-tab:focus-visible {
  outline: 2px solid var(--ion-color-primary);
  outline-offset: 2px;
}

.chart-scroll {
  width: 100%;
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
  margin-bottom: 8px;
}

.chart-inner {
  position: relative;
  /* Required by Chart.js when maintainAspectRatio is false */
  height: 220px;
}

.scroll-hint {
  margin: 0 0 8px;
  font-size: 11px;
  color: var(--ion-color-medium);
  text-align: right;
}

.legend {
  display: flex;
  gap: 16px;
}

.legend-item {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--ion-color-medium);
}

.dot {
  width: 10px;
  height: 10px;
  border-radius: 2px;
}

.dot-primary {
  background: var(--ion-color-primary);
}

.dot-danger {
  background: var(--ion-color-danger);
}

@media (min-width: 768px) {
  .chart-inner {
    height: 280px;
  }
}

.initial-banner {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-bottom: 12px;
  padding: 10px 12px;
  border-radius: 8px;
  background: rgba(var(--ion-color-warning-rgb, 255, 196, 9), 0.15);
  color: var(--ion-text-color);
  font-size: 12px;
  line-height: 1.4;
}

.initial-banner strong {
  font-size: 13px;
}
</style>