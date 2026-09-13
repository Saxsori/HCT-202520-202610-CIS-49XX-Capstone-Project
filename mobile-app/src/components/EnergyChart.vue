<template>
  <div style="height: 300px;">
    <Line :data="chartData" :options="chartOptions" />
  </div>
</template>

<script setup lang="ts">
import {
  Chart as ChartJS,
  Title,
  Tooltip,
  Legend,
  LineElement,
  CategoryScale,
  LinearScale,
  Filler,
  PointElement
} from "chart.js"
import { Line } from "vue-chartjs"
import { ref, watch, computed } from "vue"

ChartJS.register(
  Title,
  Tooltip,
  Legend,
  LineElement,
  Filler,
  CategoryScale,
  LinearScale,
  PointElement
)

const props = defineProps<{
  generation: number
  consumption: number
}>()

const labels = ref<string[]>([])
const generationData = ref<number[]>([])
const consumptionData = ref<number[]>([])

watch(
  () => [props.generation, props.consumption],
  ([gen, cons]) => {
    const time = new Date().toLocaleTimeString()

    labels.value = [...labels.value, time].slice(-10)
    generationData.value = [...generationData.value, gen].slice(-10)
    consumptionData.value = [...consumptionData.value, cons].slice(-10)
  },
  { immediate: true }
)

const chartData = computed(() => ({
  labels: labels.value,
  datasets: [
    {
      label: "Generation (kW)",
      data: generationData.value,
      borderColor: "#1D9E75",
      backgroundColor: "rgba(29, 158, 117, 0.1)",
      tension: 0.4,
      fill: true
    },
    {
      label: "Consumption (kW)",
      data: consumptionData.value,
      borderColor: "#ff6b6b",
      backgroundColor: "rgba(255, 107, 107, 0.1)",
      tension: 0.4,
      fill: true
    }
  ]
}))

const chartOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: { display: true }
  },
  scales: {
    y: { beginAtZero: true }
  }
}
</script>