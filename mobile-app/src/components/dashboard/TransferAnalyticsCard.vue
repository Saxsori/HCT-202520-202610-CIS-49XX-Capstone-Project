<template>
  <ion-card>
    <ion-card-content>
      <p class="eyebrow">LIVE TRANSACTIONS</p>

      <div class="analytics-header">
        <div>
          
          <p class="analytics-big">{{ transactions.length }}</p>
        </div>
        <div class="analytics-right">
          <p class="analytics-label">TOTAL VOLUME</p>
          <p class="analytics-big text-primary">
            {{ totalVolume }} <span class="analytics-unit">kWh</span>
          </p>
        </div>
      </div>

      <div v-if="transactions.length === 0" class="tx-empty">
        <span class="waiting-dot" />
        Listening for on-chain settlements…
        <p v-if="error" class="error-message">Error: {{ error }}</p>
      </div>

      <div v-else class="tx-list tx-scroll">
        <div
          class="tx-item"
          v-for="tx in transactions"
          :key="tx.batchId ?? tx.timestamp.getTime()"
        >
          <div class="tx-left">
            <p class="tx-route">{{ tx.from }} → {{ tx.to }}</p>
            <p class="tx-time">{{ tx.timestamp.toLocaleString() }}</p>
          </div>
          <div class="tx-right">
			<p class="tx-kwh">{{ formatKwh(tx.amount) }}</p>
            <div class="tx-bar-wrap">
			<div class="tx-bar" :style="{ width: `${(toKwh(tx.amount) / maxAmount) * 100}%` }" />
            </div>
            <ion-badge color="primary" class="tx-badge">verified</ion-badge>
          </div>
        </div>
      </div>
    </ion-card-content>
  </ion-card>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue';
import { IonCard, IonCardContent, IonBadge } from '@ionic/vue';
import { useEnergySettlement, formatKwh, toKwh } from '@/composables/useWeb3';
import type { EnergySettlement } from '@/composables/useWeb3';
import { ethers } from 'ethers';


const { error, latestStatus, listenToEnergyEvents } = useEnergySettlement();
const transactions = ref<EnergySettlement[]>([]);

const totalVolume = computed(() => {
	const totalWei = transactions.value.reduce((sum, tx) => sum + tx.amount, 0n); // sum as bigint
	return Number(ethers.formatUnits(totalWei, 18)).toFixed(4);
});

const maxAmount = computed(() =>
	Math.max(...transactions.value.map(tx => toKwh(tx.amount)), Number.EPSILON)
);

watch(latestStatus, (event) => {
	if (!event) return;
	transactions.value = [event, ...transactions.value].slice(0, 50);
});

onMounted(() => {
	listenToEnergyEvents();
});
</script>

<style scoped>
.eyebrow { font-size: 10px; color: var(--ion-color-medium); letter-spacing: 1px; margin: 0 0 10px; }

.analytics-header  { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 16px; padding-bottom: 12px; border-bottom: 1px solid var(--ion-border-color); }
.analytics-label   { font-size: 9px; color: var(--ion-color-medium); letter-spacing: 1px; margin: 0 0 4px; }
.analytics-big     { font-size: 28px; font-weight: 700; line-height: 1; margin: 0; }
.analytics-right   { text-align: right; }
.analytics-unit    { font-size: 14px; font-weight: 400; }
.text-primary      { color: var(--ion-color-primary); }

.error-message { color: var(--ion-color-danger); font-size: 12px; margin-top: 6px; }

/* Transaction rows */
.tx-list   { display: flex; flex-direction: column; gap: 14px; }
.tx-item   { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
.tx-left   { flex: 1; }
.tx-route  { font-size: 12px; margin: 0 0 3px; font-weight: 700; }
.tx-time   { font-size: 9px; color: var(--ion-color-medium); margin: 0; }
.tx-right  { display: flex; flex-direction: column; align-items: flex-end; gap: 4px; min-width: 80px; }
.tx-kwh    { font-size: 13px; font-weight: 700; color: var(--ion-color-primary); margin: 0; }
.tx-bar-wrap { width: 80px; height: 3px; background: var(--ion-border-color); border-radius: 2px; overflow: hidden; }
.tx-bar    { height: 100%; background: var(--ion-color-primary); border-radius: 2px; transition: width 0.6s ease; }
.tx-badge  { font-size: 8px; letter-spacing: 0.5px; }
.tx-scroll { max-height: 320px; overflow-y: auto; padding-right: 4px; -webkit-overflow-scrolling: touch; }
.tx-scroll { overscroll-behavior: contain; }
</style>