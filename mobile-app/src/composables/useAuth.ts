import { ref, computed } from 'vue'
import { api } from '../services/api'
import { secureStorage } from '../services/secureStorage'


interface Household {
	id: string
	household_id: string
	first_name?: string | null
	last_name?: string | null
	email?: string | null
	household_type?: string | null
	household_location?: string | null
}


const user = ref<Household | null>(null)
const isInitialized = ref(false)
const isAuthenticated = computed(() => user.value !== null)


async function clearSession(): Promise<void> {
	await secureStorage.removeAccessToken()
	await secureStorage.removeRefreshToken()
	user.value = null
}

async function refreshSession(refreshToken: string): Promise<boolean> {
	try {
		const { data } = await api.post('/auth/refresh', { refresh_token: refreshToken })
		await secureStorage.setAccessToken(data.access_token)
		await secureStorage.setRefreshToken(data.refresh_token)
		await fetchCurrentUser()
		return true
	} catch {
		await clearSession()
		return false
	}
}


async function login(householdId: string, password: string, deviceId: string | null): Promise<void> {
	const { data } = await api.post('/auth/login', { household_id: householdId, password, device_id: deviceId })
	await secureStorage.setAccessToken(data.access_token)
	await secureStorage.setRefreshToken(data.refresh_token)
	await fetchCurrentUser()
}

async function fetchCurrentUser(): Promise<void> {
	try {
		const { data } = await api.get('/auth/me')
		user.value = data
	} catch (error) {
		user.value = null
	}
	isInitialized.value = true
}

async function logout(): Promise<void> {
	const refreshToken = await secureStorage.getRefreshToken()
	try {
		if (refreshToken) {
			await api.post('/auth/logout', { refresh_token: refreshToken })
		}
	} catch (error) {
		console.error('Error during logout:', error)
	} finally {
		await secureStorage.removeAccessToken()
		await secureStorage.removeRefreshToken()
		user.value = null
	}
}

async function init(): Promise<void> {
	if (isInitialized.value) return
	try {
		const accessToken = await secureStorage.getAccessToken()
		const refreshToken = await secureStorage.getRefreshToken()
	
		if (accessToken) {
			try {
				await fetchCurrentUser()
			} catch (error) {
				console.error('Error fetching current user during init:', error)
				if (refreshToken)
					await refreshSession(refreshToken)
				else
					await clearSession()
			}
		} else if (refreshToken) {
			await refreshSession(refreshToken)
		}
	} finally {
		isInitialized.value = true
	}
}

window.addEventListener('auth:logout', async () => {
	await secureStorage.removeAccessToken()
	await secureStorage.removeRefreshToken()
	user.value = null
})

export function useAuth() {
	return {
		user,
		isAuthenticated,
		isInitialized,
		login,
		logout,
		init,
	}
}