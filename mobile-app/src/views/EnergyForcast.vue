<template>
  <ion-page>
    <main-header header-title="Energy Forecast" />

    <ion-content class="ion-padding">
      <energy-status />
      <energy-forecast-chart />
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
import { useEnergyForecast } from '@/composables/useEnergyForecast';

const { loadForecast, startAutoRefresh, stopAutoRefresh } = useEnergyForecast();

onMounted(async () => {
  await loadForecast(true);
  startAutoRefresh();
});

onUnmounted(stopAutoRefresh);
</script>