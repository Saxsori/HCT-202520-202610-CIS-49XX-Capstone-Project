<template>
	<ion-item button @click="handleConnect" v-if="!isConnected">
		<ion-icon :icon="walletOutline" slot="start" />
		<ion-label>Connect Wallet</ion-label>
	</ion-item>

	<ion-item button @click="handleLink" :disabled="linking || isWalletLinked" v-else>
		<ion-icon :icon="walletOutline" slot="start" />
			<ion-label>
				{{ buttonLabel }}
				<p class="address-hint">{{ shortAddress }}</p>
			</ion-label>
		<ion-spinner v-if="linking" slot="end" name="dots" />
	</ion-item>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue';
import { useWallet } from '../composables/useWallet';
import { useHouseholdWalletLink } from '../composables/useHouseholdWalletLink';
import { walletOutline } from 'ionicons/icons';
import { useOnboarding } from '../composables/useOnboarding';
import { useAuth } from '@/composables/useAuth';
import { IonItem, IonIcon, IonLabel, IonSpinner } from '@ionic/vue';
import { toastController } from '@ionic/vue';


import { useTokensBalance } from '../composables/useTokensBalance';

const { address, isConnected, connect, getSigner } = useWallet();
const { linkHousehold, getWalletAddressbyHousehold } = useHouseholdWalletLink();
const { approveTokensForTrading } = useOnboarding();
const { user } = useAuth();
const { refreshBalances } = useTokensBalance();

const linking = ref(false);
const loadingLinked = ref(true);
const linkedWalletAddress = ref<string | null>(null);
const householdId = computed(() => user.value?.household_id || '');
const shortAddress = computed(() =>
    address.value ? `${address.value.slice(0, 6)}...${address.value.slice(-10)}` : ''
);
const isWalletLinked = computed(() =>
	!!linkedWalletAddress.value &&
	!!address.value &&
	linkedWalletAddress.value.toLowerCase() === address.value.toLowerCase()
);

const buttonLabel = computed(() => {
	if (loadingLinked.value) return 'Checking...';
	if (linking.value) return 'Linking...';
	if (isWalletLinked.value) return 'Wallet linked ✓';
	return 'Link to my household';
});


onMounted(async () => {
	await refreshLinked();
	console.log('Linked wallet address on mount:', linkedWalletAddress.value);
});

watch(address, async (newAddress) => {
	console.log('Wallet address changed:', newAddress);
	await refreshLinked();
	console.log('Linked wallet address after change:', linkedWalletAddress.value);
});

async function toastMessage(message: string) {
	(await toastController.create({
		message,
		duration: 2000,
		position: 'bottom',
		color: 'primary',
	})).present();
}

async function refreshLinked() {
	if (!householdId.value) {
		loadingLinked.value = false;
		return;
	}
	loadingLinked.value = true;
	try {
		linkedWalletAddress.value = await getWalletAddressbyHousehold(householdId.value);
	} catch {
		linkedWalletAddress.value = null;
	} finally {
		loadingLinked.value = false;
	}
}

function friendlyError(err: any) {
	if (err?.code === 'ACTION_REJECTED' || err?.code === 4001) return 'Request cancelled in wallet.';
	return 'Something went wrong. Please try again.';
}

async function handleConnect() {
	try {
		await connect();
		// emit an event or call a function to refresh balances after connecting
		// Example: emit('wallet-connected');
    } catch (err) {
		await toastMessage(friendlyError(err)); 
    }
	console.log('Attempting to connect wallet...');
	console.log('Current connection status:', isConnected.value);
	console.log('get Signer function:', getSigner());
}

async function handleLink() {
	if (!householdId.value || !address.value || linking.value) return;
    linking.value = true;
    try {
        const wallet = await linkHousehold(householdId.value);
		if (wallet && wallet.wallet_address) {
			console.log(`Wallet linked successfully: ${wallet.wallet_address}`);
			await toastMessage('Wallet linked.');
			if (!isConnected.value) {
				await connect();
			}
			await approveTokensForTrading();
			await refreshBalances(householdId.value);
		}
        await toastMessage('Wallet linked successfully!');
    } catch (err: any) {
        await toastMessage(`Linking failed: ${err.message}`);
    } finally {
        linking.value = false;
    }
}
</script>