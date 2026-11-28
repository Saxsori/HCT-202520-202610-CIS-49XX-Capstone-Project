
import { ref, computed } from 'vue';
import {
  getForecast,
  getAccuracy,
  NotEnoughDataError,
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
const accuracy = ref<number | null>(null);
const chartKey = ref(0);
const initial = ref(true);
const period = ref<ForecastPeriod>('today');

// Forecast rows only, for forecast summaries and breakdowns.
const hours = ref<any[]>([]);

// Actual and forecast rows combined, for the chart.
const rows = ref<any[]>([]);

const waitingForData = ref<{
  collected: number;
  required: number;
} | null>(null);

const loaded = ref(false);

const hasForecast = computed(() => hours.value.length > 0);

const notReady = computed(() => {
  if (period.value === 'today') {
    return null;
  }

  let collected: number;
  let required: number;

  if (waitingForData.value) {
    collected = waitingForData.value.collected;
    required = waitingForData.value.required;
  } else {
    const row = hours.value[0];

    if (!row || row.forecast_stage !== 'initial') {
      return null;
    }

    collected = Number(row.hours_collected ?? 0);
    required = Number(row.hours_required ?? 0);
  }

  const percent =
    required > 0
      ? Math.min(100, Math.floor((collected / required) * 100))
      : 0;

  return {
    collected,
    required,
    remaining: Math.max(0, required - collected),
    percent,
  };
});

const periodLabel = computed(
  () =>
    ({
      today: 'Today (next 6 hours)',
      '7days': 'Next 7 days',
      '14days': 'Next 14 days',
      '30days': 'Next 30 days',
    })[period.value]
);

function timeOf(record: any): number {
  return new Date(record.time).getTime();
}

function numericValue(value: unknown): number | null {
  if (
    value === null ||
    value === undefined ||
    value === ''
  ) {
    return null;
  }

  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

// Separate measured rows from predicted rows.
// Preserve all original backend fields.
function shapeRecords(
  records: any[],
  selectedPeriod: ForecastPeriod
) {
  const sorted = [...records]
    .filter(
      (record) =>
        record.time &&
        Number.isFinite(timeOf(record))
    )
    .sort((a, b) => timeOf(a) - timeOf(b));

  // Actual measured energy readings.
  const actual = sorted
    .filter((record) => record.is_actual === true)
    .map((record) => {
      const generation = numericValue(record.generation);
      const consumption = numericValue(record.consumption);
      const existingBalance = numericValue(
        record.energy_balance
      );

      // Use the backend balance if provided.
      // Otherwise calculate generation minus consumption.
      const energyBalance =
        existingBalance !== null
          ? existingBalance
          : generation !== null && consumption !== null
            ? generation - consumption
            : null;

      return {
        ...record,
        is_actual: true,
        energy_balance: energyBalance,
      };
    });

  // Forecast values must remain separate from actual readings.
  let forecast = sorted
    .filter((record) => record.is_actual !== true)
    .map((record) => {
      const predictedGeneration = numericValue(
        record.predicted_generation
      );

      const predictedConsumption = numericValue(
        record.predicted_consumption
      );

      const existingBalance = numericValue(
        record.energy_balance
      );

      const energyBalance =
        existingBalance !== null
          ? existingBalance
          : predictedGeneration !== null &&
              predictedConsumption !== null
            ? predictedGeneration - predictedConsumption
            : null;

      return {
        ...record,
        is_actual: false,
        energy_balance: energyBalance,
      };
    });

  if (selectedPeriod !== 'today') {
    // Daily forecasts start tomorrow, excluding today.
    const now = new Date();

    const tomorrow = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + 1
    ).getTime();

    forecast = forecast.filter(
      (record) => timeOf(record) >= tomorrow
    );
  }

  // Actual measurements take precedence over a prediction at the same
  // instant. Keep the forecast strictly after the latest actual timestamp
  // so the chart has a clear historical/future boundary.
  if (actual.length > 0) {
    const latestActualTime = Math.max(...actual.map(timeOf));
    forecast = forecast.filter(
      (record) => timeOf(record) > latestActualTime
    );
  }

  // Deduplicate each series by timestamp. InfluxDB can return more than one
  // row for an hour if data was written by multiple simulator updates.
  const dedupeByTime = (items: any[]) => {
    const byTimestamp = new Map<number, any>();
    for (const item of items) {
      const timestamp = timeOf(item);
      if (Number.isFinite(timestamp)) {
        byTimestamp.set(timestamp, item);
      }
    }
    return [...byTimestamp.values()].sort(
      (a, b) => timeOf(a) - timeOf(b)
    );
  };

  const uniqueActual = dedupeByTime(actual);
  const uniqueForecast = dedupeByTime(forecast).slice(
    0,
    EXPECTED_COUNT[selectedPeriod]
  );

  return {
    actual: uniqueActual,
    forecast: uniqueForecast,
  };
}

// Prevent stale requests from replacing newer results.
let latestRequest = 0;

// Automatic refresh timers.
let hourlyTimer: ReturnType<typeof setTimeout> | null =
  null;

let safetyTimer: ReturnType<typeof setInterval> | null =
  null;

let autoRefreshActive = false;

export function useEnergyForecast() {
  const { user } = useAuth();

  async function loadForecast(selectedPeriod?: unknown) {
    const next: ForecastPeriod =
      typeof selectedPeriod === 'string' &&
      VALID_PERIODS.includes(
        selectedPeriod as ForecastPeriod
      )
        ? (selectedPeriod as ForecastPeriod)
        : period.value;

    if (
      selectedPeriod !== undefined &&
      !VALID_PERIODS.includes(
        selectedPeriod as ForecastPeriod
      )
    ) {
      console.warn(
        'Invalid forecast period:',
        selectedPeriod
      );
    }

    const householdId = user.value?.household_id;

    if (!householdId) {
      error.value = 'Household ID is not available.';
      loading.value = false;
      loaded.value = true;
      return;
    }

    // Clear data when switching periods.
    if (next !== period.value) {
      hours.value = [];
      rows.value = [];
      waitingForData.value = null;
    }

    const requestId = ++latestRequest;

    period.value = next;
    loading.value = true;
    error.value = '';
    accuracy.value = null;

    try {
      const raw = await getForecast(householdId, next);

      if (requestId !== latestRequest) {
        return;
      }

      // Inspect the returned data during development.
      console.log('Forecast API response:', raw);

      const actualRows = raw.filter(
        (record: any) => record.is_actual === true
      );

      console.log(
        'Actual readings received:',
        actualRows.length,
        actualRows
      );

      const shaped = shapeRecords(raw, next);

      waitingForData.value = null;

      // Forecast summaries use forecast values only.
      hours.value = shaped.forecast;

      // The chart receives actual and forecast rows,
      // sorted together by timestamp.
      rows.value = [
        ...shaped.actual,
        ...shaped.forecast,
      ].sort((a, b) => timeOf(a) - timeOf(b));

      initial.value = false;
      chartKey.value += 1;

      // Load accuracy only when a real forecast is ready.
      if (!notReady.value) {
        try {
          const result = await getAccuracy(
            householdId,
            next
          );

          if (requestId !== latestRequest) {
            return;
          }

          const parsedAccuracy = Number(result);

          accuracy.value =
            result !== null &&
            result !== undefined &&
            Number.isFinite(result) &&
            Number.isFinite(parsedAccuracy) &&
            parsedAccuracy >= 0 &&
            parsedAccuracy <= 100
              ? parsedAccuracy
              : null;
        } catch (accuracyError) {
          if (requestId === latestRequest) {
            accuracy.value = null;
          }

          console.error(
            'Failed to load forecast accuracy:',
            accuracyError
          );
        }
      }
    } catch (e: unknown) {
      if (requestId !== latestRequest) {
        return;
      }

      if (e instanceof NotEnoughDataError) {
        hours.value = [];
        rows.value = [];

        waitingForData.value = {
          collected: e.hoursCollected,
          required: e.hoursRequired,
        };

        return;
      }

      error.value =
        e instanceof Error
          ? e.message
          : 'Failed to load forecast';

      console.error(
        'Failed to load forecast:',
        e
      );
    } finally {
      if (requestId === latestRequest) {
        loading.value = false;
        loaded.value = true;
      }
    }
  }

  async function changePeriod(
    nextPeriod: ForecastPeriod
  ) {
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
    rows,
    notReady,
    loaded,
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
