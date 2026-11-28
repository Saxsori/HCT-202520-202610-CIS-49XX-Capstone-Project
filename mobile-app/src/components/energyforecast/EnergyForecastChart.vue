
<template>
  <ion-card v-if="loaded">
    <ion-card-content>
      <div class="period-tabs">
        <button
          v-for="o in periodOptions"
          :key="o.value"
          :class="{ active: period === o.value }"
          :disabled="loading"
          @click="changePeriod(o.value)"
        >
          {{ o.label }}
        </button>
      </div>

      <div v-if="notReady" class="not-ready">
        <strong>Your {{ activeLabel }} forecast isn't ready yet</strong>
        <p>We're collecting enough energy history to prepare your forecast.</p>
        <ion-progress-bar :value="notReady.percent / 100" />
        <small>
          {{ formatHours(notReady.collected) }} of
          {{ formatHours(notReady.required) }} collected
          <span v-if="notReady.remaining > 0">
            · {{ formatHours(notReady.remaining) }} to go
          </span>
        </small>
      </div>

      <p v-else-if="loading && !rows.length" class="status">
        Loading forecast…
      </p>
      <p v-else-if="error && !rows.length" class="status danger">
        {{ error }}
      </p>

      <template v-else>
        <div ref="scrollEl" class="chart-scroll" :class="{ loading }">
          <div class="chart-inner" :style="{ minWidth: chartWidth }">
            <Line
              :key="chartKey"
              :data="chartData"
              :options="chartOptions"
              :plugins="[nowMarker]"
            />
          </div>
        </div>

        <p v-if="scrollable" class="hint">Swipe to see all days →</p>

        <div class="legend">
          <span><i class="legend-color surplus"></i>Surplus</span>
          <span><i class="legend-color deficit"></i>Deficit</span>
          <span><i class="legend-line actual"></i>Actual</span>
          <span><i class="legend-line forecast"></i>Forecast</span>
        </div>

        <p v-if="!hasActual" class="hint">
          Actual readings will appear when measured energy data is available.
        </p>
      </template>
    </ion-card-content>
  </ion-card>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch, onBeforeUnmount } from 'vue'
import { IonCard, IonCardContent, IonProgressBar } from '@ionic/vue'
import {
  Chart as ChartJS, Title, Tooltip, Legend, LineElement,
  PointElement, CategoryScale, LinearScale, Filler
} from 'chart.js'
import ChartDataLabels from 'chartjs-plugin-datalabels'
import { Line } from 'vue-chartjs'
import { getCssVar } from '@/utils/theme'
import { useEnergyForecast } from '@/composables/useEnergyForecast'
import type { ForecastPeriod } from '@/services/forcastApi'

ChartJS.register(
  Title, Tooltip, Legend, LineElement, PointElement,
  CategoryScale, LinearScale, Filler, ChartDataLabels
)

const {
  rows, notReady, loaded, chartKey, period, loading, error, changePeriod
} = useEnergyForecast()

const scrollEl = ref<HTMLElement | null>(null)
const containerWidth = ref(0)
const compact = computed(() => containerWidth.value > 0 && containerWidth.value < 480)
const slot = computed(() => (compact.value ? 40 : 44))

let ro: ResizeObserver | null = null
watch(scrollEl, el => {
  ro?.disconnect()
  if (!el) return
  containerWidth.value = el.clientWidth
  ro = new ResizeObserver(([entry]) => {
    containerWidth.value = entry.contentRect.width
  })
  ro.observe(el)
}, { flush: 'post' })
onBeforeUnmount(() => ro?.disconnect())

const periodOptions: { value: ForecastPeriod; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: '7days', label: '7 days' },
  { value: '14days', label: '14 days' },
  { value: '30days', label: '30 days' }
]

const activeLabel = computed(
  () => periodOptions.find(o => o.value === period.value)?.label.toLowerCase()
)

const ordered = computed(() =>
  [...rows.value].sort(
    (a, b) => new Date(a.time).getTime() - new Date(b.time).getTime()
  )
)

const isActual = (r: any) => r?.is_actual === true

const number = (v: unknown): number | null =>
  v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v)

const balance = (r: any) => {
  const existing = number(r.energy_balance)
  if (existing !== null) return existing

  const actual = isActual(r)
  const generation = number(actual ? r.generation : r.predicted_generation)
  const consumption = number(actual ? r.consumption : r.predicted_consumption)

  return generation !== null && consumption !== null
    ? generation - consumption
    : null
}

const values = computed(() => ordered.value.map(balance))
const total = computed(() => ordered.value.length)
const hasActual = computed(() => ordered.value.some(isActual))
const firstForecast = computed(() =>
  ordered.value.findIndex(r => !isActual(r))
)
const join = computed(() =>
  hasActual.value && firstForecast.value > 0
    ? firstForecast.value - 1
    : -1
)

const scrollable = computed(
  () => containerWidth.value > 0 && total.value * slot.value > containerWidth.value
)
const showLabels = computed(() => total.value <= 14)
const showPoints = computed(() => total.value > 0 && total.value <= 40)
const chartWidth = computed(() =>
  scrollable.value ? `${total.value * slot.value}px` : '100%'
)

const formatHours = (h: number) =>
  h >= 48 ? `${Math.round(h / 24)} days` : `${Math.round(h)} hr`

const dateLabel = (time: string) => {
  const d = new Date(time)
  return period.value === 'today'
    ? d.toLocaleTimeString('en-US', { hour: 'numeric' })
    : [d.toLocaleDateString('en-US', { weekday: 'short' }), d.getDate()]
}

