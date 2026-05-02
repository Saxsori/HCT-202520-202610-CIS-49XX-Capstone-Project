<template>
  <ion-page>
    <ion-content class="home">
      <h1>Energy Dashboard ⚡ (WebSocket Live)</h1>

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
import { contract } from "@/services/blockchain"

// ⚡ state
const energy = ref({
  generation: 0,
  consumption: 0,
  net: 0
})

let eventListener: any = null

// 📦 load initial data once
const loadInitial = async () => {
  const accounts = await (contract as any).methods.getHousehold("0x70997970c51812dc3a010c7d01b50e0d17dc79c8").call()

  energy.value = {
    generation: Number(accounts.currentGeneration),
    consumption: Number(accounts.currentConsumption),
    net: Number(accounts.currentNetPower)
  }
}

// ⚡ WEBSOCKET LISTENER (REAL TIME)
const subscribeToEvents = () => {
  eventListener = (contract as any).events.EnergyStatusUpdated()
    .on("data", (event: any) => {
      const data = event.returnValues

      energy.value.generation = Number(data.generation)
      energy.value.consumption = Number(data.consumption)
      energy.value.net = Number(data.netPower)

      console.log("⚡ LIVE UPDATE RECEIVED")
    })
    .on("error", (err: any) => {
      console.error("WebSocket error:", err)
    })
}

// lifecycle
onMounted(async () => {
  await loadInitial()
  subscribeToEvents()

  console.log("📡 WebSocket listening started")
})

onBeforeUnmount(() => {
  if (eventListener?.unsubscribe) {
    eventListener.unsubscribe()
  }
})
</script>