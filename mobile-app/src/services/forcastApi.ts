const FORECAST_API_URL = 'http://localhost:8001';

export const getForecast = async (householdId: string) => {
  const response = await fetch(`${FORECAST_API_URL}/api/forecast/${householdId}`);
  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.detail?.message || data.detail || 'Failed to load forecast');
  }

  return data.forecast; // array of hourly forecast objects
};