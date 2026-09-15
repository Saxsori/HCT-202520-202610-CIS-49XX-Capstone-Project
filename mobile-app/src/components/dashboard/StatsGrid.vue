<template>
  <ion-grid class="stats-grid">
    <ion-row>
      <ion-col size="6" v-for="stat in stats" :key="stat.label">
        <ion-card class="stat-card">
          <ion-card-content>
            <p class="stat-label">{{ stat.label }}</p>
            <div class="stat-value-row">
              <span class="stat-big" :style="{ color: stat.color }">{{ stat.value }}</span>
              <span v-if="stat.unit" class="stat-unit">{{ stat.unit }}</span>
            </div>
            <p class="stat-sub" :style="{ color: stat.subColor }">{{ stat.sub }}</p>
          </ion-card-content>
        </ion-card>
      </ion-col>
    </ion-row>
  </ion-grid>
</template>

<script setup lang="ts">
import { IonGrid, IonRow, IonCol, IonCard, IonCardContent } from '@ionic/vue';
import { computed } from 'vue';
import { getCssVar } from '@/utils/theme';

// ? Note: Hardcoded stats for now, but could be dynamic in the future
const stats = computed(() => [
  { label: 'TRANSFERRED', value: '18.6', unit: 'kWh', sub: '↑ 12% vs yesterday', color: getCssVar('--ion-text-color'), subColor: getCssVar('--ion-color-primary') },
  { label: 'SCORE',       value: '847',  unit: '',    sub: '↑ 23 pts today',      color: getCssVar('--chart-3'),         subColor: getCssVar('--ion-color-primary') },
  { label: 'HOUSEHOLDS',  value: '6',    unit: '',    sub: '3 receiving now',     color: getCssVar('--ion-text-color'),  subColor: getCssVar('--ion-color-medium') },
  { label: 'DAY STREAK',  value: '14',   unit: '',    sub: 'Personal best!',      color: getCssVar('--chart-5'),         subColor: getCssVar('--chart-5') },
]);
</script>

<style scoped>
.stats-grid      { --ion-grid-column-padding: 5px; margin-bottom: 4px; }
.stat-card       { margin: 0; }
.stat-label      { font-size: 9px; color: var(--ion-color-medium); letter-spacing: 1px; margin: 0 0 6px; }
.stat-value-row  { display: flex; align-items: baseline; gap: 3px; margin-bottom: 4px; }
.stat-big        { font-size: 28px; font-weight: 700; line-height: 1; }
.stat-unit       { font-size: 11px; color: var(--ion-color-medium); }
.stat-sub        { font-size: 11px; margin: 0; }
</style>