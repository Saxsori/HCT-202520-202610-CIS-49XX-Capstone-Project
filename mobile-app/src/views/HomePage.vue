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
          {{ currentMessage || 'Loading...' }}
        </ion-card-content>
      </ion-card>

      <ion-item>
        <ion-label position="stacked">New Message</ion-label>
        <ion-input v-model="newMessage"></ion-input>
      </ion-item>

      <ion-button expand="block" @click="updateMessage" :disabled="loading">
        Update Message
      </ion-button>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { IonPage, IonHeader, IonToolbar, IonTitle, IonContent, 
         IonCard, IonCardHeader, IonCardTitle, IonCardContent,
         IonItem, IonLabel, IonInput, IonButton } from '@ionic/vue';
import { useWeb3 } from '@/composables/useWeb3';

const { currentMessage, loading, getMessage, setMessage, listenToMessages } = useWeb3();
const newMessage = ref('');
const privateKey = '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d';

onMounted(async () => {
  await getMessage();
  listenToMessages();
});

const updateMessage = async () => {
  await setMessage(newMessage.value, privateKey);
  newMessage.value = '';
};
</script>