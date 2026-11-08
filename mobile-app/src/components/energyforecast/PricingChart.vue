
<template>
  <ion-card class="pricing-card">
    <ion-card-content>
      <h2>Community price forecast</h2>
      <p class="subtitle">Energy balance · {{ periodSubtitle }}</p>

      <div v-if="summaryCards.length" class="summary-grid">
        <div v-for="c in summaryCards" :key="c.label" :class="c.cls">
          <small>{{ c.label }}</small>
          <strong>{{ formatPrice(c.hour.price) }}/kWh</strong>
          <small>Time · {{ hourLabel(c.hour.time) }}</small>
        </div>
      </div>

      <div class="period-tabs">
        <button
          v-for="p in periodOptions"
          :key="p.value"
          :class="{ active: pricingPeriod === p.value }"
          :disabled="pricingLoading"
          @click="selectPeriod(p.value)"
        >
          {{ p.label }}
        </button>
      </div>

      <p v-if="pricingLoading && !hasForecast">Loading forecast...</p>

      <div v-else-if="notReady" class="status">
        <strong>Your {{ activePeriodLabel }} forecast isn't ready yet</strong>
        <p>We're collecting the data needed for your forecast.</p>
        <ion-progress-bar :value="notReady.percent / 100" />
        <small>
          {{ formatHours(notReady.collected) }} of
          {{ formatHours(notReady.required) }} collected
        </small>
      </div>

      <p v-else-if="pricingError && !hasForecast" class="error">
        {{ pricingError }}
      </p>

      <template v-else-if="hasForecast">
        <p v-if="pricingError" class="error">{{ pricingError }}</p>

        <div class="chart-scroll">
          <div class="chart-inner" :style="{ minWidth: chartMinWidth }">
            <Chart
              :key="chartKey"
              type="bar"
              :data="chartData"
              :options="chartOptions"
            />
          </div>
        </div>

        <p v-if="scrollable" class="hint">Swipe to see all days →</p>

        <div class="legend">
          <span><i class="legend-color surplus"></i>Energy surplus</span>
          <span><i class="legend-color deficit"></i>Energy deficit</span>
          <span v-if="showPrice">
            <i class="legend-line price"></i>Estimated price (AED/kWh)
          </span>
        </div>
      </template>
    </ion-card-content>
  </ion-card>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { IonCard, IonCardContent, IonProgressBar } from '@ionic/vue'
import { Chart as ChartJS, registerables } from 'chart.js'
import ChartDataLabels from 'chartjs-plugin-datalabels'
import { Chart } from 'vue-chartjs'
import { useAuth } from '@/composables/useAuth'
import { useCommunityForecast } from '@/composables/useCommunityForecast'
import { getForecast, NotEnoughDataError } from '@/services/forcastApi'
import type { ForecastPeriod } from '@/services/forcastApi'
import { calculateFinalPrice, formatPrice } from '@/utils/pricing'
import { getCssVar } from '@/utils/theme'

ChartJS.register(...registerables, ChartDataLabels)

const { user, init } = useAuth()
const { forecast, loadCommunityForecast } = useCommunityForecast()

const pricingPeriod = ref<ForecastPeriod>('today')
const householdForecast = ref<any[]>([])
const pricingLoading = ref(false)
const pricingError = ref('')
const chartKey = ref(0)
const waitingForData = ref<{ collected: number; required: number } | null>(null)

const periodOptions: { value: ForecastPeriod; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: '7days', label: '7 days' },
  { value: '14days', label: '14 days' },
  { value: '30days', label: '30 days' }
]

const periodSubtitle = computed(
  () => periodOptions.find(p => p.value === pricingPeriod.value)?.label ?? ''
)
const activePeriodLabel = computed(() => periodSubtitle.value.toLowerCase())
const hourKey = (t: string) => Math.floor(new Date(t).getTime() / 3600000)
const hourLabel = (t: string) =>
  new Date(t).toLocaleTimeString('en-US', { hour: 'numeric' })
const formatHours = (h: number) =>
  h >= 48 ? `${Math.round(h / 24)} days` : `${Math.round(h)} hr`

const selectPeriod = (p: ForecastPeriod) => {
  if (p !== pricingPeriod.value) void loadPricingForecast(p)
}

