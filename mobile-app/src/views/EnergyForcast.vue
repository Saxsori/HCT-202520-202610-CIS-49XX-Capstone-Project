<template>
	<ion-page>
		<main-header :headerTitle="'Energy Forecast'" />
		<ion-content class="ion-padding">

			<ion-card>
				<ion-card-content>
					<div class="forecast-meta">
						<p class="forecast-sub">AI prediction · 95% accuracy</p>
						<ion-badge color="medium" class="badge-days">7-day</ion-badge>
					</div>
				</ion-card-content>
			</ion-card>

			<ion-segment v-model="activePeriod" class="period-segment">
				<ion-segment-button v-for="period in periods" :key="period" :value="period">
					<ion-label>{{ period }}</ion-label>
				</ion-segment-button>
			</ion-segment>

			<ion-card>
				<ion-card-content>
					<div class="summary-row">
						<div>
							<p class="summary-label">TOTAL FORECAST</p>
							<p class="summary-val text-primary">28.4 kWh</p>
						</div>
						<div class="text-right">
							<p class="summary-label">EXP. SURPLUS</p>
							<p class="summary-val">+9.1 kWh</p>
						</div>
					</div>

					<div class="chart-wrap">
						<Bar :data="chartData" :options="chartOptions" />
					</div>

					<div class="legend">
						<span class="legend-item"><span class="dot dot-primary" /> Surplus</span>
						<span class="legend-item"><span class="dot dot-danger" /> Deficit</span>
					</div>
				</ion-card-content>
			</ion-card>



				<!-- Daily Breakdown -->
				<ion-card>
				<p class="section-label">DAILY BREAKDOWN</p>
				<ion-list lines="full">
					<ion-item v-for="day in breakdown" :key="day.name">
						<ion-label>
							<h3 :class="{ 'text-danger': day.warning }">
								{{ day.name }} <span v-if="day.warning">⚠️</span>
							</h3>
							<p>{{ day.gen }} gen · {{ day.used }} used</p>
						</ion-label>
						<div slot="end" class="text-right">
							<p class="breakdown-val" :class="day.surplus >= 0 ? 'text-primary' : 'text-danger'">
								{{ day.surplus >= 0 ? '+' : '' }}{{ day.surplus }} kWh
							</p>
							<ion-badge :color="day.surplus >= 0 ? 'primary' : 'danger'">
								{{ day.surplus >= 0 ? 'surplus' : 'deficit' }}
							</ion-badge>
						</div>
					</ion-item>
				</ion-list>
			</ion-card>

			<!-- Forecast Alert -->
			<ion-card color="warning-tint" class="alert-card">
				<ion-card-content>
					<p class="alert-label">● FORECAST ALERT</p>
					<p class="alert-text">
						Wednesday cloud cover drops generation to 2.1 kWh. Pre-charge battery on Tuesday's 5.2 kWh peak.
					</p>
					<ion-button color="warning" fill="outline" size="small">
						Action needed by Tue
					</ion-button>
				</ion-card-content>
			</ion-card>


		</ion-content>
	</ion-page>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue';
import MainHeader from '@/components/MainHeader.vue';
import { IonHeader, IonToolbar, IonTitle, IonContent, IonPage, IonCard, IonCardHeader, IonCardTitle, IonCardContent, IonBadge } from '@ionic/vue';
import { useAuth } from '@/composables/useAuth';
import { Chart as ChartJS, Title, Tooltip, Legend, BarElement, CategoryScale, LinearScale } from 'chart.js'
import ChartDataLabels from 'chartjs-plugin-datalabels'
import { Bar } from 'vue-chartjs'
import { getCssVar } from '@/utils/theme';


ChartJS.register(Title, Tooltip, Legend, BarElement, CategoryScale, LinearScale, ChartDataLabels)

const activePeriod = ref('7 days')
const periods = ['7 days', '14 days', '30 days']

const chartDays = [
	{ label: 'Mon', val: 3.8, deficit: false, today: false },
	{ label: 'Tue', val: 4.2, deficit: false, today: false },
	{ label: 'Wed', val: 2.1, deficit: true,  today: true  },
	{ label: 'Thu', val: 4.9, deficit: false, today: false },
	{ label: 'Fri', val: 5.2, deficit: false, today: false },
	{ label: 'Sat', val: 4.7, deficit: false, today: false },
	{ label: 'Sun', val: 3.6, deficit: false, today: false },
];


const chartData = computed(() => {
	const primary = getCssVar('--ion-color-primary', '#497d00')
	const danger = getCssVar('--ion-color-danger', '#e7000b')

	return {
		labels: chartDays.map(d => d.label),
		datasets: [
			{
				label: 'kWh',
				data: chartDays.map(d => d.val),
				backgroundColor: chartDays.map(d => d.deficit ? danger : primary),
				borderRadius: 4,
				maxBarThickness: 28,
			}
		]
	}
})


