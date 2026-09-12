<template>
  <ion-page>
    <ion-header :translucent="false">
      <ion-toolbar>
        <ion-title class="header-title">
          <span class="title-text">Energy Dashboard</span>
          <span class="live-badge">
            <span class="live-dot" />
            {{ householdId }} · Live
			{{ pbalance !== null ? `Payment: ${pbalance} ` : 'Loading balance...' }}
			{{ ebalance !== null ? `Energy: ${ebalance} ` : 'Loading balance...' }}
          </span>
        </ion-title>
		<ion-button slot="end" fill="clear" @click="openSettings">
			<ion-icon :icon="settingsOutline" />
		</ion-button>
      </ion-toolbar>
    </ion-header>

	<ion-menu ref="settingsMenuRef" side="end" menu-id="settingsMenu" content-id="main-content" type="overlay">
		<ion-header>
			<ion-toolbar>
				<ion-title>Settings</ion-title>
			</ion-toolbar>
		</ion-header>
		<ion-content>
			<ion-list>
				<WalletConnectButton />
				<ion-item button @click="handleLogout">
					<ion-icon :icon="logOutOutline" slot="start" />
					<ion-label>Logout</ion-label>
				</ion-item>
			</ion-list>
      	</ion-content>
    </ion-menu>

    <ion-content class="ion-padding">
      <div v-if="latestData">

        <!-- Live Production -->
        <div class="card live-card">
          <p class="eyebrow">LIVE PRODUCTION</p>
          <div class="live-row">
            <div class="gauge-wrap">
              <svg viewBox="0 0 80 80" class="gauge-svg">
                <circle cx="40" cy="40" r="32" class="gauge-bg" />
                <circle cx="40" cy="40" r="32" class="gauge-fill"
                  :stroke-dasharray="`${(Number(latestData.generation) / 10) * 201} 201`" />
              </svg>
              <div class="gauge-label">
                <span class="gauge-pct">{{ Math.round((Number(latestData.generation) / 10) * 100) }}%</span>
                <span class="gauge-sub">solar</span>
              </div>
            </div>
            <div class="live-info">
              <div class="live-kwh">
                <span class="kwh-value">{{ latestData.generation }}</span>
                <span class="kwh-unit">kWh</span>
              </div>
              <p class="consumption-line">
                Consumption: <strong>{{ latestData.consumption }} kWh</strong>
              </p>
              <div class="badges">
                <span class="badge badge-green">
                  +{{ (Number(latestData.generation) - Number(latestData.consumption)).toFixed(1) }} kWh surplus
                </span>
                <span class="badge badge-outline">Transferring</span>
              </div>
            </div>
          </div>
        </div>

        <!-- Stats Grid -->
        <div class="stats-grid">
          <div class="card stat-card" v-for="stat in stats" :key="stat.label">
            <p class="stat-label">{{ stat.label }}</p>
            <div class="stat-value-row">
              <span :class="['stat-big', stat.color]">{{ stat.value }}</span>
              <span v-if="stat.unit" class="stat-unit">{{ stat.unit }}</span>
            </div>
            <p :class="['stat-sub', stat.subColor]">{{ stat.sub }}</p>
          </div>
        </div>

        <!-- Chart -->
		<div class="card chart-card">
		<p class="eyebrow">TODAY'S ENERGY FLOW</p>
		<div class="chart-wrap">
			<Line :key="chartKey" :data="chartData" :options="chartOptions" />
		</div>
		</div>


		<!-- Transfer Analytics -->
		<div class="card analytics-card">
		<p class="eyebrow">TRANSFER ANALYTICS</p>

		<div class="analytics-header">
			<div>
			<p class="analytics-label">TODAY'S TRANSACTIONS</p>
			<p class="analytics-big">{{ transactions.length }}</p>
			</div>
			<div class="analytics-right">
			<p class="analytics-label">TOTAL VOLUME</p>
			<p class="analytics-big text-green">
  					{{ totalVolume }} <span class="analytics-unit">kWh</span>
			</p>
			</div>
		</div>

		<div v-if="transactions.length === 0" class="tx-empty">
			<span class="waiting-dot" />
			Listening for on-chain settlements…
			<div v-if ="error" class="error-message">Error: {{ error }}</div>
		</div>

		<div v-else class="tx-list">
			<div class="tx-item" v-for="tx in transactions" :key="tx.batchId ?? tx.timestamp.getTime()">
			<div class="tx-left">
				<p class="tx-route">{{ tx.from }} → {{ tx.to }}</p>
				<p class="tx-time">{{ tx.timestamp.toLocaleString() }}</p>
			</div>
			<div class="tx-right">
				<p class="tx-kwh">{{ formatWatts(tx.amount) }}</p>
				<div class="tx-bar-wrap">
				<div class="tx-bar" :style="{ width: `${(Number(tx.amount) / maxAmount) * 100}%` }" />
				</div>
				<span class="tx-badge">verified</span>
			</div>
			</div>
		</div>
		</div>
      </div>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { ref, computed, watch , onMounted} from 'vue'
