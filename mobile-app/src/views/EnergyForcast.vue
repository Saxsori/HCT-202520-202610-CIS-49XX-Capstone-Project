<template>
  <ion-page>
    <ion-header>
      <ion-toolbar>
        <ion-buttons slot="start">
          <ion-button aria-label="Back to Energy Status" @click="goBack">
            <ion-icon slot="icon-only" :icon="arrowBackOutline" />
          </ion-button>
        </ion-buttons>
        <ion-title>Energy Forecast</ion-title>
      </ion-toolbar>
    </ion-header>

    <ion-content class="ion-padding">
      <energy-status />
      <energy-forecast-chart />
      <PricingChart />
      <!-- <energy-hourly-forecast /> -->
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue';
import {
  IonPage, IonHeader, IonToolbar, IonButtons, IonButton, IonTitle,
  IonContent, IonIcon, useIonRouter,
} from '@ionic/vue';
import { arrowBackOutline } from 'ionicons/icons';

import EnergyStatus from '@/components/energyforecast/EnergyStatus.vue';
import EnergyForecastChart from '@/components/energyforecast/EnergyForecastChart.vue';
import EnergyHourlyForecast from '@/components/energyforecast/EnergyHourlyForecast.vue';
import PricingChart from '@/components/energyforecast/PricingChart.vue';

import { useEnergyForecast } from '@/composables/useEnergyForecast';
import { useCommunityForecast } from '@/composables/useCommunityForecast';

const ionRouter = useIonRouter();

// Back to Energy Status; falls back to the route if there is no history
// (e.g. the page was opened directly or refreshed)
function goBack() {
  if (ionRouter.canGoBack()) ionRouter.back();
  else ionRouter.navigate('/energy-status', 'back', 'replace');
}

const {
  loadForecast,
  startAutoRefresh,
  stopAutoRefresh,
} = useEnergyForecast();

const {
  loadCommunityForecast,
  startAutoRefresh: startPriceAutoRefresh,
  stopAutoRefresh: stopPriceAutoRefresh,
} = useCommunityForecast();

onMounted(async () => {
  // Load both forecasts at the same time. Each handles its own errors,
  // so one failing never blocks the other.
  await Promise.all([loadForecast(), loadCommunityForecast()]);

  startAutoRefresh();
  startPriceAutoRefresh();
});

onUnmounted(() => {
  stopAutoRefresh();
  stopPriceAutoRefresh();
});
</script>

<style scoped>
ion-toolbar ion-button { --color: var(--ion-color-primary); }
</style>