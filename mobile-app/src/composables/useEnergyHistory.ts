import { ref, computed } from 'vue';

export interface EnergyPoint {
  time: number;
  label: string;
  generation: number;
  consumption: number;
}

interface EnergyHubReading {
  _time: string;
  generation: number;
  consumption: number;
}

const ENERGYHUB_URL = (import.meta.env.VITE_ENERGYHUB_URL ?? '').replace(/\/$/, '');
const HUB_TOKEN = import.meta.env.VITE_HUB_API_TOKEN;

const RANGE = '-30d';

// Local-day key: YYYY-MM-DD
const dayKey = (ms: number) => {
  const d = new Date(ms);

  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// Retrieve raw energy readings through the Energy Hub.
// No InfluxDB token is required in the frontend.
async function queryRawReadings(
  householdId: string
): Promise<EnergyHubReading[]> {
  const response = await fetch(
    `${ENERGYHUB_URL}/energy/${encodeURIComponent(householdId)}?from=${RANGE}`,
    {
      headers: {
        Accept: 'application/json',
        ...(HUB_TOKEN ? { 'X-API-Token': HUB_TOKEN } : {}),
      },
    }
  );

  if (!response.ok) {
    throw new Error(`Energy history request failed (${response.status})`);
  }

  const data: unknown = await response.json();

  if (!Array.isArray(data)) {
    throw new Error('Invalid energy history response');
  }

  return data as EnergyHubReading[];
}

export function useEnergyHistory() {
  const readings = ref<EnergyPoint[]>([]);
  const loading = ref(false);
  const error = ref<string | null>(null);
  const selectedDate = ref('');

  // silent = true refreshes the data in the background without showing the spinner
  async function loadHistory(householdId: string, silent = false) {
    if (!householdId) {
      error.value = 'Household ID is not available';
      return;
    }

    if (!silent) loading.value = true;
    error.value = null;

    try {
      const rows = await queryRawReadings(householdId);

      readings.value = rows
        .map((r) => ({
          time: new Date(r._time).getTime(),
          generation: Number(r.generation),
          consumption: Number(r.consumption),
        }))
        .filter(
          (p) =>
            !Number.isNaN(p.time) &&
            Number.isFinite(p.generation) &&
            Number.isFinite(p.consumption)
        )
        .sort((a, b) => a.time - b.time)
        .map((p) => ({
          ...p,
          label: new Date(p.time).toLocaleString('en-GB', {
            day: '2-digit',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          }),
        }));
    } catch (err: unknown) {
      console.error('Failed to load energy history', err);

      error.value =
        err instanceof Error
          ? err.message
          : 'Could not load energy history';
    } finally {
      if (!silent) loading.value = false;
    }
  }

  // Days containing at least one reading
  const daysWithData = computed(
    () => new Set(readings.value.map((p) => dayKey(p.time)))
  );

  // Filter readings by selected local date
  const filtered = computed(() => {
    if (!selectedDate.value) return readings.value;

    return readings.value.filter(
      (p) => dayKey(p.time) === selectedDate.value
    );
  });

  // Highest generation reading
  const peakGeneration = computed(() =>
    filtered.value.reduce<EnergyPoint | null>(
      (best, p) =>
        !best || p.generation > best.generation ? p : best,
      null
    )
  );

  // Highest consumption reading
  const peakConsumption = computed(() =>
    filtered.value.reduce<EnergyPoint | null>(
      (best, p) =>
        !best || p.consumption > best.consumption ? p : best,
      null
    )
  );

  // Average generation or consumption per reading
  const average = (key: 'generation' | 'consumption') => {
    const values = filtered.value;

    return values.length
      ? values.reduce((sum, p) => sum + p[key], 0) / values.length
      : 0;
  };

  const avgGeneration = computed(() => average('generation'));
  const avgConsumption = computed(() => average('consumption'));

  return {
    readings,
    loading,
    error,
    selectedDate,
    filtered,
    daysWithData,
    peakGeneration,
    peakConsumption,
    avgGeneration,
    avgConsumption,
    loadHistory,
  };
}