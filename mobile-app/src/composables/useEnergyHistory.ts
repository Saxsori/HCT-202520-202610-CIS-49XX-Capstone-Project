import { ref, computed } from 'vue';
import { getActual } from '@/services/forcastApi';

export interface HourlyPoint {
  hourStart: number;   // unix ms, start of the hour
  label: string;       // e.g. "05 Nov, 14:00"
  generation: number;  // kWh
  consumption: number; // kWh
}

// Local-day key, 'YYYY-MM-DD'
const dayKey = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export function useEnergyHistory() {
  const hourly = ref<HourlyPoint[]>([]);
  const loading = ref(false);
  const error = ref<string | null>(null);
  const selectedDate = ref(''); // 'YYYY-MM-DD', empty = all dates

  async function loadHistory(householdId: string) {
    if (!householdId) return;
    loading.value = true;
    error.value = null;

    try {
      // Measured readings only, so it shows whatever exists (even a few hours)
      const rows = await getActual(householdId, '30days');

      // Group readings by hour and average them
      const buckets = new Map<number, { gen: number[]; con: number[] }>();
      for (const r of rows) {
        if (r.generation == null || r.consumption == null) continue;

        const d = new Date(r.time);
        d.setMinutes(0, 0, 0);
        const key = d.getTime();

        const bucket = buckets.get(key) ?? { gen: [], con: [] };
        bucket.gen.push(Number(r.generation));
        bucket.con.push(Number(r.consumption));
        buckets.set(key, bucket);
      }

      const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

      hourly.value = [...buckets.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([hourStart, b]) => ({
          hourStart,
          label: new Date(hourStart).toLocaleString('en-GB', {
            day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit',
          }),
          generation: avg(b.gen),
          consumption: avg(b.con),
        }));
    } catch (err: any) {
      console.error('Failed to load energy history', err);
      error.value = err?.message ?? 'Could not load energy history';
    } finally {
      loading.value = false;
    }
  }

  // Days that have at least one reading (used to enable only those in the calendar)
  const daysWithData = computed(() => new Set(hourly.value.map((p) => dayKey(p.hourStart))));

  // Date filter (local day)
  const filtered = computed(() => {
    if (!selectedDate.value) return hourly.value;
    return hourly.value.filter((p) => dayKey(p.hourStart) === selectedDate.value);
  });

  const peakGeneration = computed(() =>
    filtered.value.reduce<HourlyPoint | null>((best, p) => (!best || p.generation > best.generation ? p : best), null),
  );
  const peakConsumption = computed(() =>
    filtered.value.reduce<HourlyPoint | null>((best, p) => (!best || p.consumption > best.consumption ? p : best), null),
  );

  return {
    loading, error, selectedDate, filtered, daysWithData,
    peakGeneration, peakConsumption, loadHistory,
  };
}