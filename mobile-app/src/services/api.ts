import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios'
import { secureStorage } from './secureStorage'


const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api'

export const api = axios.create({
  baseURL: API_BASE_URL,
})

api.interceptors.request.use(
	async (config: InternalAxiosRequestConfig) => {
		const accessToken = await secureStorage.getAccessToken()
		if (accessToken) {
			config.headers = config.headers ?? {}
			config.headers.Authorization = `Bearer ${accessToken}`
		}
		return config
	},
	(error: AxiosError) => {
		return Promise.reject(error)
	}
)

let isRefreshing = false
let pendingQueue: Array<(token: string | null) => void> = [];

function resolvePendingQueue(token: string | null) {
	pendingQueue.forEach((callback) => callback(token));
	pendingQueue = [];
}

api.interceptors.response.use(
	(response) => response,
	async (error: AxiosError) => {
		const originalRequest = error.config as InternalAxiosRequestConfig & { _retry?: boolean };

		const isAuthEndpoint = originalRequest.url?.includes('/auth/refresh') || originalRequest.url?.includes('/auth/login');

		if (error.response?.status !== 401 || isAuthEndpoint || originalRequest._retry)
			return Promise.reject(error);

		if (isRefreshing) {
			return new Promise((resolve, reject) => {
				pendingQueue.push((token: string | null) => {
					if (!token) return reject(error);
					originalRequest.headers = originalRequest.headers ?? {};
					originalRequest.headers.Authorization = `Bearer ${token}`;
					resolve(api(originalRequest));
				});
			});
		}

		originalRequest._retry = true;
		isRefreshing = true;

		try {
			const refreshToken = await secureStorage.getRefreshToken();
			if (!refreshToken) throw error;

			const { data } = await api.post(`${API_BASE_URL}/auth/refresh`, { refresh_token: refreshToken });
			await secureStorage.setAccessToken(data.access_token);
			await secureStorage.setRefreshToken(data.refresh_token);

			resolvePendingQueue(data.access_token);

			originalRequest.headers = originalRequest.headers ?? {};
			originalRequest.headers.Authorization = `Bearer ${data.access_token}`;
			return api(originalRequest);
		} catch (refreshError) {
			console.error('Error refreshing access token:', refreshError);
			await secureStorage.removeAccessToken();
			await secureStorage.removeRefreshToken();
			resolvePendingQueue(null);
			window.dispatchEvent(new CustomEvent('auth:logout'));
			return Promise.reject(refreshError);
		} finally {
			isRefreshing = false;
		}
	}
);