<template>
  <ion-page>
	<main-header header-title="Household Account" />

	<ion-content class="ion-padding">
		<!-- Profile -->
		<ion-card>
			<ion-card-content class="profile">
				<div class="avatar">{{ initials }}</div>
				<div>
					<p class="profile-name">{{ fullName }}</p>
					<p class="profile-sub">{{ user?.household_id }} · Household member</p>
				</div>
			</ion-card-content>
		</ion-card>

		<!-- Household details -->
		<ion-card>
			<ion-card-content>
				<p class="eyebrow">HOUSEHOLD DETAILS</p>
				<div class="detail-row" v-for="row in details" :key="row.label">
					<span class="detail-label">{{ row.label }}</span>
					<span class="detail-value">{{ row.value }}</span>
				</div>
			</ion-card-content>
		</ion-card>

		<!-- Account -->
		<ion-card>
			<ion-card-content>
				<p class="eyebrow">ACCOUNT</p>
				<ion-list lines="none" class="account-list">
					<wallet-connect-button />
					<ion-item button detail router-link="/wallet">
						<ion-label>Wallet & transactions</ion-label>
					</ion-item>
				</ion-list>
			</ion-card-content>
		</ion-card>

		<ion-button expand="block" fill="outline" color="medium" class="action-btn" @click="onSignOut">
			Sign Out
		</ion-button>
	</ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { computed, reactive, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import {
	IonPage, IonContent, IonCard, IonCardContent, IonButton, IonToggle,
	IonList, IonItem, IonLabel, toastController,
} from '@ionic/vue';
import { useOnboarding } from '../composables/useOnboarding';
import MainHeader from '@/components/MainHeader.vue';
import WalletConnectButton from '@/components/WalletConnectButton.vue';
import { useAuth } from '@/composables/useAuth';
import { useWallet } from '@/composables/useWallet';


const { approveTokensForTrading, checkAllowance} = useOnboarding();
const { connect } = useWallet();

const { user, logout } = useAuth();
const router = useRouter();

const fullName = computed(() => {
	const name = [user.value?.first_name, user.value?.last_name].filter(Boolean).join(' ');
	return name || user.value?.household_id || '';
});

const initials = computed(() =>
	fullName.value.split(' ').map(part => part[0]).join('').slice(0, 2).toUpperCase()
);

const details = computed(() => [
	{ label: 'Email',                value: user.value?.email || '—' },
	{ label: 'Location',             value: user.value?.household_location || '—' },
	{ label: 'Household type',       value: user.value?.household_type || '—' },
]);


async function onSignOut() {
	await logout();
	router.replace('/login');
}

onMounted(async () => {
	console.log('onMounted fired');
	try {
		await connect();
		console.log('connected');

		const result = await checkAllowance();
		console.log('approved allowance', result);
	} catch (err) {
		console.error('allowance check failed', err);
	}
});
</script>

<style scoped>
.eyebrow { font-size: 11px; font-weight: 600; color: var(--ion-color-medium); letter-spacing: 0.5px; margin: 0 0 10px; }

/* Profile */
.profile      { display: flex; align-items: center; gap: 16px; }
.avatar       { width: 52px; height: 52px; border-radius: 50%; flex-shrink: 0; display: flex; align-items: center; justify-content: center;
                background: rgba(var(--ion-color-primary-rgb), 0.15); color: var(--ion-color-primary); font-size: 18px; font-weight: 700; }
.profile-name { font-size: 18px; font-weight: 700; color: var(--ion-text-color); margin: 0 0 4px; }
.profile-sub  { font-size: 13px; color: var(--ion-color-medium); margin: 0; }

/* Household details */
.detail-row   { display: flex; justify-content: space-between; gap: 12px; padding: 8px 0; font-size: 15px; }
.detail-label { color: var(--ion-color-medium); }
.detail-value { color: var(--ion-text-color); text-align: right; overflow-wrap: anywhere; }

/* Settings toggles */
.toggle-row   { display: flex; justify-content: space-between; align-items: center; padding: 8px 0; font-size: 14px; color: var(--ion-text-color); }

/* Account list */
.account-list { padding: 0; background: transparent; }
.account-list ion-item { --background: transparent; --padding-start: 0; --inner-padding-end: 0; font-size: 14px; }

/* Full-width outline buttons */
.action-btn   { margin: 4px 10px 16px; --border-width: 1px; --border-color: var(--ion-border-color); --color: var(--ion-text-color); font-weight: 600; text-transform: none; }
</style>
