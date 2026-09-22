<template>
  <ion-card v-if="hasForecast">
    <ion-card-content>
      <div class="chart-wrap">
        <Bar :key="chartKey" :data="chartData" :options="chartOptions" />
      </div>

      <div class="legend">
        <span class="legend-item"><span class="dot dot-primary" /> Surplus</span>
        <span class="legend-item"><span class="dot dot-danger" /> Deficit</span>
      </div>
    </ion-card-content>
  </ion-card>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { IonCard, IonCardContent } from '@ionic/vue';
import { Chart as ChartJS, Title, Tooltip, Legend, BarElement, CategoryScale, LinearScale } from 'chart.js';
import ChartDataLabels from 'chartjs-plugin-datalabels';
import { Bar } from 'vue-chartjs';
import { getCssVar } from '@/utils/theme';
import { useEnergyForecast } from '@/composables/useEnergyForecast';

const { hours, chartKey, hasForecast } = useEnergyForecast();

ChartJS.register(Title, Tooltip, Legend, BarElement, CategoryScale, LinearScale, ChartDataLabels);

function hourLabel(time: string) {
  return new Date(time).toLocaleTimeString('en-US', { hour: 'numeric' });
}

const chartData = computed(() => {
  const primary = getCssVar('--ion-color-primary', '#497d00');
  const danger = getCssVar('--ion-color-danger', '#e7000b');

  return {
    labels: hours.value.map(hour => hourLabel(hour.time)),
    datasets: [{
      label: 'kWh',
      data: hours.value.map(hour => Math.abs(hour.energy_balance)),
      backgroundColor: hours.value.map(hour => hour.energy_balance >= 0 ? primary : danger),
      borderRadius: 4,
      maxBarThickness: 24
    }]
  };
});

const chartOptions = computed(() => {
  const medium = getCssVar('--ion-color-medium', '#737373');
  const text = getCssVar('--ion-text-color', '#0a0a0a');
  const cardBg = getCssVar('--ion-card-background', '#ffffff');
  const border = getCssVar('--ion-border-color', '#e5e5e5');

  return {
    responsive: true,
    maintainAspectRatio: true,
    aspectRatio: 3.2,
    animation: { duration: 400, easing: 'easeOutQuart' as const },

    plugins: {
      legend: { display: false },

      tooltip: {
        backgroundColor: cardBg,
        borderColor: border,
        borderWidth: 1,
        titleColor: medium,
        bodyColor: text,
        padding: 8,
        callbacks: {
          label: (ctx: any) => {
            const raw = hours.value[ctx.dataIndex]?.energy_balance ?? 0;
            const sign = raw >= 0 ? '+' : '-';
            return `${sign}${Math.abs(raw).toFixed(3)} kWh`;
          }
        }
      },

      datalabels: {
        display: true,
        anchor: 'end' as const,
        align: 'end' as const,
        offset: 2,
        clamp: true,
        color: text,
        font: { size: 9, weight: 600 },
        formatter: (value: number, ctx: any) => {
          const raw = hours.value[ctx.dataIndex]?.energy_balance ?? 0;
          const sign = raw >= 0 ? '+' : '-';
          return `${sign}${Math.abs(raw).toFixed(3)}`;
        }
      }
    },

    scales: {
      x: {
        grid: { display: false },
        ticks: { color: medium, font: { size: 10 }, maxTicksLimit: 8 },
        border: { display: false }
      },

      y: {
        grace: '15%',
        grid: { color: border },
        ticks: { color: medium, callback: (value: any) => `${value} kWh` },
        border: { display: false }
      }
    }
  };
});
</script>

<style scoped>
.chart-wrap { width: 100%; max-height: 160px; margin-bottom: 12px; }
.chart-wrap canvas { max-height: 160px !important; }
.legend { display: flex; gap: 16px; }
.legend-item { display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--ion-color-medium); }
.dot { width: 10px; height: 10px; border-radius: 2px; }
.dot-primary { background: var(--ion-color-primary); }
.dot-danger { background: var(--ion-color-danger); }
</style>