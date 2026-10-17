
import { ref, computed } from 'vue';
import { getForecast } from '@/services/forcastApi';
import { useAuth } from '@/composables/useAuth';

// Shared state
const loading = ref(true);
const error = ref('');
const hours = ref<any[]>([]);
const confidence = ref<number | null>(null);
const chartKey = ref(0);

// Initial forecast indicator
const initial = ref(true);

const hasForecast = computed(
  () => hours.value.length > 0
);

let hourlyTimer: ReturnType<typeof setTimeout> | null = null;
let safetyTimer: ReturnType<typeof setInterval> | null = null;
let autoRefreshActive = false;

export function useEnergyForecast() {
  const { user } = useAuth();

  async function loadForecast(isInitial = false) {
    const householdId = user.value?.household_id;

    if (!householdId) {
      error.value = 'Household ID is not available.';
      loading.value = false;
      return;
    }

    // Only show the full loading screen if there is no forecast.
    if (hours.value.length === 0) {
      loading.value = true;
    }

    error.value = '';

    try {
      const data = await getForecast(householdId);
      const records = Array.isArray(data) ? data : [];

      hours.value = records;

      confidence.value =
        records.length && records[0].confidence != null
          ? Number(records[0].confidence)
          : null;

      // Keep the Initial label until backend logic
      // can confirm that a forecast has been updated.
      chartKey.value++;
    } catch (e: any) {
      error.value = e?.message ?? 'Failed to load forecast';

      if (hours.value.length === 0) {
        confidence.value = null;
      }
    } finally {
      loading.value = false;
    }
  }

  function scheduleHourlyRefresh() {
    const now = new Date();
    const next = new Date(now);

    next.setHours(now.getHours() + 1, 0, 5, 0);

    const delay = next.getTime() - now.getTime();

    hourlyTimer = setTimeout(async () => {
      await loadForecast(false);

      if (autoRefreshActive) {
        scheduleHourlyRefresh();
      }
    }, delay);
  }

  function startAutoRefresh() {
    stopAutoRefresh();

    autoRefreshActive = true;
    scheduleHourlyRefresh();

 safetyTimer = setInterval(() => loadForecast(false), 5 * 60 * 1000);
  }

  function stopAutoRefresh() {
    autoRefreshActive = false;

    if (hourlyTimer) {
      clearTimeout(hourlyTimer);
      hourlyTimer = null;
    }

    if (safetyTimer) {
      clearInterval(safetyTimer);
      safetyTimer = null;
    }
  }

  return {
    hours,
    confidence,
    loading,
    error,
    chartKey,
    hasForecast,
    initial,
    loadForecast,
    startAutoRefresh,
    stopAutoRefresh
  };
}