
const FORECAST_API_URL = 'http://localhost:8001';

export type ForecastPeriod =
  | 'today'
  | '7days'
  | '14days'
  | '30days';

export const getForecast = async (
  householdId: string,
  period: ForecastPeriod = 'today'
) => {
  const response = await fetch(
    `${FORECAST_API_URL}/api/forecast/${encodeURIComponent(
      householdId
    )}?period=${period}`
  );

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const detail =
      typeof data.detail === 'string'
        ? data.detail
        : JSON.stringify(
            data.detail ?? 'Failed to load forecast'
          );

    throw new Error(
      `Forecast error (${response.status}): ${detail}`
    );
  }

  return Array.isArray(data.forecast)
    ? data.forecast
    : [];
};

export const getAccuracy = async (
  householdId: string,
  period: ForecastPeriod = 'today'
): Promise<number | null> => {
  const response = await fetch(
    `${FORECAST_API_URL}/api/forecast/${encodeURIComponent(
      householdId
    )}/accuracy?period=${period}`
  );

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const detail =
      typeof data.detail === 'string'
        ? data.detail
        : JSON.stringify(
            data.detail ?? 'Failed to load accuracy'
          );

    throw new Error(
      `Accuracy error (${response.status}): ${detail}`
    );
  }

  const value = data.accuracy_percent;

  if (
    value === null ||
    value === undefined ||
    value === ''
  ) {
    return null;
  }

  const accuracy = Number(value);

  return Number.isFinite(accuracy) &&
    accuracy >= 0 &&
    accuracy <= 100
    ? accuracy
    : null;
};
