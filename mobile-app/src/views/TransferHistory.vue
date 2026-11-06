<template>
  <ion-page>
    <ion-header>
      <ion-toolbar>
        <ion-buttons slot="start"><ion-back-button default-href="/" /></ion-buttons>
        <ion-title>Transfer History</ion-title>
      </ion-toolbar>
    </ion-header>

    <ion-content class="ion-padding">
      <div v-if="!walletAddress" class="center">
        <p>{{ walletError || 'Connect your MetaMask wallet to see your transfers.' }}</p>
        <ion-button @click="connectWallet">Connect MetaMask</ion-button>
      </div>

      <div v-else-if="loading" class="center"><ion-spinner /></div>

      <div v-else-if="error" class="center">
        <p>{{ error }}</p>
        <ion-button @click="reload">Retry</ion-button>
      </div>

      <div v-else-if="!transfers.length" class="center">
        <p>No transfers yet.</p>
      </div>

      <template v-else>
        <div class="summary">
          <div class="card">
            <span class="muted">Sent</span>
            <strong>{{ totalSent.toFixed(2) }} kWh</strong>
          </div>
          <div class="card">
            <span class="muted">Received</span>
            <strong>{{ totalReceived.toFixed(2) }} kWh</strong>
          </div>
        </div>

        <ion-list lines="full">
          <ion-item v-for="t in transfers" :key="t.id">
            <ion-icon
              slot="start"
              :icon="t.type === 'Sent' ? arrowUpOutline : arrowDownOutline"
              :class="t.type === 'Sent' ? 'sent' : 'received'"
            />
            <ion-label>
              <h2>
                {{ t.type }} {{ t.amount.toFixed(2) }} kWh
                <span class="muted">· {{ t.payment.toFixed(2) }} paid</span>
              </h2>
              <p>{{ t.label }}</p>
              <p class="hash">{{ shortHash(t.txHash) }}</p>
            </ion-label>
            <ion-button slot="end" fill="clear" size="small" @click="copy(t.txHash)">
              <ion-icon slot="icon-only" :icon="copyOutline" />
            </ion-button>
          </ion-item>
        </ion-list>
      </template>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue';
import {
  IonPage, IonHeader, IonToolbar, IonTitle, IonContent, IonButtons, IonBackButton,
  IonList, IonItem, IonLabel, IonIcon, IonButton, IonSpinner, toastController,
} from '@ionic/vue';
import { arrowUpOutline, arrowDownOutline, copyOutline } from 'ionicons/icons';
import { useTransferHistory } from '@/composables/useTransferHistory';

const { transfers, loading, error, totalSent, totalReceived, loadTransfers } = useTransferHistory();

// Wallet address comes from MetaMask and follows account switches automatically
const walletAddress = ref('');
const walletError = ref('');

const reload = () => loadTransfers(walletAddress.value);

async function connectWallet() {
  const eth = (window as any).ethereum;
  if (!eth) {
    walletError.value = 'MetaMask not found. Install it or open this page in the MetaMask browser.';
    return;
  }
  try {
    const accounts: string[] = await eth.request({ method: 'eth_requestAccounts' });
    walletAddress.value = accounts[0] ?? '';
    if (walletAddress.value) reload();
  } catch (e: any) {
    walletError.value = e?.message ?? 'Wallet connection was rejected';
  }
}

// Fires when the user switches or disconnects the account in MetaMask
function onAccountsChanged(accounts: string[]) {
  walletAddress.value = accounts[0] ?? '';
  if (walletAddress.value) reload();
  else transfers.value = [];
}

onMounted(() => {
  const eth = (window as any).ethereum;
  eth?.on?.('accountsChanged', onAccountsChanged);
  connectWallet();
});
onBeforeUnmount(() => {
  (window as any).ethereum?.removeListener?.('accountsChanged', onAccountsChanged);
});

const shortHash = (h: string) => `${h.slice(0, 10)}…${h.slice(-8)}`;

async function copy(hash: string) {
  await navigator.clipboard.writeText(hash);
  const toast = await toastController.create({ message: 'Transaction hash copied', duration: 1200 });
  await toast.present();
}
</script>

<style scoped>
.center { display: flex; flex-direction: column; align-items: center; margin-top: 3rem; }
.summary { display: flex; gap: 12px; margin-bottom: 12px; }
.card { flex: 1; display: flex; flex-direction: column; padding: 12px; border-radius: 12px; background: var(--ion-color-light); }
.muted { color: var(--ion-color-medium); font-size: 0.8rem; }
.hash { font-family: monospace; font-size: 0.75rem; }
.sent { color: var(--ion-color-danger); }
.received { color: var(--ion-color-success); }
</style>