import { Chart as ChartJS, Title, Tooltip, Legend, LineElement, CategoryScale, LinearScale, Filler, PointElement } from 'chart.js'
import { Line } from 'vue-chartjs'
import { useHouseholdWebSocket } from '@/composables/useHouseholdWebSocket'
import { useEnergySettlement, formatWatts } from '@/composables/useWeb3';
import type { EnergySettlement } from '@/composables/useWeb3'
import { logOutOutline, settingsOutline } from 'ionicons/icons'
import { useRouter } from 'vue-router'
import { menuController } from '@ionic/vue'
import WalletConnectButton from '@/component/WalletConnectButton.vue'
import { useTokensBalance } from '../composables/useTokensBalance';
import { useOnboarding } from '../composables/useOnboarding';
import { useWallet } from '../composables/useWallet';

const { checkAllowance } = useOnboarding();

const { pbalance, ebalance, loading, errorBalance, fetchPaymentTokenBalanceByHouseholdId, fetchEnergyTokenBalanceByHousholdId } = useTokensBalance();
console.log('HomePage.vue - balance:', pbalance.value, 'loading:', loading.value);

const { isConnected } = useWallet();
const router = useRouter();

const householdId = ref<string>('')

const settingsMenuRef = ref<HTMLIonMenuElement | null>(null);


const handleLogout = async () =>  {
	localStorage.clear()
	await menuController.close('settingsMenu')
	await router.replace('/login')
};

function openSettings() {
	console.log('openSettings called');
	if (settingsMenuRef.value)
		settingsMenuRef.value.open();
	else
		menuController.toggle('settingsMenu');
}

onMounted(async () => {
	menuController.enable(true, 'settingsMenu');
	householdId.value = localStorage.getItem('householdID') || 'HH-0000'
	listenToEnergyEvents();
	// await fetchPaymentTokenBalanceByHouseholdId(householdId.value);
	// await fetchEnergyTokenBalanceByHousholdId(householdId.value);
});

watch(isConnected, async (connected) => {
  if (connected) {
	console.log('Wallet connected, fetching balances...');
	const { paymentTokenApproved, energyTokenApproved } = await checkAllowance();
	console.log('Payment Token Approved:', paymentTokenApproved, 'Energy Token Approved:', energyTokenApproved);
	await fetchPaymentTokenBalanceByHouseholdId(householdId.value);
	await fetchEnergyTokenBalanceByHousholdId(householdId.value);
  }
})

const { error, latestStatus, listenToEnergyEvents } = useEnergySettlement();
const transactions = ref<EnergySettlement[]>([])
const totalVolume = computed(() =>
  (transactions.value.reduce((sum, tx) => sum + Number(tx.amount), 0) / 1000).toFixed(2)
)

const maxAmount = computed(() =>
	Math.max(...transactions.value.map(tx => Number(tx.amount)), 1)
)

watch(latestStatus, (event) => {
	if (!event) return
	transactions.value = [event, ...transactions.value].slice(0, 50) // keep last 50
})



const { latestData } = useHouseholdWebSocket(householdId, 'http://localhost:3000')
ChartJS.register(Title, Tooltip, Legend, LineElement, Filler, CategoryScale, LinearScale, PointElement)
// ── Stats (static for now) ──
const stats = [
  { label: 'TRANSFERRED', value: '18.6', unit: 'kWh', sub: '↑ 12% vs yesterday', color: '',       subColor: 'text-green'  },
  { label: 'SCORE',       value: '847',  unit: '',    sub: '↑ 23 pts today',     color: 'purple',  subColor: 'text-green'  },
  { label: 'HOUSEHOLDS',  value: '6',    unit: '',    sub: '3 receiving now',     color: '',        subColor: 'text-muted'  },
  { label: 'DAY STREAK',  value: '14',   unit: '',    sub: 'Personal best!',      color: 'orange',  subColor: 'text-orange' },
]

// ── Chart state ──
const labels          = ref<string[]>([])
const generationData  = ref<number[]>([])
const consumptionData = ref<number[]>([])
const chartKey        = ref(0)


