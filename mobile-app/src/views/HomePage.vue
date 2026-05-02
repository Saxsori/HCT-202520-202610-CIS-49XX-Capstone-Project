<template>
  <ion-page>
    <ion-header class="energy-header" :translucent="false">
      <ion-toolbar>
        <ion-title class="header-title">
          <span class="title-text">Energy Dashboard</span>
          <span class="live-badge">
            <span class="live-dot"></span>
            HH-2847 · Live
          </span>
        </ion-title>
      </ion-toolbar>
    </ion-header>

    <ion-content class="ion-padding">
      <div v-if="latestStatus">

        <!-- ── Live Production Card ── -->
        <div class="live-card">
          <p class="section-label">LIVE PRODUCTION</p>
          <div class="live-row">
            <!-- Circular gauge -->
            <div class="gauge-wrap">
              <svg viewBox="0 0 80 80" class="gauge-svg">
                <circle cx="40" cy="40" r="32" class="gauge-bg" />
                <circle cx="40" cy="40" r="32" class="gauge-fill"
                  :stroke-dasharray="`${(Number(latestStatus.generation) / 10) * 201} 201`" />
              </svg>
              <div class="gauge-label">
                <span class="gauge-pct">{{ Math.round((Number(latestStatus.generation) / 10) * 100) }}%</span>
                <span class="gauge-sub">solar</span>
              </div>
            </div>
            <!-- Production numbers -->
            <div class="live-info">
              <div class="live-kwh">
                <span class="kwh-value">{{ latestStatus.generation }}</span>
                <span class="kwh-unit">kWh</span>
              </div>
              <p class="consumption-line">Consumption: <strong>{{ latestStatus.consumption }} kWh</strong></p>
              <div class="badges">
                <span class="badge green">+{{ (Number(latestStatus.generation) - Number(latestStatus.consumption)).toFixed(1) }} kWh surplus</span>
                <span class="badge outline">Transferring</span>
              </div>
            </div>
          </div>
        </div>

        <!-- ── Stats Grid ── -->
        <div class="stats-grid">
          <div class="stat-card">
            <p class="stat-label">TRANSFERRED</p>
            <div class="stat-value-row">
              <span class="stat-big">18.6</span>
              <span class="stat-unit">kWh</span>
            </div>
            <p class="stat-sub green-text">↑ 12% vs yesterday</p>
          </div>
          <div class="stat-card">
            <p class="stat-label">SCORE</p>
            <div class="stat-value-row">
              <span class="stat-big purple">847</span>
            </div>
            <p class="stat-sub green-text">↑ 23 pts today</p>
          </div>
          <div class="stat-card">
            <p class="stat-label">HOUSEHOLDS</p>
            <div class="stat-value-row">
              <span class="stat-big">6</span>
            </div>
            <p class="stat-sub muted">3 receiving now</p>
          </div>
          <div class="stat-card">
            <p class="stat-label">DAY STREAK</p>
            <div class="stat-value-row">
              <span class="stat-big orange">14</span>
            </div>
            <p class="stat-sub orange-text">Personal best!</p>
          </div>
        </div>

        <!-- ── Chart ── -->
        <div class="chart-card">
          <p class="section-label">TODAY'S ENERGY FLOW</p>
          <div style="height: 200px;">
            <Line :data="chartData" :options="chartOptions" />
          </div>
        </div>

      </div>

      <!-- <ion-item>
        <ion-label position="stacked">New Message</ion-label>
        <ion-input v-model="newMessage"></ion-input>
      </ion-item> -->

      <!-- <ion-button expand="block" @click="updateMessage" :disabled="loading">
        Update Message
      </ion-button> -->
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { ref, onMounted, watch, computed } from 'vue';
import {
  Chart as ChartJS,
  Title, Tooltip, Legend,
  LineElement, CategoryScale, LinearScale,
  Filler, PointElement
} from 'chart.js'
import { Line } from 'vue-chartjs'
import { IonPage, IonHeader, IonToolbar, IonTitle, IonContent,
         IonCard, IonCardHeader, IonCardTitle, IonCardContent,
         IonItem, IonLabel, IonInput, IonButton } from '@ionic/vue';
import { useEnergyTracker } from '@/composables/useWeb3';

ChartJS.register(Title, Tooltip, Legend, LineElement, Filler, CategoryScale, LinearScale, PointElement)

const { latestStatus, listenToEnergyEvents, stopListening } = useEnergyTracker();
const newMessage = ref('');
const privateKey = '0xc526ee95bf44d8fc405a158bb884d9d1238d99f0612e9f33d006bb0789009aaa';

