
import { ref, computed } from 'vue';
import {
  getForecast,
  getAccuracy,
  type ForecastPeriod,
} from '@/services/forcastApi';
import { useAuth } from '@/composables/useAuth';

const VALID_PERIODS: ForecastPeriod[] = [
  'today',
  '7days',
  '14days',
  '30days',
];

const EXPECTED_COUNT: Record<ForecastPeriod, number> = {
  today: 6,
  '7days': 7,
  '14days': 14,
  '30days': 30,
};

// Shared forecast state.
const loading = ref(true);
const error = ref('');
const hours = ref<any[]>([]);
const accuracy = ref<number | null>(null);
const chartKey = ref(0);
const initial = ref(true);
const period = ref<ForecastPeriod>('today');

const hasForecast = computed(() => hours.value.length > 0);

const periodLabel = computed(() => ({
  today: 'Today (next 6 hours)',
  '7days': 'Next 7 days',
  '14days': 'Next 14 days',
  '30days': 'Next 30 days',
}[period.value]));

// Get the local calendar date in a consistent format.
function getDayKey(time: string): string {
  const date = new Date(time);

  return [
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
  ].join('-');
}

// Convert forecast intervals into one total per calendar day.
function toDaily(records: any[]) {
  const sorted = [...records].sort(
    (a, b) =>
      new Date(a.time).getTime() - new Date(b.time).getTime()
  );

  const byDay = new Map<
    string,
    {
      time: string;
      energy_balance: number;
      predicted_generation: number;
      predicted_consumption: number;
    }
  >();

  for (const record of sorted) {
    const date = new Date(record.time);

    if (!Number.isFinite(date.getTime())) {
      continue;
    }

    const key = getDayKey(record.time);

    const generation = Number(record.predicted_generation ?? 0);
    const consumption = Number(record.predicted_consumption ?? 0);

    if (!Number.isFinite(generation) || !Number.isFinite(consumption)) {
      continue;
    }

    const day = byDay.get(key) ?? {
      time: record.time,
      energy_balance: 0,
      predicted_generation: 0,
      predicted_consumption: 0,
    };

    // Always calculate net energy using the same formula.
    day.predicted_generation += generation;
    day.predicted_consumption += consumption;
    day.energy_balance =
      day.predicted_generation - day.predicted_consumption;

    byDay.set(key, day);
  }

  return [...byDay.values()];
}

// Apply the selected forecast period.
function shapeRecords(
  records: any[],
  selectedPeriod: ForecastPeriod
) {
  const sorted = [...records]
    .filter((record) => Number.isFinite(new Date(record.time).getTime()))
    .sort(
      (a, b) =>
        new Date(a.time).getTime() - new Date(b.time).getTime()
    );

  // Keep the next 6 forecast intervals for today.
  if (selectedPeriod === 'today') {
    return sorted.slice(0, EXPECTED_COUNT.today);
  }

  // Use tomorrow as the start date for all daily forecasts.
  const now = new Date();

  const tomorrow = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1
  );

  const futureRecords = sorted.filter(
    (record) => new Date(record.time) >= tomorrow
  );

  // Aggregate the same underlying records into calendar days.
  const dailyRecords = toDaily(futureRecords);

  return dailyRecords.slice(0, EXPECTED_COUNT[selectedPeriod]);
}

// Automatic refresh timers.
let hourlyTimer: ReturnType<typeof setTimeout> | null = null;
let safetyTimer: ReturnType<typeof setInterval> | null = null;
let autoRefreshActive = false;

export function useEnergyForecast() {
  const { user } = useAuth();

  async function loadForecast(selectedPeriod?: unknown) {
    const next: ForecastPeriod =
      typeof selectedPeriod === 'string' &&
      VALID_PERIODS.includes(selectedPeriod as ForecastPeriod)
        ? selectedPeriod as ForecastPeriod
        : period.value;

    if (
      selectedPeriod !== undefined &&
      !VALID_PERIODS.includes(selectedPeriod as ForecastPeriod)
    ) {
      console.warn('Invalid forecast period:', selectedPeriod);
    }

    const householdId = user.value?.household_id;

    if (!householdId) {
      error.value = 'Household ID is not available.';
      loading.value = false;
      return;
    }

    period.value = next;
    loading.value = true;
    error.value = '';
    accuracy.value = null;

    try {
      const raw = await getForecast(householdId, next);

      hours.value = shapeRecords(raw, next);

      // Log the results to help verify matching daily forecasts.
      if (next !== 'today') {
        console.table(
          hours.value.map((record) => ({
            date: new Date(record.time).toLocaleDateString(),
            generation: Number(
              record.predicted_generation.toFixed(3)
            ),
            consumption: Number(
              record.predicted_consumption.toFixed(3)
            ),
            netEnergy: Number(record.energy_balance.toFixed(3)),
          }))
        );
      }

      try {
       const result = await getAccuracy(householdId, next);
        const parsedAccuracy = Number(result);

        accuracy.value =
          result !== null &&
          result !== undefined &&
          Number.isFinite(parsedAccuracy) &&
          parsedAccuracy >= 0 &&
          parsedAccuracy <= 100
            ? parsedAccuracy
            : null;

        if (accuracy.value === null) {
          console.warn(
            'The accuracy endpoint returned no valid percentage:',
            result
          );
        }
      } catch (accuracyError) {
        accuracy.value = null;
        console.error(
          'Failed to load forecast accuracy:',
          accuracyError
        );
      }

      initial.value = false;
      chartKey.value += 1;
    } catch (e: unknown) {
      error.value =
        e instanceof Error ? e.message : 'Failed to load forecast';

      console.error('Failed to load forecast:', e);
    } finally {
      loading.value = false;
    }
  }

  async function changePeriod(nextPeriod: ForecastPeriod) {
    await loadForecast(nextPeriod);
  }

  function scheduleHourlyRefresh() {
    const now = new Date();
    const next = new Date(now);

    next.setHours(now.getHours() + 1, 0, 5, 0);

    hourlyTimer = setTimeout(async () => {
      await loadForecast(period.value);

      if (autoRefreshActive) {
        scheduleHourlyRefresh();
      }
    }, next.getTime() - now.getTime());
  }

  function startAutoRefresh() {
    stopAutoRefresh();

    autoRefreshActive = true;
    scheduleHourlyRefresh();

    safetyTimer = setInterval(
      () => void loadForecast(period.value),
      5 * 60 * 1000
    );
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
    accuracy,
    loading,
    error,
    chartKey,
    hasForecast,
    initial,
    period,
    periodLabel,
    loadForecast,
    changePeriod,
    startAutoRefresh,
    stopAutoRefresh,
  };
}
