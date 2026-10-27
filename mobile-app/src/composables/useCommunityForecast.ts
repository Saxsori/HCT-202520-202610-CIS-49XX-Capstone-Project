
import { ref, computed } from 'vue';
import {
  getCommunityForecast,
  type CommunityForecastHour,
} from '@/services/forcastApi';
import { calculateClearingPrice, calculateFinalPrice } from '@/utils/pricing';

export interface PricedHour extends CommunityForecastHour {
  // Dynamic community price in AED/kWh
  price: number;
}

export interface HouseholdHourlyPayment {
  time: string;
  dynamicPrice: number;
  generation: number;
  consumption: number;
  netPower: number;
  payment: number;
}

const rows = ref<CommunityForecastHour[]>([]);
const loading = ref(false);
const error = ref('');

const forecast = computed<PricedHour[]>(() =>
  rows.value.map((hour) => ({
    ...hour,
    price: calculateClearingPrice(
      hour.total_surplus,
      hour.total_deficit
    ),
  }))
);

const hasForecast = computed(() => forecast.value.length > 0);

function shapeRows(records: CommunityForecastHour[]) {
  return records
    .filter((record) =>
      Number.isFinite(new Date(record.time).getTime())
    )
    .map((record) => ({
      ...record,
      total_generation: Number(record.total_generation) || 0,
      total_consumption: Number(record.total_consumption) || 0,
      total_surplus: Number(record.total_surplus) || 0,
      total_deficit: Number(record.total_deficit) || 0,
      household_count: Number(record.household_count) || 0,
      history_hours: Number(record.history_hours) || 0,
    }))
    .sort(
      (a, b) =>
        new Date(a.time).getTime() -
        new Date(b.time).getTime()
    );
}

// Calculate an individual household's payment for each hour.
// Generation and consumption must be for the same household and hour.
export function calculateHouseholdPayments(
  householdForecast: {
    time: string;
    generation: number;
    consumption: number;
  }[]
): HouseholdHourlyPayment[] {
  return householdForecast.map((hour) => {
    const communityHour = forecast.value.find(
      (item) => item.time === hour.time
    );

    if (!communityHour) {
      return {
        time: hour.time,
        dynamicPrice: 0,
        generation: hour.generation,
        consumption: hour.consumption,
        netPower: hour.generation - hour.consumption,
        payment: 0,
      };
    }

    const netPower = hour.generation - hour.consumption;

    return {
      time: hour.time,
      dynamicPrice: communityHour.price,
      generation: hour.generation,
      consumption: hour.consumption,
      netPower,
      payment: calculateFinalPrice(
        communityHour.price,
        netPower
      ),
    };
  });
}

let hourlyTimer: ReturnType<typeof setTimeout> | null = null;
let safetyTimer: ReturnType<typeof setInterval> | null = null;
let autoRefreshActive = false;

async function loadCommunityForecast() {
  if (loading.value) return;

  loading.value = true;
  error.value = '';

  try {
    rows.value = shapeRows(await getCommunityForecast());
  } catch (e: unknown) {
    error.value =
      e instanceof Error
        ? e.message
        : 'Failed to load price forecast';

    console.error('Failed to load price forecast:', e);
  } finally {
    loading.value = false;
  }
}

function scheduleHourlyRefresh() {
  const now = new Date();
  const next = new Date(now);

  next.setHours(now.getHours() + 1, 0, 5, 0);

  hourlyTimer = setTimeout(async () => {
    await loadCommunityForecast();

    if (autoRefreshActive) {
      scheduleHourlyRefresh();
    }
  }, next.getTime() - now.getTime());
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

function startAutoRefresh() {
  stopAutoRefresh();

  autoRefreshActive = true;
  scheduleHourlyRefresh();

  safetyTimer = setInterval(
    () => void loadCommunityForecast(),
    5 * 60 * 1000
  );
}

export function useCommunityForecast() {
  return {
    forecast,
    hasForecast,
    loading,
    error,
    loadCommunityForecast,
    startAutoRefresh,
    stopAutoRefresh,
  };
}