// ── Chart data ──
const labels = ref<string[]>([])
const generationData = ref<number[]>([])
const consumptionData = ref<number[]>([])

watch(
  () => [latestStatus.value?.generation, latestStatus.value?.consumption],
  ([gen, cons]) => {
    if (gen == null || cons == null) return
    const time = new Date().toLocaleTimeString()
    labels.value = [...labels.value, time].slice(-10)
    generationData.value = [...generationData.value, Number(gen)].slice(-10)
    consumptionData.value = [...consumptionData.value, Number(cons)].slice(-10)
  }
)

const chartData = computed(() => ({
  labels: labels.value,
  datasets: [
    {
      label: 'Generation',
      data: generationData.value,
      borderColor: '#00e87a',
      borderWidth: 2.5,
      backgroundColor: (ctx: any) => {
        const gradient = ctx.chart.ctx.createLinearGradient(0, 0, 0, 180)
        gradient.addColorStop(0, 'rgba(0, 232, 122, 0.35)')
        gradient.addColorStop(1, 'rgba(0, 232, 122, 0.00)')
        return gradient
      },
      tension: 0.5,
      fill: true,
      pointRadius: (ctx: any) => ctx.dataIndex === ctx.dataset.data.length - 1 ? 5 : 0,
      pointBackgroundColor: '#00e87a',
      pointBorderColor: '#0a0f0d',
      pointBorderWidth: 2,
      pointHoverRadius: 6,
    },
    {
      label: 'Consumption',
      data: consumptionData.value,
      borderColor: 'rgba(100, 180, 255, 0.5)',
      borderWidth: 1.5,
      borderDash: [6, 4],
      backgroundColor: 'transparent',
      tension: 0.5,
      fill: false,
      pointRadius: 0,
      pointHoverRadius: 4,
    }
  ]
}))

const chartOptions = {
  responsive: true,
  maintainAspectRatio: false,
  animation: { duration: 600, easing: 'easeInOutQuart' },
  plugins: {
    legend: {
      display: true,
      position: 'bottom' as const,
      labels: {
        color: '#4d6657',
        font: { family: 'Space Mono, monospace', size: 10 },
        boxWidth: 24, boxHeight: 2, padding: 16,
      }
    },
    tooltip: {
      backgroundColor: '#111714',
      borderColor: 'rgba(0, 232, 122, 0.15)',
      borderWidth: 1,
      titleColor: '#4d6657',
      bodyColor: '#e8f5ee',
      titleFont: { family: 'Space Mono, monospace', size: 10 },
      bodyFont: { family: 'Space Mono, monospace', size: 11 },
      padding: 10,
      callbacks: { label: (ctx: any) => ` ${ctx.parsed.y} kWh` }
    },
    title: { display: false }
  },
  scales: {
    x: {
      grid: { color: 'rgba(255,255,255,0.03)' },
      ticks: { color: '#3a5447', font: { family: 'Space Mono, monospace', size: 9 }, maxTicksLimit: 6 },
      border: { display: false }
    },
    y: {
      beginAtZero: true,
      grid: { color: 'rgba(255,255,255,0.04)' },
      ticks: { color: '#3a5447', font: { family: 'Space Mono, monospace', size: 9 }, maxTicksLimit: 4, callback: (val: any) => `${val} kW` },
      border: { display: false }
    }
  }
}

onMounted(async () => {
//   await getMessage();
  listenToEnergyEvents();
});

// const updateMessage = async () => {
//   await setMessage(newMessage.value, privateKey);
//   newMessage.value = '';
// };
</script>

<style scoped>
@import url('https://fonts.googleapis.com/css2?family=Space+Mono:wght@400;700&family=DM+Sans:wght@400;500;600&display=swap');

/* ── Header ── */
.energy-header ion-toolbar {
  --background: #0a0f0d;
  --border-color: transparent;
}
.header-title {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  padding: 8px 0;
  font-family: 'DM Sans', sans-serif;
}
.title-text {
  font-size: 20px;
  font-weight: 700;
  color: #e8f5ee;
  letter-spacing: -0.3px;
}
.live-badge {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  color: #4d6657;
  font-family: 'Space Mono', monospace;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}
.live-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #00e87a;
  box-shadow: 0 0 6px #00e87a;
  animation: pulse-dot 2s ease-in-out infinite;
}
@keyframes pulse-dot {
  0%, 100% { opacity: 1; transform: scale(1); }
  50%       { opacity: 0.5; transform: scale(0.8); }
}

