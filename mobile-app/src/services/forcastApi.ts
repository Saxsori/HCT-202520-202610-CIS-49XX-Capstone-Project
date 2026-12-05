const FORECAST_API_URL = (import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '')
const FORECAST_API_TOKEN = import.meta.env.VITE_FORECAST_API_TOKEN ?? ''



// Every forecast request goes through here so the token is always sent.
// If your backend expects "X-API-Key" instead, swap the header below.
const apiFetch = (url: string) =>
  fetch(url, {
    headers: FORECAST_API_TOKEN ? { 'X-API-Token': FORECAST_API_TOKEN } : {},
  });

export type ForecastPeriod =
  | 'today'
  | '7days'
  | '14days'
  | '30days';

export class NotEnoughDataError extends Error {
  hoursCollected: number;
  hoursRequired: number;

  constructor(message: string, collected = 0, required = 0) {
    super(message);
    this.name = 'NotEnoughDataError';
    this.hoursCollected = collected;
    this.hoursRequired = required;
  }
}

export const getForecast = async (
  householdId: string,
  period: ForecastPeriod = 'today'
) => {
  const response = await apiFetch(
    `${FORECAST_API_URL}/api/forecast/${encodeURIComponent(
      householdId
    )}?period=${period}`
  );

  const data = await response.json().catch(() => ({}));

  if (response.status === 425) {
    const d = data.detail ?? {};

    throw new NotEnoughDataError(
      typeof d === 'string'
        ? d
        : d.message ?? 'Not enough data collected yet',
      Number(d.hours_collected ?? 0),
      Number(d.hours_required ?? 0)
    );
  }

  if (!response.ok) {
    const detail =
      typeof data.detail === 'string'
        ? data.detail
        : JSON.stringify(data.detail ?? 'Failed to load forecast');

    throw new Error(`Forecast error (${response.status}): ${detail}`);
  }

  return Array.isArray(data.forecast) ? data.forecast : [];
};

export const getAccuracy = async (
  householdId: string,
  period: ForecastPeriod = 'today'
): Promise<number | null> => {
  const response = await apiFetch(
    `${FORECAST_API_URL}/api/forecast/${encodeURIComponent(
      householdId
    )}/accuracy?period=${period}`
  );

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const detail =
      typeof data.detail === 'string'
        ? data.detail
        : JSON.stringify(data.detail ?? 'Failed to load accuracy');

    throw new Error(`Accuracy error (${response.status}): ${detail}`);
  }

  const value = data.accuracy_percent;

  if (value === null || value === undefined || value === '') {
    return null;
  }

  const accuracy = Number(value);

  return Number.isFinite(accuracy) && accuracy >= 0 && accuracy <= 100
    ? accuracy
    : null;
};

// Measured readings only (no forecast). Works even when the household
// does not have enough history for the model yet.
export const getActual = async (
  householdId: string,
  period: ForecastPeriod = '30days'
) => {
  const response = await apiFetch(
    `${FORECAST_API_URL}/api/forecast/${encodeURIComponent(
      householdId
    )}/actual?period=${period}`
  );

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const detail =
      typeof data.detail === 'string'
        ? data.detail
        : JSON.stringify(data.detail ?? 'Failed to load energy history');

    throw new Error(`Energy history error (${response.status}): ${detail}`);
  }

  return Array.isArray(data.actual) ? data.actual : [];
};

// Whole-community forecast for the next few hours. Used to estimate prices.
export interface CommunityForecastHour {
  time: string;
  total_generation: number;
  total_consumption: number;
  total_surplus: number;
  total_deficit: number;
  household_count: number;
  history_hours: number;
}

export const getCommunityForecast = async (): Promise<
  CommunityForecastHour[]
> => {
  const response = await apiFetch(`${FORECAST_API_URL}/api/community/forecast`);

  const data = await response.json().catch(() => ({}));

  if (response.status === 425) {
    const detail = data.detail ?? {};

    throw new NotEnoughDataError(
      detail.message ?? 'Not enough community history',
      Number(detail.hours_collected ?? 0),
      Number(detail.hours_required ?? 0)
    );
  }

  if (!response.ok) {
    throw new Error(
      `Community forecast error (${response.status}): ${
        typeof data.detail === 'string'
          ? data.detail
          : JSON.stringify(data.detail ?? 'Request failed')
      }`
    );
  }

  return Array.isArray(data.forecast) ? data.forecast : [];
};