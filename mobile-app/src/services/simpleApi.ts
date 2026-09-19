const API_BASE_URL = import.meta.env.VITE_API_BASE_URL!

export const simpleLogin = async (householdID: string, pin: string) => {
  const response = await fetch(`${API_BASE_URL}/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ 
      householdID: householdID.toUpperCase().trim(), 
      pin: pin 
    }),
  });
  
  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.detail || 'Login failed');
  }
  
  return await response.json();
};

// Verify If household ID exists
export const verifyHousehold = async (householdID: string) => {
  const response = await fetch(`${API_BASE_URL}/verify-household/${householdID}`);
  const data = await response.json();
  return data.exists;
};
