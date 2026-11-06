<template>
  <ion-page>
	<main-header header-title="Energy Dashboard" />
	
    <ion-content id="main-content" class="ion-padding">
		<live-production-card />
		<energy-summary-card />
		<energy-chart />
		<transfer-analytics-card />
	</ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { IonContent, IonPage } from '@ionic/vue';
import MainHeader from '@/components/MainHeader.vue';
import LiveProductionCard from '@/components/dashboard/LiveProductionCard.vue';
import EnergySummaryCard from '@/components/dashboard/EnergySummaryCard.vue';
import EnergyChart from '@/components/dashboard/EnergyChart.vue';
import TransferAnalyticsCard from '@/components/dashboard/TransferAnalyticsCard.vue';

</script>


