<template>
  <ion-page>
    <ion-header>
      <ion-toolbar>
        <ion-title>Message Listener</ion-title>
      </ion-toolbar>
    </ion-header>

    <ion-content class="ion-padding">
      <ion-card>
        <ion-card-header>
          <ion-card-title>Current Message</ion-card-title>
        </ion-card-header>
        <ion-card-content>
			<div v-if="latestStatus">
				<p><strong>Generation:</strong> {{ latestStatus.generation }} kWh</p>
				<p><strong>Consumption:</strong> {{ latestStatus.consumption }} kWh </p>

				<p><strong>Timestamp:</strong> {{ new Date(latestStatus.timestamp * 1000).toLocaleString() }}</p>
			</div>
        </ion-card-content>
      </ion-card>

      <!-- <ion-item>
        <ion-label position="stacked">New Message</ion-label>
        <ion-input v-model="newMessage"></ion-input>
      </ion-item> -->

      <!-- <ion-button expand="block" @click="updateMessage" :disabled="loading">
        Update Message
      </ion-button> -->
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { IonPage, IonHeader, IonToolbar, IonTitle, IonContent, 
         IonCard, IonCardHeader, IonCardTitle, IonCardContent,
         IonItem, IonLabel, IonInput, IonButton } from '@ionic/vue';
import { useEnergyTracker } from '@/composables/useWeb3';

const { latestStatus, listenToEnergyEvents, stopListening } = useEnergyTracker();
const newMessage = ref('');
const privateKey = '0xc526ee95bf44d8fc405a158bb884d9d1238d99f0612e9f33d006bb0789009aaa';

onMounted(async () => {
//   await getMessage();
  listenToEnergyEvents();
});

// const updateMessage = async () => {
//   await setMessage(newMessage.value, privateKey);
//   newMessage.value = '';
// };
</script>