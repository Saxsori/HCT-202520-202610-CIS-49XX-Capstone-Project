<template>
  <ion-card class="flow-card">
    <ion-card-content>
      <header class="head">
        <div class="head-text">
          <h3 class="title">Energy flow</h3>
          <p class="subtitle">Last 5 minutes</p>
        </div>

        <div v-if="last" class="stats">
          <div class="stat">
            <span class="swatch gen" />
            <div>
              <span class="stat-label">Generation</span>
              <strong class="stat-value">{{ fmt(last.gen) }}<em>kW</em></strong>
            </div>
          </div>
          <div class="stat">
            <span class="swatch cons" />
            <div>
              <span class="stat-label">Consumption</span>
              <strong class="stat-value">{{ fmt(last.cons) }}<em>kW</em></strong>
            </div>
          </div>
        </div>
      </header>

      <div v-if="points.length" class="chart-wrap">
        <Line :data="chartData" :options="chartOptions" />
      </div>
      <p v-else class="empty">Waiting for live data…</p>
    </ion-card-content>
  </ion-card>
</template>

<script setup lang="ts">
import { ref, computed, nextTick, onMounted, onBeforeUnmount } from 'vue';
import { IonCard, IonCardContent } from '@ionic/vue';
import {
  Chart as ChartJS, Title, Tooltip, Legend, LineElement,
  CategoryScale, LinearScale, Filler, PointElement,
  type ChartData, type ChartOptions,
} from 'chart.js';
import { Line } from 'vue-chartjs';
import { getCssVar } from '@/utils/theme';
import { useHouseholdWebSocket } from '@/composables/useHouseholdWebSocket';
import { useAuth } from '@/composables/useAuth';

ChartJS.register(Title, Tooltip, Legend, LineElement, Filler, CategoryScale, LinearScale, PointElement);

/* ---------- data source (the composable owns the shared socket and the 5-minute cache) ---------- */
const { user } = useAuth();
const householdId = computed(() => user.value?.household_id || '');
const { history } = useHouseholdWebSocket(householdId, import.meta.env.VITE_ENERGYHUB_WS_URL!);

const points = history;
const last = computed(() => points.value[points.value.length - 1]);

/* ---------- theme reactivity (light/dark switch redraws colours) ---------- */
const themeTick = ref(0);
const bumpTheme = () => nextTick(() => { themeTick.value++; });

let mediaQuery: MediaQueryList | null = null;
let observer: MutationObserver | null = null;

onMounted(() => {
	mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
	mediaQuery.addEventListener('change', bumpTheme);

	observer = new MutationObserver(bumpTheme);
	observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme'] });
});

onBeforeUnmount(() => {
	mediaQuery?.removeEventListener('change', bumpTheme);
	observer?.disconnect();
});

/* ---------- chart ---------- */
const fmt = (n: number) => n.toFixed(2);
const timeLabel = (t: number) =>
	new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

const gradient = (ctx: any, rgb: string, top: number) => {
	const { chart } = ctx;
	const area = chart.chartArea;
	if (!area) return 'transparent'; // first layout pass has no chartArea yet
	const g = chart.ctx.createLinearGradient(0, area.top, 0, area.bottom);
	g.addColorStop(0, `rgba(${rgb}, ${top})`);
	g.addColorStop(1, `rgba(${rgb}, 0)`);
	return g;
};

const chartData = computed<ChartData<'line'>>(() => {
	themeTick.value; // re-evaluate on theme change

	const primary = getCssVar('--ion-color-primary', '#497d00');
	const primaryRgb = getCssVar('--ion-color-primary-rgb', '73,125,0');
	const danger = getCssVar('--ion-color-danger', '#e7000b');
	const dangerRgb = getCssVar('--ion-color-danger-rgb', '231,0,11');
	const background = getCssVar('--ion-card-background', getCssVar('--ion-background-color', '#ffffff'));

	const lastIndex = points.value.length - 1;
	const lastPointRadius = (ctx: any) => (ctx.dataIndex === lastIndex ? 4 : 0);

	return {
		labels: points.value.map(p => timeLabel(p.t)),
		datasets: [
			{
				label: 'Generation',
				data: points.value.map(p => p.gen),
				borderColor: primary,
				borderWidth: 2,
				backgroundColor: (ctx: any) => gradient(ctx, primaryRgb, 0.3),
				fill: true,
				tension: 0.4,
				pointRadius: lastPointRadius,
				pointHoverRadius: 5,
				pointBackgroundColor: primary,
				pointBorderColor: background,
				pointBorderWidth: 2,
			},
			{
				label: 'Consumption',
				data: points.value.map(p => p.cons),
				borderColor: danger,
				borderWidth: 2,
				backgroundColor: (ctx: any) => gradient(ctx, dangerRgb, 0.12),
				fill: true,
				tension: 0.4,
				pointRadius: lastPointRadius,
				pointHoverRadius: 5,
				pointBackgroundColor: danger,
				pointBorderColor: background,
				pointBorderWidth: 2,
			},
		],
	};
});