/* ── Content bg ── */
ion-content {
  --background: #0a0f0d;
  --color: #e8f5ee;
  font-family: 'DM Sans', sans-serif;
}

/* ── Section label ── */
.section-label {
  font-family: 'Space Mono', monospace;
  font-size: 10px;
  color: #4d6657;
  letter-spacing: 1px;
  margin: 0 0 10px;
}

/* ── Live Production Card ── */
.live-card {
  background: #111714;
  border: 1px solid rgba(0, 232, 122, 0.1);
  border-radius: 16px;
  padding: 16px;
  margin-bottom: 12px;
}
.live-row {
  display: flex;
  align-items: center;
  gap: 16px;
}

/* Gauge */
.gauge-wrap {
  position: relative;
  width: 80px;
  height: 80px;
  flex-shrink: 0;
}
.gauge-svg {
  width: 80px;
  height: 80px;
  transform: rotate(-90deg);
}
.gauge-bg {
  fill: none;
  stroke: #1a3d2b;
  stroke-width: 6;
}
.gauge-fill {
  fill: none;
  stroke: #00e87a;
  stroke-width: 6;
  stroke-linecap: round;
  filter: drop-shadow(0 0 4px #00e87a);
  transition: stroke-dasharray 0.6s ease;
}
.gauge-label {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}
.gauge-pct {
  font-family: 'Space Mono', monospace;
  font-size: 14px;
  font-weight: 700;
  color: #00e87a;
  line-height: 1;
}
.gauge-sub {
  font-size: 9px;
  color: #4d6657;
  font-family: 'Space Mono', monospace;
}

/* Production numbers */
.live-info { flex: 1; }
.live-kwh {
  display: flex;
  align-items: baseline;
  gap: 4px;
  margin-bottom: 4px;
}
.kwh-value {
  font-family: 'Space Mono', monospace;
  font-size: 36px;
  font-weight: 700;
  color: #00e87a;
  text-shadow: 0 0 16px rgba(0, 232, 122, 0.4);
  line-height: 1;
}
.kwh-unit {
  font-size: 14px;
  color: #e8f5ee;
  font-family: 'DM Sans', sans-serif;
}
.consumption-line {
  font-size: 13px;
  color: #4d6657;
  margin: 0 0 8px;
  font-family: 'DM Sans', sans-serif;
}
.consumption-line strong { color: #e8f5ee; font-weight: 500; }

/* Badges */
.badges { display: flex; gap: 8px; flex-wrap: wrap; }
.badge {
  font-family: 'Space Mono', monospace;
  font-size: 10px;
  padding: 4px 10px;
  border-radius: 20px;
  letter-spacing: 0.3px;
}
.badge.green {
  background: rgba(0, 232, 122, 0.15);
  color: #00e87a;
  border: 1px solid rgba(0, 232, 122, 0.25);
}
.badge.outline {
  background: transparent;
  color: #4d6657;
  border: 1px solid #2a4035;
}

/* ── Stats Grid ── */
.stats-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  margin-bottom: 12px;
}
.stat-card {
  background: #111714;
  border: 1px solid rgba(0, 232, 122, 0.07);
  border-radius: 14px;
  padding: 14px;
}
.stat-label {
  font-family: 'Space Mono', monospace;
  font-size: 9px;
  color: #4d6657;
  letter-spacing: 1px;
  margin: 0 0 6px;
}
.stat-value-row {
  display: flex;
  align-items: baseline;
  gap: 3px;
  margin-bottom: 4px;
}
.stat-big {
  font-family: 'Space Mono', monospace;
  font-size: 28px;
  font-weight: 700;
  color: #e8f5ee;
  line-height: 1;
}
.stat-big.purple { color: #a78bfa; }
.stat-big.orange { color: #f59e0b; }
.stat-unit {
  font-size: 11px;
  color: #4d6657;
  font-family: 'DM Sans', sans-serif;
}
.stat-sub { font-size: 11px; margin: 0; font-family: 'DM Sans', sans-serif; color: #4d6657; }
.green-text { color: #00e87a; }
.orange-text { color: #f59e0b; }
.muted { color: #4d6657; }

/* ── Chart Card ── */
.chart-card {
  background: #111714;
  border: 1px solid rgba(0, 232, 122, 0.07);
  border-radius: 16px;
  padding: 16px;
  margin-bottom: 12px;
}
</style>