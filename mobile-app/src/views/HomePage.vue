<template>
  <ion-page>
	<main-header header-title="Energy Dashboard" />

    <ion-content class="ion-padding">
    	<live-production-card />
		<stats-grid />
		<energy-chart />
		<transfer-analytics-card />
	</ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { IonCard, IonContent, IonPage, IonCardContent } from '@ionic/vue';
import MainHeader from '@/components/MainHeader.vue';
import { useAuth } from '@/composables/useAuth';
import { ref, computed } from 'vue';
import LiveProductionCard from '@/components/dashboard/LiveProductionCard.vue';
import StatsGrid from '@/components/dashboard/StatsGrid.vue';
import EnergyChart from '@/components/dashboard/EnergyChart.vue';
import TransferAnalyticsCard from '@/components/dashboard/TransferAnalyticsCard.vue';

const { user } = useAuth();
const householdId = ref(user?.value?.household_id || '');
</script>


