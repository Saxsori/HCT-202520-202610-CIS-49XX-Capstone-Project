<template>
  <ion-header :translucent="false">
    <ion-toolbar>
      <ion-title class="header-title">
        <span class="title-text">{{ props.headerTitle }}</span>
        <span class="live-badge">
          <span class="live-dot"/>
          {{ user?.household_id }} · Live
        </span>
      </ion-title>
		<ion-button slot="end" fill="clear" color="medium" @click="onLogout">
			<ion-icon :icon="logOutOutline" slot="icon-only" />
		</ion-button>
    </ion-toolbar>
  </ion-header>
</template>

<script setup lang="ts">
import { IonHeader, IonToolbar, IonTitle, IonButton, IonIcon } from '@ionic/vue';
import { useRouter } from 'vue-router';
import { useAuth } from '@/composables/useAuth';
import { logOutOutline } from 'ionicons/icons';

const { user, logout } = useAuth();
const router = useRouter();

const props = defineProps<{
	headerTitle?: string;
}>();

async function onLogout() {
	await logout();
	router.push('/login');
}
</script>

<style scoped>
.header-title { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; padding: 8px 0; margin-left: 10px; }
.title-text   { font-size: 20px; font-weight: 700; letter-spacing: -0.3px; }
.live-badge   { display: flex; align-items: center; gap: 5px; font-size: 11px; color: var(--ion-color-medium); text-transform: uppercase; letter-spacing: 0.5px; }
.live-dot     { width: 6px; height: 6px; border-radius: 50%; background: var(--ion-color-primary); box-shadow: 0 0 6px var(--ion-color-primary); animation: pulse 2s ease-in-out infinite; }
@keyframes pulse { 0%,100% { opacity:1; transform:scale(1); } 50% { opacity:0.5; transform:scale(0.8); } }
</style>