const chartOptions = computed<ChartOptions<'line'>>(() => {
	themeTick.value;

	const medium = getCssVar('--ion-color-medium', '#737373');
	const cardBg = getCssVar('--ion-card-background', '#ffffff');
	const text = getCssVar('--ion-text-color', '#0a0a0a');
	const border = getCssVar('--ion-border-color', '#e5e5e5');

	return {
		responsive: true,
		maintainAspectRatio: false, // height comes from .chart-wrap, so it adapts to the screen
		animation: { duration: 350 },
		interaction: { mode: 'index', intersect: false },
		layout: { padding: { top: 6, right: 6 } },
		plugins: {
			legend: { display: false }, // the header stats double as the legend
			title: { display: false },
			tooltip: {
				backgroundColor: cardBg,
				borderColor: border,
				borderWidth: 1,
				titleColor: medium,
				bodyColor: text,
				padding: 10,
				boxPadding: 4,
				usePointStyle: true,
				callbacks: {
					label: (ctx: any) => ` ${ctx.dataset.label}: ${Number(ctx.parsed.y).toFixed(2)} kW`,
				},
			},
		},
		scales: {
			x: {
				grid: { display: false },
				border: { display: false },
				ticks: { color: medium, maxTicksLimit: 4, maxRotation: 0, autoSkip: true, font: { size: 10 } },
			},
			y: {
				beginAtZero: true,
				grace: '10%',
				grid: { color: border, drawTicks: false },
				border: { display: false },
				ticks: { color: medium, maxTicksLimit: 4, padding: 8, font: { size: 10 } },
			},
		},
	};
});
</script>

<style scoped>
.flow-card ion-card-content {
	padding: 16px;
}

.head {
	display: flex;
	flex-wrap: wrap;
	align-items: flex-start;
	justify-content: space-between;
	gap: 12px 20px;
	margin-bottom: 14px;
}

.title {
	margin: 0;
	font-size: 16px;
	font-weight: 600;
	color: var(--ion-text-color);
}

.subtitle {
	margin: 2px 0 0;
	font-size: 12px;
	color: var(--ion-color-medium);
}

.stats {
	display: flex;
	gap: 20px;
}

.stat {
	display: flex;
	align-items: center;
	gap: 8px;
}

.swatch {
	width: 4px;
	height: 28px;
	border-radius: 2px;
	flex-shrink: 0;
}
.swatch.gen { background: var(--ion-color-primary); }
.swatch.cons { background: var(--ion-color-danger); }

.stat-label {
	display: block;
	font-size: 11px;
	color: var(--ion-color-medium);
}

.stat-value {
	font-size: 18px;
	font-weight: 600;
	font-variant-numeric: tabular-nums;
	color: var(--ion-text-color);
}

.stat-value em {
	margin-left: 3px;
	font-size: 11px;
	font-style: normal;
	font-weight: 500;
	color: var(--ion-color-medium);
}

/* The wrapper owns the height; Chart.js fills it (maintainAspectRatio: false) */
.chart-wrap {
	position: relative;
	width: 100%;
	height: 200px;
}

.empty {
	margin: 0;
	padding: 48px 0;
	text-align: center;
	color: var(--ion-color-medium);
}

@media (min-width: 768px) {
	.flow-card ion-card-content { padding: 20px 24px; }
	.chart-wrap { height: 280px; }
}

/* Narrow phones: stack the two stats evenly under the title */
@media (max-width: 420px) {
	.stats { width: 100%; justify-content: space-between; gap: 12px; }
	.stat-value { font-size: 16px; }
}
</style>