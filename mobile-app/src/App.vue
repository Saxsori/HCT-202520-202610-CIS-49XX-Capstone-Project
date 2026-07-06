<template>
  <ion-app>
    <ion-tabs>
      <ion-tab-bar slot="bottom">
        <ion-tab-button tab="home" href="/home">
          <ion-icon :icon="home" />
          <ion-label>Home</ion-label>
        </ion-tab-button>

        <ion-tab-button tab="ranking" href="/ranking">
          <ion-icon :icon="trophy" />
          <ion-label>Ranking</ion-label>
        </ion-tab-button>

        <ion-tab-button tab="ai-recommendation" href="/ai-recommendation">
          <ion-icon :icon="bulb" />
          <ion-label>AI Recommendations</ion-label>
        </ion-tab-button>

        <ion-tab-button tab="energy-forecast" href="/energy-forcast">
          <ion-icon :icon="statsChart" />
          <ion-label>Forecast</ion-label>
        </ion-tab-button>
      </ion-tab-bar>

      <ion-router-outlet />
    </ion-tabs>
  </ion-app>
</template>

<script setup lang="ts">
import { IonApp, IonTabs, IonTabBar, IonTabButton, IonIcon, IonLabel, IonRouterOutlet } from '@ionic/vue';
import { home, trophy, bulb, trendingUp, statsChart, colorWand, telescope } from 'ionicons/icons';
</script>

<style scoped>
ion-tab-bar {
  --background: #12151e;
  --color: #4a5568;
  --color-selected: #2dff6e;
  border-top: 1px solid #1e2336;
  height: 64px;
  padding-bottom: env(safe-area-inset-bottom);
}

ion-tab-button {
  --ripple-color: #2dff6e;
  background: transparent;
}

ion-icon {
  font-size: 22px;
}

ion-label {
  font-size: 10px;
  font-weight: 600;
  margin-top: 4px;
  letter-spacing: 0.3px;
}
</style>