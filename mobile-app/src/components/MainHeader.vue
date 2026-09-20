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

		<!-- <ion-button slot="end" fill="clear" color="medium" @click="onLogout">
			<ion-icon :icon="logOutOutline" slot="icon-only" />
		</ion-button> -->
		<ion-button slot="end" fill="clear" @click="openSettings">
			<ion-icon :icon="settingsOutline" />
		</ion-button>
    </ion-toolbar>
  </ion-header>

<ion-menu side="end" menu-id="settingsMenu" content-id="main-content" type="overlay" :swipe-gesture="false">
		<ion-header>
			<ion-toolbar>
				<ion-title>Settings</ion-title>
			</ion-toolbar>
		</ion-header>
		<ion-content>
			<ion-list>
				<WalletConnectButton />
				<ion-item button @click="onLogout">
					<ion-icon :icon="logOutOutline" slot="start" />
					<ion-label>Logout</ion-label>
				</ion-item>
				<ion-item>
					<ion-label>
						Payment Token Balance: {{ pbalance !== null ? pbalance : 'Loading...' }}
					</ion-label>
				</ion-item>
				<ion-item>
					<ion-label>
						Energy Token Balance: {{ ebalance !== null ? ebalance : 'Loading...' }}
					</ion-label>
				</ion-item>
			</ion-list>
      	</ion-content>
    </ion-menu>
</template>

<script setup lang="ts">
import { IonContent, IonMenu, IonHeader, IonToolbar, IonTitle, IonButton, IonButtons, IonIcon, IonList, IonItem, IonLabel } from '@ionic/vue';
import { useRouter } from 'vue-router';
import { watch , onMounted} from 'vue'
import { useAuth } from '@/composables/useAuth';
import { logOutOutline, settingsOutline } from 'ionicons/icons';
import { menuController } from '@ionic/vue'
import WalletConnectButton from '@/component/WalletConnectButton.vue'
import { useTokensBalance } from '../composables/useTokensBalance';
import { useOnboarding } from '../composables/useOnboarding';
import { useWallet } from '../composables/useWallet';

const { user, logout } = useAuth();
const router = useRouter();

const props = defineProps<{
	headerTitle?: string;
}>();

async function onLogout() {
	await menuController.close('settingsMenu')
	await logout();
	router.push('/login');
}

const householdId = user.value?.household_id || '';

const { checkAllowance } = useOnboarding();

const { pbalance, ebalance, loading, errorBalance, fetchPaymentTokenBalanceByHouseholdId, fetchEnergyTokenBalanceByHousholdId } = useTokensBalance();
console.log('HomePage.vue - balance:', pbalance.value, 'loading:', loading.value);

const { isConnected } = useWallet();



async function openSettings() {
  console.log('openSettings called');
  await menuController.open('settingsMenu');
}


onMounted(async () => {
	menuController.enable(true, 'settingsMenu');
});

watch(isConnected, async (connected) => {
  if (connected) {
	console.log('Wallet connected, fetching balances...');
	const { paymentTokenApproved, energyTokenApproved } = await checkAllowance();
	console.log('Payment Token Approved:', paymentTokenApproved, 'Energy Token Approved:', energyTokenApproved);
	await fetchPaymentTokenBalanceByHouseholdId(householdId);
	await fetchEnergyTokenBalanceByHousholdId(householdId);
  }
}, { immediate: true });
</script>

<style scoped>
.header-title { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; padding: 8px 0; margin-left: 10px; }
.title-text   { font-size: 20px; font-weight: 700; letter-spacing: -0.3px; }
.live-badge   { display: flex; align-items: center; gap: 5px; font-size: 11px; color: var(--ion-color-medium); text-transform: uppercase; letter-spacing: 0.5px; }
.live-dot     { width: 6px; height: 6px; border-radius: 50%; background: var(--ion-color-primary); box-shadow: 0 0 6px var(--ion-color-primary); animation: pulse 2s ease-in-out infinite; }
@keyframes pulse { 0%,100% { opacity:1; transform:scale(1); } 50% { opacity:0.5; transform:scale(0.8); } }
</style>