const nowMarker = {
  id: 'nowMarker',
  afterDatasetsDraw(chart: any) {
    if (join.value < 0 || firstForecast.value >= total.value) return

    const { ctx, chartArea, scales } = chart
    const x = (
      scales.x.getPixelForValue(join.value) +
      scales.x.getPixelForValue(firstForecast.value)
    ) / 2

    ctx.save()
    ctx.setLineDash([4, 4])
    ctx.strokeStyle = getCssVar('--ion-color-medium', '#737373')
    ctx.beginPath()
    ctx.moveTo(x, chartArea.top)
    ctx.lineTo(x, chartArea.bottom)
    ctx.stroke()

    ctx.setLineDash([])
    ctx.fillStyle = ctx.strokeStyle
    ctx.font = '10px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('Now', x, chartArea.top - 6)
    ctx.restore()
  }
}

const chartData = computed(() => {
  const primary = getCssVar('--ion-color-primary', '#497d00')
  const danger = getCssVar('--ion-color-danger', '#e7000b')
  const bg = getCssVar('--ion-card-background', '#fff')
  const colors = values.value.map(v =>
    v === null || v >= 0 ? primary : danger
  )

  const dataset = (label: string, forecast: boolean) => ({
    label,
    data: ordered.value.map((r, i) =>
      forecast
        ? (!isActual(r) || i === join.value ? values.value[i] : null)
        : (isActual(r) ? values.value[i] : null)
    ),
    tension: 0.25,
    borderWidth: 2,
    borderDash: forecast ? [6, 5] : [],
    borderColor: primary,
    pointBorderColor: colors,
    pointBackgroundColor: forecast ? bg : colors,
    pointRadius: (ctx: any) =>
      showPoints.value && (!forecast || ctx.dataIndex !== join.value) ? 3 : 0,
      pointHoverRadius: 5,
    fill: forecast ?{
      target: 'origin',
      above: `${primary}33`,
      below: `${danger}33`
    } : false,
    segment: {
      borderColor: (ctx: any) =>
        (ctx.p0.parsed.y + ctx.p1.parsed.y) / 2 >= 0 ? primary : danger
    },
    spanGaps: false
  })

  return {
    labels: ordered.value.map(r => dateLabel(r.time)),
    datasets: [dataset('Actual', false), dataset('Forecast', true)]
  }
})

const chartOptions = computed(() => {
  const medium = getCssVar('--ion-color-medium', '#737373')
  const text = getCssVar('--ion-text-color', '#111')
  const border = getCssVar('--ion-border-color', '#e5e5e5')

  return {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index' as const, intersect: false },
    layout: { padding: { top: 20, right: 8 } },
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          title: (items: any[]) => {
            const r = ordered.value[items[0]?.dataIndex]
            return r
              ? `${new Date(r.time).toLocaleString()} (${isActual(r) ? 'actual' : 'forecast'})`
              : ''
          },
          label: (ctx: any) =>
            `${ctx.raw > 0 ? '+' : ''}${Number(ctx.raw).toFixed(2)} kWh`
        }
      },
      datalabels: {
        display: (ctx: any) =>
          showLabels.value &&
          ctx.raw !== null &&
          !(ctx.datasetIndex === 1 && ctx.dataIndex === join.value),
        anchor: 'end' as const,
        align: (ctx: any) => ctx.raw >= 0 ? 'top' : 'bottom',
        color: text,
        font: { size: 9, weight: 600 },
        formatter: (v: number | null) =>
          v === null ? '' : `${v > 0 ? '+' : ''}${v.toFixed(2)}`
      }
    },
    scales: {
      x: {
        grid: { display: false },
        ticks: {
          color: medium,
          maxRotation: 0,
          autoSkip: false,
          font: { size: 10 }
        }
      },
      y: {
        grace: '20%',
        grid: {
          color: (ctx: any) =>
            ctx.tick?.value === 0 ? medium : border
        },
        ticks: {
          color: medium,
          maxTicksLimit: 5,
          font: { size: 10 }
        },
        title: { display: true, text: 'kWh', color: medium }
      }
    }
  }
})

watch([chartKey, period], async () => {
  await nextTick()
  if (scrollEl.value && scrollable.value) {
   scrollEl.value.scrollLeft = Math.max(
  0,
  firstForecast.value * slot.value - scrollEl.value.clientWidth / 2
  )
  }
}, { flush: 'post' })

onMounted(() => {
  if (period.value !== 'today') void changePeriod('today')
})
</script>

<style scoped>
.period-tabs {
  display: flex;
  gap: 4px;
  margin-bottom: 16px;
}

.period-tabs button {
  flex: 1;
  min-width: 0;
  height: 44px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--ion-color-medium);
  font-weight: 700;
  cursor: pointer;
}

.period-tabs button.active {
  background: var(--ion-color-primary);
  color: var(--ion-color-primary-contrast, #fff);
}

.chart-scroll {
  overflow-x: auto;
  margin-bottom: 8px;
}

.chart-scroll.loading { opacity: 0.5; }
.chart-inner { height: 220px; position: relative; }

.not-ready {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 24px 16px;
  text-align: center;
}

.not-ready p, .hint {
  color: var(--ion-color-medium);
  font-size: 12px;
}

.not-ready small { color: var(--ion-color-medium); }

.status {
  padding: 48px 16px;
  text-align: center;
}

.danger { color: var(--ion-color-danger); }

.legend {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  font-size: 12px;
  color: var(--ion-color-medium);
}

.legend span {
  display: inline-flex;
  align-items: center;
  gap: 6px;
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
  border-top: 3px solid var(--ion-color-primary);
}

.legend-line.forecast { border-top-style: dashed; }

.hint {
  margin: 8px 0;
  text-align: right;
}

@media (min-width: 768px) {
  .chart-inner { height: 280px; }
}
</style>