async function loadPricingForecast(period: ForecastPeriod) {
  const id = user.value?.household_id
  if (!id || pricingLoading.value) return

  pricingLoading.value = true
  pricingError.value = ''

  if (period !== pricingPeriod.value) {
    householdForecast.value = []
    waitingForData.value = null
  }

  pricingPeriod.value = period

  try {
    const records = await getForecast(id, period)
    waitingForData.value = null
    householdForecast.value = records
      .filter((r: any) => r.is_actual !== true)
      .sort((a: any, b: any) => +new Date(a.time) - +new Date(b.time))
    chartKey.value++
  } catch (e) {
    householdForecast.value = []

    if (e instanceof NotEnoughDataError) {
      waitingForData.value = {
        collected: e.hoursCollected,
        required: e.hoursRequired
      }
    } else {
      console.error(e)
      pricingError.value = 'Unable to load this forecast. Please try again.'
    }
  } finally {
    pricingLoading.value = false
  }
}

onMounted(async () => {
  await init()
  void loadCommunityForecast()
  await loadPricingForecast('today')
})

const pricingHours = computed(() => householdForecast.value.map(h => ({
  ...h,
  energy_balance: Number(
    h.energy_balance ??
    (Number(h.predicted_generation ?? 0) - Number(h.predicted_consumption ?? 0))
  )
})))

const hasForecast = computed(() => pricingHours.value.length > 0)

const pricedHours = computed(() => householdForecast.value.map(h => {
  const match = forecast.value.find(f => hourKey(f.time) === hourKey(h.time))
  const net =
    Number(h.predicted_generation ?? 0) -
    Number(h.predicted_consumption ?? 0)

  return { ...h, price: calculateFinalPrice(match?.price ?? 0.25, net) }
}))

const summaryCards = computed(() => {
  const a = pricedHours.value
  if (!a.length) return []

  const low = a.reduce((x, y) => x.price < y.price ? x : y)
  const high = a.reduce((x, y) => x.price > y.price ? x : y)

  return [
    { label: 'Next hour', hour: a[0], cls: '' },
    { label: 'Lowest price', hour: low, cls: 'cheapest' },
    { label: 'Highest price', hour: high, cls: 'peak' }
  ]
})

const showPrice = computed(
  () => pricingPeriod.value === 'today' && pricedHours.value.length > 0
)

const priceByBar = computed(() => {
  const prices = new Map(pricedHours.value.map(h => [hourKey(h.time), h.price]))
  return pricingHours.value.map(h => prices.get(hourKey(h.time)) ?? null)
})

const priceRange = computed(() => {
  const a = priceByBar.value.filter((v): v is number => v !== null)
  if (!a.length) return { min: 0, max: 1 }

  const lo = Math.min(...a)
  const hi = Math.max(...a)
  const pad = Math.max((hi - lo) * 0.6, hi * 0.02, 0.005)

  return { min: Math.max(0, lo - pad), max: hi + pad }
})

const notReady = computed(() => {
  if (pricingPeriod.value === 'today') return null

  const h = pricingHours.value[0]
  const data = waitingForData.value ?? (
    h?.forecast_stage === 'initial'
      ? {
          collected: Number(h.hours_collected ?? 0),
          required: Number(h.hours_required ?? 0)
        }
      : null
  )

  if (!data) return null

  return {
    ...data,
    percent: data.required > 0
      ? Math.min(100, data.collected / data.required * 100)
      : 0
  }
})

const periodLabel = (t: string) => {
  const d = new Date(t)
  if (pricingPeriod.value === 'today') return hourLabel(t)

  const day = d.toLocaleDateString('en-US', { weekday: 'short' })
  return pricingPeriod.value === '7days'
    ? day
    : [day, String(d.getDate())]
}

const scrollable = computed(() => pricingHours.value.length > 8)
const chartMinWidth = computed(
  () => scrollable.value ? `${pricingHours.value.length * 48}px` : '100%'
)
const balanceLabel = (v: number) =>
  `${v > 0 ? '+' : ''}${Number(v ?? 0).toFixed(3)}`

const chartData = computed<any>(() => {
  const primary = getCssVar('--ion-color-primary', '#497d00')
  const danger = getCssVar('--ion-color-danger', '#e7000b')
  const warning = getCssVar('--ion-color-warning', '#f59e0b')

  return {
    labels: pricingHours.value.map(h => periodLabel(h.time)),
    datasets: [
      {
        type: 'bar' as const,
        label: 'Net Power (kWh)',
        data: pricingHours.value.map(h => h.energy_balance),
        backgroundColor: pricingHours.value.map(
          h => h.energy_balance >= 0 ? primary : danger
        ),
        borderRadius: 4,
        maxBarThickness: 24,
        yAxisID: 'y',
        order: 2
      },
      ...(showPrice.value ? [{
        type: 'line' as const,
        label: 'Estimated price (AED)',
        data: priceByBar.value,
        yAxisID: 'y1',
        borderColor: warning,
        backgroundColor: warning,
        pointRadius: 4,
        tension: 0.35,
        spanGaps: false,
        datalabels: { display: false },
        order: 1
      }] : [])
    ]
  }
})

