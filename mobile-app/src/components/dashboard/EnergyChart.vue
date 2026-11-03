<template>
  <ion-card>
    <ion-card-content>
      <p class="eyebrow">TODAY'S ENERGY FLOW</p>
      <div class="chart-wrap" v-if="latestData">
        <Line :key="chartKey" :data="chartData" :options="chartOptions" />
      </div>
	  <p v-else style="color: var(--ion-color-medium)">No data available</p>
    </ion-card-content>
  </ion-card>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { IonCard, IonCardContent } from '@ionic/vue';
import {
  Chart as ChartJS, Title, Tooltip, Legend, LineElement,
  CategoryScale, LinearScale, Filler, PointElement,
} from 'chart.js';
import { Line } from 'vue-chartjs';
import { getCssVar } from '@/utils/theme';
import { useHouseholdWebSocket } from '@/composables/useHouseholdWebSocket';
import { useAuth } from '@/composables/useAuth';

ChartJS.register(Title, Tooltip, Legend, LineElement, Filler, CategoryScale, LinearScale, PointElement);
const { user } = useAuth();
const householdId = ref(user?.value?.household_id || '');

const { latestData } = useHouseholdWebSocket(householdId.value, import.meta.env.VITE_ENERGYHUB_URL!);


const labels = ref<string[]>([]);
const generationData = ref<number[]>([]);
const consumptionData = ref<number[]>([]);
const chartKey = ref(0);

watch(
	() => [latestData.value?.generation, latestData.value?.consumption] as const,
	([gen, cons]) => {
		if (gen == null || cons == null) return;
		const t = new Date().toLocaleTimeString();
		labels.value = [...labels.value, t].slice(-20);
		generationData.value = [...generationData.value, Number(gen)].slice(-20);
		consumptionData.value = [...consumptionData.value, Number(cons)].slice(-20);
		chartKey.value++;
	}
);

const chartData = computed(() => {
	const primary = getCssVar('--ion-color-primary', '#497d00');
	const primaryRgb = getCssVar('--ion-color-primary-rgb', '73,125,0');
	const mediumRgb = getCssVar('--ion-color-medium-rgb', '115,115,115');
	const background = getCssVar('--ion-background-color', '#ffffff');

	return {
		labels: labels.value,
		datasets: [
			{
				label: 'Generation',
				data: generationData.value,
				borderColor: primary,
				borderWidth: 2.5,
				backgroundColor: (ctx: any) => {
					const g = ctx.chart.ctx.createLinearGradient(0, 0, 0, 180);
					g.addColorStop(0, `rgba(${primaryRgb}, 0.35)`);
					g.addColorStop(1, `rgba(${primaryRgb}, 0)`);
					return g;
				},
				tension: 0.5,
				fill: true,
				pointRadius: (ctx: any) => ctx.dataIndex === ctx.dataset.data.length - 1 ? 5 : 0,
				pointBackgroundColor: primary,
				pointBorderColor: background,
				pointBorderWidth: 2,
				pointHoverRadius: 6,
			},
			{
				label: 'Consumption',
				data: consumptionData.value,
				borderColor: `rgba(${mediumRgb}, 0.6)`,
				borderWidth: 1.5,
				borderDash: [6, 4],
				backgroundColor: 'transparent',
				tension: 0.5,
				fill: false,
				pointRadius: 0,
				pointHoverRadius: 4,
			},
		],
	};
});

const chartOptions = computed(() => {
	const medium = getCssVar('--ion-color-medium', '#737373');
	const cardBg = getCssVar('--ion-card-background', '#ffffff');
	const text = getCssVar('--ion-text-color', '#0a0a0a');
	const border = getCssVar('--ion-border-color', '#e5e5e5');

	return {
		responsive: true,
		maintainAspectRatio: true,
		aspectRatio: 3.5,
		animation: { duration: 600, easing: 'easeInOutQuart' as const },
		plugins: {
			legend: {
				display: true,
				position: 'bottom' as const,
				labels: { color: medium, boxWidth: 24, boxHeight: 2, padding: 16 },
			},
			tooltip: {
				backgroundColor: cardBg,
				borderColor: border,
				borderWidth: 1,
				titleColor: medium,
				bodyColor: text,
				padding: 10,
				callbacks: { label: (ctx: any) => ` ${ctx.parsed.y} kWh` },
			},
			title: {
				display: false
			},
		},
		scales: {
			x: {
				grid: { color: border },
				ticks: { color: medium, maxTicksLimit: 6 },
				border: { display: false },
			},
			y: {
				beginAtZero: true,
				grid: { color: border },
				ticks: { color: medium, maxTicksLimit: 4, callback: (v: any) => `${v} kW` },
				border: { display: false },
			},
		},
	};
});
</script>

<style scoped>
.eyebrow { font-size: 10px; color: var(--ion-color-medium); letter-spacing: 1px; margin: 0 0 10px; }
.chart-wrap { width: 100%; max-height: 180px; overflow: hidden; }
.chart-wrap canvas { width: 100% !important; max-height: 180px !important; }
</style>