const chartOptions = computed(() => {
	const medium = getCssVar('--ion-color-medium', '#737373')
	const text = getCssVar('--ion-text-color', '#0a0a0a')
	const cardBg = getCssVar('--ion-card-background', '#ffffff')
	const border = getCssVar('--ion-border-color', '#e5e5e5')

	return {
		responsive: true,
		maintainAspectRatio: true,
		aspectRatio: 3.2,
		animation: { duration: 500, easing: 'easeOutQuart' as const },
		plugins: {
			legend: { display: false }, // you already have a custom legend below the chart
			tooltip: {
				backgroundColor: cardBg,
				borderColor: border,
				borderWidth: 1,
				titleColor: medium,
				bodyColor: text,
				padding: 8,
				callbacks: { label: (ctx: any) => `${ctx.parsed.y} kWh` }
			},
			datalabels: {
				anchor: 'end' as const,
				align: 'top' as const,
				color: medium,
				font: { size: 10, weight: 600 as const },
				formatter: (val: number) => val,
			}
		},
		scales: {
			x: {
				grid: { display: false },
				ticks: { color: medium, font: { size: 11 } },
				border: { display: false }
			},
			y: {
				display: false, // hidden since datalabels show values directly
				beginAtZero: true,
				max: 6, // pad above max bar (5.2) so datalabels don't clip
			}
		}
	}
});

const breakdown = [
	{ name: 'Monday',    gen: '3.8', used: '2.6', surplus:  1.2, warning: false },
	{ name: 'Tuesday',   gen: '4.2', used: '2.8', surplus:  1.4, warning: false },
	{ name: 'Wednesday', gen: '2.1', used: '2.9', surplus: -0.8, warning: true  },
	{ name: 'Thursday',  gen: '4.9', used: '2.5', surplus:  2.4, warning: false },
];

</script>

<style scoped>
.forecast-meta { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.forecast-sub  { font-size: 12px; color: var(--ion-color-medium); margin: 0; }
.badge-days    { font-size: 10px; text-transform: uppercase; letter-spacing: 1px; }

.period-segment { margin-bottom: 16px; }

.summary-row { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 20px; }
.summary-label { font-size: 10px; font-weight: 700; color: var(--ion-color-medium); letter-spacing: 1px; margin: 0 0 4px; }
.summary-val { font-size: 28px; font-weight: 700; margin: 0; }
.text-primary { color: var(--ion-color-primary); }
.text-danger { color: var(--ion-color-danger); }
.text-right { text-align: right; }

.chart-wrap { width: 100%; max-height: 140px; margin-bottom: 12px; }
.chart-wrap canvas { max-height: 140px !important; }

.chart { display: flex; justify-content: space-between; align-items: flex-end; gap: 4px; margin-bottom: 12px; }
.chart-col { display: flex; flex-direction: column; align-items: center; gap: 4px; flex: 1; }
.bar-val { font-size: 10px; color: var(--ion-color-medium); font-weight: 600; }
.bar-wrap { width: 100%; display: flex; justify-content: center; align-items: flex-end; height: 64px; }
.bar { width: 100%; border-radius: 4px 4px 0 0; min-height: 6px; }
.bar-surplus { background: var(--ion-color-primary); }
.bar-deficit { background: var(--ion-color-danger); }
.day-label { font-size: 11px; color: var(--ion-color-medium); font-weight: 500; }
.day-label.today { color: var(--ion-color-danger); font-weight: 700; }

.legend { display: flex; gap: 16px; }
.legend-item { display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--ion-color-medium); }
.dot { width: 10px; height: 10px; border-radius: 2px; }
.dot-primary { background: var(--ion-color-primary); }
.dot-danger { background: var(--ion-color-danger); }

.section-label { font-size: 11px; font-weight: 700; color: var(--ion-color-medium); letter-spacing: 1.2px; margin: 20px 4px 8px; }

.breakdown-val { font-size: 15px; font-weight: 700; margin: 0 0 4px; }

.alert-card { margin-top: 16px; }
.alert-label { font-size: 10px; font-weight: 700; color: var(--ion-color-warning); letter-spacing: 1px; margin: 0 0 10px; }
.alert-text { font-size: 13px; line-height: 1.5; margin: 0 0 14px; }

.period-segment {
	--background: transparent;
	padding: 4px;
	background: var(--ion-item-background);
	border: 1px solid var(--ion-border-color);
	border-radius: 999px;
	margin-bottom: 16px;
}

ion-segment-button {
	--color: var(--ion-color-medium);
	--color-checked: var(--ion-color-primary-contrast);
	--background: transparent;
	--background-checked: var(--ion-color-primary);
	--indicator-color: transparent;
	--border-radius: 999px;
	min-height: 36px;
	font-weight: 600;
	text-transform: none;
}

ion-segment-button::part(indicator-background) {
	background: var(--ion-color-primary);
	border-radius: 999px;
}
</style>