const chartOptions = computed<any>(() => {
  const medium = getCssVar('--ion-color-medium', '#737373')
  const border = getCssVar('--ion-border-color', '#e5e5e5')
  const warning = getCssVar('--ion-color-warning', '#f59e0b')
  const blackTicks = { color: '#000000', font: { size: 10 } }

  return {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          label: (c: any) => c.dataset.yAxisID === 'y1'
            ? `Price: ${Number(c.parsed.y).toFixed(3)} AED/kWh`
            : `Balance: ${balanceLabel(pricingHours.value[c.dataIndex]?.energy_balance)} kWh`
        }
      },
      datalabels: {
        display: true,
        anchor: 'end',
        align: 'end',
        clamp: true,
        color: '#000000',
        font: {
          size: pricingHours.value.length > 14 ? 7 : 9,
          weight: 600
        },
        formatter: (_: number, c: any) =>
          balanceLabel(pricingHours.value[c.dataIndex]?.energy_balance)
      }
    },
    scales: {
      x: {
        grid: { display: false },
        ticks: { color: '#000000', maxRotation: 0, autoSkip: false }
      },
      y: {
        beginAtZero: true,
        grace: '15%',
        grid: {
          color: (c: any) => c.tick.value === 0 ? medium : border
        },
        ticks: { ...blackTicks, maxTicksLimit: 5 },
        title: { display: true, text: 'kWh', color: '#000000' }
      },
      ...(showPrice.value ? {
        y1: {
          position: 'right',
          min: priceRange.value.min,
          max: priceRange.value.max,
          grid: { drawOnChartArea: false },
          ticks: {
            ...blackTicks,
            maxTicksLimit: 5,
            callback: (v: number) => Number(v).toFixed(3)
          },
          title: { display: true, text: 'AED/kWh', color: '#000000' }
        }
      } : {})
    }
  }
})
</script>

<style scoped>
.pricing-card { margin: 0; border-radius: 16px; }
h2 { margin: 0; font-size: 20px; }
.subtitle, .hint { color: var(--ion-color-medium); font-size: 12px; }

.summary-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  margin-top: 18px;
}
.summary-grid > div {
  min-width: 0;
  padding: 10px;
  border: 1px solid var(--ion-border-color);
  border-radius: 12px;
  overflow-wrap: anywhere;
}
.summary-grid small {
  display: block;
  font-size: 11px;
  color: var(--ion-color-medium);
}
.summary-grid strong {
  display: block;
  margin: 7px 0;
  font-size: clamp(14px, 2.5vw, 22px);
}
.cheapest { background: rgba(var(--ion-color-primary-rgb), .08); }
.peak { background: rgba(var(--ion-color-danger-rgb), .06); }

.period-tabs, .legend {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  margin: 16px 0;
}
.period-tabs button {
  flex: 1;
  padding: 10px 3px;
  border: 0;
  border-radius: 24px;
  background: transparent;
  color: var(--ion-color-medium);
  font-weight: 700;
}
.period-tabs button.active {
  background: var(--ion-color-primary);
  color: white;
}

.status { padding: 24px 10px; text-align: center; }
.status p { font-size: 13px; }
.error { color: var(--ion-color-danger); }
.chart-scroll { width: 100%; overflow-x: auto; }
.chart-inner { position: relative; height: 260px; }

.legend {
  align-items: center;
  font-size: 11px;
  color: var(--ion-color-medium);
}

.legend span {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.legend-color {
  display: inline-block;
  width: 10px;
  height: 10px;
  border-radius: 2px;
}

.surplus { background: var(--ion-color-primary); }
.deficit { background: var(--ion-color-danger); }

.legend-line {
  display: inline-block;
  width: 20px;
  border-top: 3px solid var(--ion-color-warning, #f59e0b);
}

.hint { text-align: right; }

@media (min-width: 768px) {
  .chart-inner { height: 320px; }
}
@media (max-width: 420px) {
  .summary-grid { gap: 5px; }
  .summary-grid > div { padding: 7px 5px; }
  .summary-grid small { font-size: 9px; }
  .summary-grid strong { font-size: 13px; }
}
</style>