watch(
  () => [latestData.value?.generation, latestData.value?.consumption] as const,
  ([gen, cons]) => {
    if (gen == null || cons == null) return
    const t = new Date().toLocaleTimeString()
    labels.value          = [...labels.value,          t          ].slice(-20)
    generationData.value  = [...generationData.value,  Number(gen)].slice(-20)
    consumptionData.value = [...consumptionData.value, Number(cons)].slice(-20)
    chartKey.value++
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
        const g = ctx.chart.ctx.createLinearGradient(0, 0, 0, 180)
        g.addColorStop(0, 'rgba(0,232,122,0.35)')
        g.addColorStop(1, 'rgba(0,232,122,0.00)')
        return g
      },
      tension: 0.5,
      fill: true,
      pointRadius:          (ctx: any) => ctx.dataIndex === ctx.dataset.data.length - 1 ? 5 : 0,
      pointBackgroundColor: '#00e87a',
      pointBorderColor:     '#0a0f0d',
      pointBorderWidth:     2,
      pointHoverRadius:     6,
    },
    {
      label: 'Consumption',
      data: consumptionData.value,
      borderColor: 'rgba(100,180,255,0.5)',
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
  maintainAspectRatio: true,
  aspectRatio: 3.5,
  animation: { duration: 600, easing: 'easeInOutQuart' as const },
  plugins: {
    legend: {
      display: true,
      position: 'bottom' as const,
      labels: { color: '#4d6657', font: { family: 'Space Mono, monospace', size: 10 }, boxWidth: 24, boxHeight: 2, padding: 16 }
    },
    tooltip: {
      backgroundColor: '#111714',
      borderColor: 'rgba(0,232,122,0.15)',
      borderWidth: 1,
      titleColor: '#4d6657',
      bodyColor: '#e8f5ee',
      titleFont: { family: 'Space Mono, monospace', size: 10 },
      bodyFont:  { family: 'Space Mono, monospace', size: 11 },
      padding: 10,
      callbacks: { label: (ctx: any) => ` ${ctx.parsed.y} kWh` }
    },
    title: { display: false }
  },
  scales: {
    x: {
      grid:   { color: 'rgba(255,255,255,0.03)' },
      ticks:  { color: '#3a5447', font: { family: 'Space Mono, monospace', size: 9 }, maxTicksLimit: 6 },
      border: { display: false }
    },
    y: {
      beginAtZero: true,
      grid:   { color: 'rgba(255,255,255,0.04)' },
      ticks:  { color: '#3a5447', font: { family: 'Space Mono, monospace', size: 9 }, maxTicksLimit: 4, callback: (v: any) => `${v} kW` },
      border: { display: false }
    }
  }
}
</script>

<style scoped>
@import url('https://fonts.googleapis.com/css2?family=Space+Mono:wght@400;700&family=DM+Sans:wght@400;500;600&display=swap');

