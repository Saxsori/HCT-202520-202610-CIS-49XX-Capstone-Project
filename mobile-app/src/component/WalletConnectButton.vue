<template>
  <ion-item button @click="handleConnect" v-if="!isConnected">
    <ion-icon :icon="walletOutline" slot="start" />
    <ion-label>Connect Wallet</ion-label>
  </ion-item>

  <ion-item button @click="handleLink" :disabled="linking" v-else>
    <ion-icon :icon="walletOutline" slot="start" />
    <ion-label>
      {{ linking ? 'Linking...' : 'Link to my household' }}
      <p class="address-hint">{{ shortAddress }}</p>
    </ion-label>
    <ion-spinner v-if="linking" slot="end" name="dots" />
  </ion-item>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { useWallet } from '../composables/useWallet';
import { useHouseholdWalletLink } from '../composables/useHouseholdWalletLink';
import { walletOutline } from 'ionicons/icons';
import { useOnboarding } from '../composables/useOnboarding';
import { useAuth } from '@/composables/useAuth';
import { IonItem, IonIcon, IonLabel, IonSpinner } from '@ionic/vue';

const { address, isConnected, connect, getSigner } = useWallet();
const { linkHousehold } = useHouseholdWalletLink();
const { approveTokensForTrading } = useOnboarding();
const linking = ref(false);
const { user } = useAuth();


const shortAddress = computed(() =>
    address.value ? `${address.value.slice(0, 6)}...${address.value.slice(-4)}` : ''
);

async function handleConnect() {
	try {
		await connect();
    } catch (err) {
		console.error('connect failed', err);
    }
	console.log('Attempting to connect wallet...');
	console.log('Current connection status:', isConnected.value);
	console.log('get Signer function:', getSigner());
}

async function handleLink() {
    linking.value = true;
    try {
        // householdId would come from your app's own login/session state
        const householdId = user.value?.household_id || '';
        const wallet = await linkHousehold(householdId);
		if (wallet && wallet.wallet_address) {
			console.log(`Wallet linked successfully: ${wallet.wallet_address}`);
			if (!isConnected.value) {
				await connect();
			}
			await approveTokensForTrading();
		}

        alert('Wallet linked successfully!');
    } catch (err: any) {
        alert(`Linking failed: ${err.message}`);
    } finally {
        linking.value = false;
    }
}
</script>