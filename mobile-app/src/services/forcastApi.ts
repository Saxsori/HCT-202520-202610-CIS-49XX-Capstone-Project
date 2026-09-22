const FORECAST_API_URL = 'http://localhost:8001';

export const getForecast = async (householdId: string) => {
  const response = await fetch(
    `${FORECAST_API_URL}/api/forecast/${householdId}`
  );

  const data = await response.json();

  if (!response.ok) {
    throw new Error(
      data.detail?.message ||
      data.detail ||
      'Failed to load forecast'
    );
  }

  return data.forecast;
};

export const getAccuracy = async (householdId: string) => {
  const response = await fetch(
    `${FORECAST_API_URL}/api/forecast/${householdId}/accuracy`
  );

  const data = await response.json();

  if (!response.ok) {
    throw new Error(
      data.detail?.message ||
      data.detail ||
      'Failed to load accuracy'
    );
  }

  
  return data.accuracy_percent as number | string;
};