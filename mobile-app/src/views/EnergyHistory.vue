<template>
  <ion-page>
    <main-header header-title="Energy History" />

    <ion-content class="ion-padding">
      <!-- Peak cards -->
      <ion-grid class="peak-grid">
        <ion-row>
          <ion-col size="6">
            <ion-card class="peak-card">
              <ion-card-content>
                <p class="eyebrow">PEAK GENERATION</p>
                <template v-if="peakGeneration">
                  <span class="peak-value">{{ peakGeneration.generation.toFixed(2) }}</span>
                  <span class="peak-unit">kWh</span>
                  <p class="peak-time">{{ peakGeneration.label }}</p>
                </template>
                <p v-else class="muted">No data</p>
              </ion-card-content>
            </ion-card>
          </ion-col>
          <ion-col size="6">
            <ion-card class="peak-card">
              <ion-card-content>
                <p class="eyebrow">PEAK CONSUMPTION</p>
                <template v-if="peakConsumption">
                  <span class="peak-value">{{ peakConsumption.consumption.toFixed(2) }}</span>
                  <span class="peak-unit">kWh</span>
                  <p class="peak-time">{{ peakConsumption.label }}</p>
                </template>
                <p v-else class="muted">No data</p>
              </ion-card-content>
            </ion-card>
          </ion-col>
        </ion-row>
      </ion-grid>

      <!-- Date filter -->
      <div class="filter-row">
        <ion-item lines="none" class="date-item">
          <ion-label position="stacked">Search by date</ion-label>
          <ion-input v-model="selectedDate" type="date" />
        </ion-item>
        <ion-button fill="clear" :disabled="!selectedDate" @click="selectedDate = ''">Clear</ion-button>
      </div>

      <!-- View buttons -->
      <div class="view-buttons">
        <ion-button :fill="view === 'table' ? 'solid' : 'outline'" @click="view = 'table'">View as table</ion-button>
        <ion-button :fill="view === 'chart' ? 'solid' : 'outline'" @click="view = 'chart'">View as chart</ion-button>
      </div>

      <ion-card>
        <ion-card-content>
          <div v-if="loading" class="center"><ion-spinner name="dots" /></div>
          <p v-else-if="error" class="muted">{{ error }}</p>
          <p v-else-if="!filtered.length" class="muted">No readings for this selection.</p>

          <!-- Table -->
          <div v-else-if="view === 'table'" class="table-wrap">
            <table>
              <thead>
                <tr><th>Hour</th><th>Generation (kWh)</th><th>Consumption (kWh)</th></tr>
              </thead>
              <tbody>
                <tr v-for="p in filtered" :key="p.hourStart">
                  <td>{{ p.label }}</td>
                  <td>{{ p.generation.toFixed(2) }}</td>
                  <td>{{ p.consumption.toFixed(2) }}</td>
                </tr>
              </tbody>
            </table>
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
  IonItem, IonLabel, IonInput, IonButton, IonSpinner,
} from '@ionic/vue';
import {
  Chart as ChartJS, Tooltip, Legend, LineElement,
  CategoryScale, LinearScale, PointElement,
} from 'chart.js';
import { Line } from 'vue-chartjs';
import MainHeader from '@/components/MainHeader.vue';
import { getCssVar } from '@/utils/theme';
import { useAuth } from '@/composables/useAuth';
import { useEnergyHistory } from '@/composables/useEnergyHistory';

ChartJS.register(Tooltip, Legend, LineElement, CategoryScale, LinearScale, PointElement);

const { user } = useAuth();
const { loading, error, selectedDate, filtered, peakGeneration, peakConsumption, loadHistory } = useEnergyHistory();

const view = ref<'table' | 'chart'>('table');

onMounted(() => loadHistory(user.value?.household_id || ''));

const chartData = computed(() => ({
  labels: filtered.value.map((p) => p.label),
  datasets: [
    {
      label: 'Generation',
      data: filtered.value.map((p) => p.generation),
      borderColor: getCssVar('--ion-color-primary', '#497d00'),
      borderWidth: 2.5,
      tension: 0.4,
      pointRadius: 2,
    },
    {
      label: 'Consumption',
      data: filtered.value.map((p) => p.consumption),
      borderColor: getCssVar('--ion-color-medium', '#737373'),
      borderWidth: 1.5,
      borderDash: [6, 4],
      tension: 0.4,
      pointRadius: 2,
    },
  ],
}));

const chartOptions = computed(() => {
  const medium = getCssVar('--ion-color-medium', '#737373');
  const border = getCssVar('--ion-border-color', '#e5e5e5');
  return {
    responsive: true,
    maintainAspectRatio: false,
    plugins: { legend: { position: 'bottom' as const, labels: { color: medium } } },
    scales: {
      x: { grid: { color: border }, ticks: { color: medium, maxTicksLimit: 6 } },
      y: { beginAtZero: true, grid: { color: border }, ticks: { color: medium, callback: (v: any) => `${v} kWh` } },
    },
  };
});
</script>

<style scoped>
.eyebrow { font-size: 10px; color: var(--ion-color-medium); letter-spacing: 1px; margin: 0 0 6px; }
.peak-grid { --ion-grid-column-padding: 5px; }
.peak-card { margin: 0; }
.peak-value { font-size: 28px; font-weight: 700; color: var(--ion-color-primary); line-height: 1; }
.peak-unit { font-size: 11px; color: var(--ion-color-medium); margin-left: 3px; }
.peak-time { font-size: 11px; color: var(--ion-color-medium); margin: 4px 0 0; }
.filter-row { display: flex; align-items: center; gap: 8px; }
.date-item { flex: 1; }
.view-buttons { display: flex; gap: 8px; margin: 4px 0; }
.table-wrap { overflow-x: auto; }
table { width: 100%; border-collapse: collapse; font-size: 13px; }
th, td { padding: 8px 6px; text-align: right; border-bottom: 1px solid var(--ion-border-color, #e5e5e5); }
th:first-child, td:first-child { text-align: left; white-space: nowrap; }
.chart-wrap { height: 260px; }
.center { display: flex; justify-content: center; }
.muted { color: var(--ion-color-medium); margin: 0; }
</style>