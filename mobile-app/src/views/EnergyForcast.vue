
<template>
  <ion-page>
    <main-header header-title="Energy Forecast" />

    <ion-content class="ion-padding">
      <energy-status />

       <energy-forecast-chart />
      
      <PricingChart />
      <energy-hourly-forecast />

      
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue';
import { IonContent, IonPage } from '@ionic/vue';

import MainHeader from '@/components/MainHeader.vue';
import EnergyStatus from '@/components/energyforecast/EnergyStatus.vue';
import EnergyForecastChart from '@/components/energyforecast/EnergyForecastChart.vue';
import EnergyHourlyForecast from '@/components/energyforecast/EnergyHourlyForecast.vue';
import PricingChart from '@/components/energyforecast/PricingChart.vue';

import { useEnergyForecast } from '@/composables/useEnergyForecast';
import { useCommunityForecast } from '@/composables/useCommunityForecast';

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
 