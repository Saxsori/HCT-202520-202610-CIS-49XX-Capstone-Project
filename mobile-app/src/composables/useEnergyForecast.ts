import { ref, computed } from 'vue';
import { getForecast } from '@/services/forcastApi';
import { useAuth } from '@/composables/useAuth';

// ── Shared state (module level, so the page and every component see the same data) ──

const loading = ref(true);
const error = ref('');
const hours = ref<any[]>([]);
const confidence = ref<number | null>(null);
const chartKey = ref(0);

// Same visibility rule as the original page:
// forecast widgets only show when not loading, no error, and there is data
const hasForecast = computed(
  () => !loading.value && !error.value && hours.value.length > 0
);

let hourlyTimer: ReturnType<typeof setTimeout> | null = null;
let safetyTimer: ReturnType<typeof setInterval> | null = null;
let autoRefreshActive = false;

export function useEnergyForecast() {
  // Must be called during setup (same as the original page)
  const { user } = useAuth();

  // ── Data loading (copied from the original page) ──────────────

  async function loadForecast(isInitial = false) {
    const householdId = user.value?.household_id;

    if (!householdId) {
      error.value = 'Household ID is not available.';
      loading.value = false;
      return;
    }

    if (isInitial) {
      loading.value = true;
    }

    error.value = '';

    try {
      const data = await getForecast(householdId);

      const records = Array.isArray(data) ? data : [];

      hours.value = records;

      // Read confidence off the first record
      confidence.value =
        records.length && records[0].confidence != null
          ? Number(records[0].confidence)
          : null;

      chartKey.value++;
    } catch (e: any) {
      error.value = e?.message ?? 'Failed to load forecast';
      confidence.value = null;
    } finally {
      if (isInitial) {
        loading.value = false;
      }
    }
  }

  // ── Scheduling (copied from the original page) ────────────────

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
    stopAutoRefresh(); // never leave duplicate timers running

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
    // state
    hours,
    confidence,
    loading,
    error,
    chartKey,
    hasForecast,

    // actions
    loadForecast,
    startAutoRefresh,
    stopAutoRefresh
  };
}