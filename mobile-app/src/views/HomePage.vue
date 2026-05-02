<template>
  <ion-page>
    <ion-header>
      <ion-toolbar>
        <ion-title>My Energy Status</ion-title>
      </ion-toolbar>
    </ion-header>
    
    <ion-content class="ion-padding">
      <ion-card>
        <ion-card-header>
          <ion-card-title>Household: {{ householdId }}</ion-card-title>
          <ion-card-subtitle>
            WebSocket: {{ isConnected ? '🟢 Live' : '🔴 Offline' }}
          </ion-card-subtitle>
        </ion-card-header>
        
        <ion-card-content v-if="latestData">
          <ion-list>
            <ion-item>
              <ion-label>Consumption</ion-label>
              <ion-badge slot="end" color="danger">{{ latestData.consumption }} kW</ion-badge>
            </ion-item>
            <ion-item>
              <ion-label>Generation</ion-label>
              <ion-badge slot="end" color="success">{{ latestData.generation }} kW</ion-badge>
            </ion-item>
            <ion-item>
              <ion-label>Net Balance</ion-label>
              <ion-badge :color="latestData.net >= 0 ? 'success' : 'danger'">
                {{ latestData.net }} kW ({{ latestData.net >= 0 ? 'Surplus' : 'Deficit' }})
              </ion-badge>
            </ion-item>
          </ion-list>
        </ion-card-content>
        
        <ion-card-content v-else>
          <ion-text color="medium">Waiting for first update...</ion-text>
        </ion-card-content>
      </ion-card>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { useHouseholdWebSocket } from '@/composables/useHouseholdWebSocket';

// This would come from authentication / route param
const householdId = 'consumer_1';  // or from props / store
const serverUrl = 'http://localhost:3000';

const { isConnected, latestData } = useHouseholdWebSocket(householdId, serverUrl);
</script>