<template>
  <ion-page>
    <ion-content class="home">
      <h1>Energy Dashboard ⚡ (Live)</h1>

      <div class="card">
        <h2>Live Energy Status</h2>

        <p>Generation: {{ energy.generation }} kW</p>
        <p>Consumption: {{ energy.consumption }} kW</p>
        <p>Net: {{ energy.net }} kW</p>

        <div style="margin-top: 20px; height: 300px;">
          <EnergyChart
            :generation="energy.generation"
            :consumption="energy.consumption"
          />
        </div>
      </div>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from "vue"
import { IonPage, IonContent } from "@ionic/vue"
import EnergyChart from "../../component/EnergyChart.vue"
import { contract, web3, subscribeEnergyUpdates } from "@/services/blockchain"

// ⚡ state
const wallet = ref("")

const energy = ref({
  generation: 0,
  consumption: 0,
  net: 0
})

let subscription: any = null

// 📦 load wallet
const loadWallet = async () => {
  const accounts = await web3.eth.getAccounts()
  wallet.value = accounts[1]
}

// 📦 load initial data
const loadBlockchainData = async () => {
  const data: any = await contract.methods
    .getHousehold(wallet.value)
    .call()

  energy.value = {
    generation: Number(data.currentGeneration),
    consumption: Number(data.currentConsumption),
    net: Number(data.currentNetPower)
  }
}

// ⚡ REAL-TIME LISTENER (CLEAN FIX)
const subscribeToEvents = () => {
  subscription = subscribeEnergyUpdates((data) => {
    energy.value.generation = Number(data.generation)
    energy.value.consumption = Number(data.consumption)
    energy.value.net = Number(data.netPower)

    console.log("⚡ LIVE UPDATE RECEIVED")
  })
}

// lifecycle
onMounted(async () => {
  await loadWallet()
  await loadBlockchainData()
  subscribeToEvents()

  console.log("📡 Listening for updates...")
})

onBeforeUnmount(() => {
  if (subscription?.unsubscribe) {
    subscription.unsubscribe()
  }
})
</script>