/* Tokens */
ion-toolbar  { --background: #0B0E18; --border-color: transparent; }
ion-content  { --background: #0B0E18; --color: #e8f5ee; font-family: 'DM Sans', sans-serif; }

/* Header */
.header-title { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; padding: 8px 0; }
.title-text   { font-size: 20px; font-weight: 700; color: #e8f5ee; letter-spacing: -0.3px; font-family: 'DM Sans', sans-serif; }
.live-badge   { display: flex; align-items: center; gap: 5px; font-size: 11px; color: #4d6657; font-family: 'Space Mono', monospace; text-transform: uppercase; letter-spacing: 0.5px; }
.live-dot     { width: 6px; height: 6px; border-radius: 50%; background: #00e87a; box-shadow: 0 0 6px #00e87a; animation: pulse 2s ease-in-out infinite; }
@keyframes pulse { 0%,100% { opacity:1; transform:scale(1); } 50% { opacity:0.5; transform:scale(0.8); } }

/* Shared card */
.card        { border-radius: 16px; padding: 16px; margin-bottom: 12px; border: 1px solid rgba(0,232,122,0.08); }
.live-card   { background: #0B161D; }
.stat-card   { background: #1C2030; border-radius: 14px; padding: 14px; }
.chart-card  { background: #141720; }
.eyebrow     { font-family: 'Space Mono', monospace; font-size: 10px; color: #4d6657; letter-spacing: 1px; margin: 0 0 10px; }

/* Gauge */
.live-row    { display: flex; align-items: center; gap: 16px; }
.gauge-wrap  { position: relative; width: 80px; height: 80px; flex-shrink: 0; }
.gauge-svg   { width: 80px; height: 80px; transform: rotate(-90deg); }
.gauge-bg    { fill: none; stroke: #1a3d2b; stroke-width: 6; }
.gauge-fill  { fill: none; stroke: #00e87a; stroke-width: 6; stroke-linecap: round; filter: drop-shadow(0 0 4px #00e87a); transition: stroke-dasharray 0.6s ease; }
.gauge-label { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; }
.gauge-pct   { font-family: 'Space Mono', monospace; font-size: 14px; font-weight: 700; color: #00e87a; line-height: 1; }
.gauge-sub   { font-size: 9px; color: #4d6657; font-family: 'Space Mono', monospace; }

/* Production info */
.live-info       { flex: 1; }
.live-kwh        { display: flex; align-items: baseline; gap: 4px; margin-bottom: 4px; }
.kwh-value       { font-family: 'Space Mono', monospace; font-size: 36px; font-weight: 700; color: #00e87a; text-shadow: 0 0 16px rgba(0,232,122,0.4); line-height: 1; }
.kwh-unit        { font-size: 14px; color: #e8f5ee; }
.consumption-line         { font-size: 13px; color: #4d6657; margin: 0 0 8px; }
.consumption-line strong  { color: #e8f5ee; font-weight: 500; }
.badges          { display: flex; gap: 8px; flex-wrap: wrap; }
.badge           { font-family: 'Space Mono', monospace; font-size: 10px; padding: 4px 10px; border-radius: 20px; letter-spacing: 0.3px; }
.badge-green     { background: rgba(0,232,122,0.15); color: #00e87a; border: 1px solid rgba(0,232,122,0.25); }
.badge-outline   { background: transparent; color: #4d6657; border: 1px solid #2a4035; }

/* Stats */
.stats-grid      { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 12px; }
.stat-label      { font-family: 'Space Mono', monospace; font-size: 9px; color: #4d6657; letter-spacing: 1px; margin: 0 0 6px; }
.stat-value-row  { display: flex; align-items: baseline; gap: 3px; margin-bottom: 4px; }
.stat-big        { font-family: 'Space Mono', monospace; font-size: 28px; font-weight: 700; color: #e8f5ee; line-height: 1; }
.stat-big.purple { color: #a78bfa; }
.stat-big.orange { color: #f59e0b; }
.stat-unit       { font-size: 11px; color: #4d6657; }
.stat-sub        { font-size: 11px; margin: 0; }
.text-green      { color: #00e87a; }
.text-orange     { color: #f59e0b; }
.text-muted      { color: #4d6657; }
.chart-wrap {
  width: 100%;
  max-height: 180px;
  overflow: hidden;
}

.chart-wrap canvas {
  width: 100% !important;
  max-height: 180px !important;
}

/* Transfer Analytics */
.analytics-card    { background: #0d1117; }
.analytics-header  { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 16px; padding-bottom: 12px; border-bottom: 1px solid rgba(0,232,122,0.07); }
.analytics-label   { font-family: 'Space Mono', monospace; font-size: 9px; color: #3a5447; letter-spacing: 1px; margin: 0 0 4px; }
.analytics-big     { font-family: 'Space Mono', monospace; font-size: 28px; font-weight: 700; color: #e8f5ee; line-height: 1; margin: 0; }
.analytics-right   { text-align: right; }
.analytics-unit    { font-size: 14px; color: #e8f5ee; font-weight: 400; }


/* Logout button styles */
.logout-btn {
  --color: #4d6657;
  --color-hover: #00e87a;
  --padding-start: 8px;
  --padding-end: 8px;
  margin-right: 8px;
  transition: all 0.2s ease;
}

.logout-btn:hover {
  --color: #00e87a;
  transform: scale(1.05);
}

.logout-btn ion-icon {
  font-size: 22px;
}



/* Transaction rows */
.tx-list   { display: flex; flex-direction: column; gap: 14px; }
.tx-item   { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
.tx-left   { flex: 1; }
.tx-route  { font-family: 'Space Mono', monospace; font-size: 12px; color: #e8f5ee; margin: 0 0 3px; font-weight: 700; }
.tx-time   { font-family: 'Space Mono', monospace; font-size: 9px; color: #3a5447; margin: 0; }
.tx-right  { display: flex; flex-direction: column; align-items: flex-end; gap: 4px; min-width: 80px; }
.tx-kwh    { font-family: 'Space Mono', monospace; font-size: 13px; font-weight: 700; color: #00e87a; margin: 0; }
.tx-bar-wrap { width: 80px; height: 3px; background: rgba(0,232,122,0.08); border-radius: 2px; overflow: hidden; }
.tx-bar    { height: 100%; background: #00e87a; border-radius: 2px; transition: width 0.6s ease; box-shadow: 0 0 6px rgba(0,232,122,0.4); }
.tx-badge  { font-family: 'Space Mono', monospace; font-size: 8px; color: #00e87a; background: rgba(0,232,122,0.1); border: 1px solid rgba(0,232,122,0.2); padding: 2px 7px; border-radius: 10px; letter-spacing: 0.5px; }
</style>