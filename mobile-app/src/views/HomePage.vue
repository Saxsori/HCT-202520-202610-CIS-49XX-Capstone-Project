<style scoped>
  .example-content {
    display: flex;
    align-items: center;
    justify-content: center;
    height: 100%;
  }
</style>

<template>
  <ion-page>
    <ion-header>
      <ion-toolbar>
        <ion-title>Home</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <div>Home content</div>
	  <p v-if="user">Welcome, {{ user.household_id }}!</p>
	  <ion-button @click="onLogout">Logout</ion-button>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { IonHeader, IonToolbar, IonTitle, IonContent, IonPage, IonButton } from '@ionic/vue';
import { useAuth } from '@/composables/useAuth';
import { useRouter } from 'vue-router';

const { user, logout } = useAuth();
const router = useRouter();

async function onLogout() {
	await logout();
	router.push('/login');
}
</script>