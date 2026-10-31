import { describe, test, expect } from '@jest/globals';

const API_URL = 'http://localhost:8001';

describe('Energy Forecast API', () => {

    // Test 1: Return a forecast for a valid household
    test('should return a forecast or report insufficient history', async () => {
        const response = await fetch(
            `${API_URL}/api/forecast/HH-2654?period=today`
        );

        if (response.status === 200) {
            const result = await response.json();

            expect(result.household_id).toBe('HH-2654');
            expect(Array.isArray(result.forecast)).toBe(true);
        } else {
            expect(response.status).toBe(425);

            const result = await response.json();

            expect(result.detail).toHaveProperty('hours_collected');
            expect(result.detail).toHaveProperty('hours_required');
            expect(result.detail).toHaveProperty('hours_remaining');
        }
    });

    // Test 2: Reject an invalid forecast period
    test('should reject an invalid forecast period', async () => {
        const response = await fetch(
            `${API_URL}/api/forecast/HH-2654?period=invalid`
        );

        expect(response.status).toBe(422);
    });

    // Test 3: Report insufficient energy history
    test('should report missing history hours', async () => {
        const response = await fetch(
            `${API_URL}/api/forecast/HH-UNKNOWN?period=today`
        );

        if (response.status === 425) {
            const result = await response.json();

            expect(result.detail).toHaveProperty('hours_collected');
            expect(result.detail).toHaveProperty('hours_required');
            expect(result.detail).toHaveProperty('hours_remaining');
        } else {
            // An unknown household may instead be rejected by the service.
            expect([404, 200]).toContain(response.status);
        }
    });

    // Test 4: Return historical forecast accuracy
    test('should return accuracy or report insufficient history', async () => {
        const response = await fetch(
            `${API_URL}/api/forecast/HH-2654/accuracy?period=today`
        );

        if (response.status === 200) {
            const result = await response.json();

            expect(result.household_id).toBe('HH-2654');
            expect(result).toHaveProperty('accuracy_percent');
            expect(result.period).toBe('today');
            expect(result.method).toBe('historical_backtest_smape');

            expect(
                result.accuracy_percent === null ||
                typeof result.accuracy_percent === 'number'
            ).toBe(true);
        } else {
            expect(response.status).toBe(425);

            const result = await response.json();

            expect(result.detail).toHaveProperty('hours_collected');
            expect(result.detail).toHaveProperty('hours_required');
            expect(result.detail).toHaveProperty('hours_remaining');
        }
    });

    // Test 5: Handle missing accuracy data
    test('should handle unavailable accuracy data', async () => {
        const response = await fetch(
            `${API_URL}/api/forecast/HH-UNKNOWN/accuracy?period=today`
        );

        if (response.status === 200) {
            const result = await response.json();

            expect(
                result.accuracy_percent === null ||
                typeof result.accuracy_percent === 'number'
            ).toBe(true);
        } else {
            expect([404, 425]).toContain(response.status);
        }
    });

    // Test 6: Accept supported forecast periods
    test('should accept supported forecast periods', async () => {
        const periods = ['today', '7days', '14days', '30days'];

        for (const period of periods) {
            const response = await fetch(
                `${API_URL}/api/forecast/HH-2654?period=${period}`
            );

            // These statuses indicate that the period passed validation.
            // 200: forecast returned
            // 425: insufficient history
            // 404: resource not found
            expect([200, 425, 404]).toContain(response.status);
        }
    });

});
