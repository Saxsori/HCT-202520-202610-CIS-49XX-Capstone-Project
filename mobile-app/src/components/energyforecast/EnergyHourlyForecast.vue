<template>
  <!-- <div v-if="hasForecast">
    <p class="section-label">FORECAST BREAKDOWN</p>

    <ion-card>
      <ion-list lines="full">
        <ion-item v-for="row in rows" :key="row.time" :class="{ 'is-now': row.isNow }">
          <ion-label>
            <h3 :class="{ 'text-danger': row.isDeficit }">
              {{ row.label }}

              <ion-badge v-if="row.isNow" color="primary" class="now-tag">
                NOW
              </ion-badge>

              <span v-if="row.isDeficit" aria-hidden="true">⚠️</span>
            </h3>

            <p>{{ row.gen }} gen · {{ row.used }} used</p>
          </ion-label>

          <div slot="end" class="text-right">
            <p class="breakdown-val" :class="row.isDeficit ? 'text-danger' : 'text-primary'">
              {{ row.balance }} kWh
            </p>

            <ion-badge :color="row.isDeficit ? 'danger' : 'primary'">
              {{ row.isDeficit ? 'deficit' : 'surplus' }}
            </ion-badge>
          </div>
        </ion-item>
      </ion-list>
    </ion-card>
  </div> -->
</template>

<!-- <script setup lang="ts">
import { computed } from 'vue';
import { IonCard, IonList, IonItem, IonLabel, IonBadge } from '@ionic/vue';
import { useEnergyForecast } from '@/composables/useEnergyForecast';

const { hours, hasForecast, period } = useEnergyForecast();

// Format to 3 decimals, only at the very end
const fmt = (n: number) => n.toFixed(3);

function hourLabel(time: string) {
  const date = new Date(time);
  if (period.value === 'today') {
    return date.toLocaleTimeString('en-US', { hour: 'numeric' });
  }
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function isCurrentHour(time: string) {
  if (period.value !== 'today') return false;
  const now = new Date();
  const t = new Date(time);
  return (
    now.getFullYear() === t.getFullYear() &&
    now.getMonth() === t.getMonth() &&
    now.getDate() === t.getDate() &&
    now.getHours() === t.getHours()
  );
}

const rows = computed(() =>
  hours.value.map((h) => {
    // Subtract the raw numbers first, round only at the end
    const balance = Number(h.energy_balance ?? (h.predicted_generation - h.predicted_consumption));

    return {
      time: h.time,
      label: hourLabel(h.time),
      isNow: isCurrentHour(h.time),
      isDeficit: balance < 0,
      gen: fmt(h.predicted_generation),
      used: fmt(h.predicted_consumption),
      balance: fmt(Math.abs(balance)),
    };
  })
);
</script>

<style scoped>
.section-label { font-size: 11px; font-weight: 700; color: var(--ion-color-medium); letter-spacing: 1.2px; margin: 20px 4px 8px; }
.breakdown-val { font-size: 15px; font-weight: 700; margin: 0 0 4px; }
.text-primary { color: var(--ion-color-primary); }
.text-danger { color: var(--ion-color-danger); }
.text-right { text-align: right; }
.now-tag { font-size: 9px; margin-left: 6px; }
ion-item.is-now { --background: rgba(var(--ion-color-primary-rgb), 0.06); }
</style> --> 