import { ref, computed } from 'vue'
import { api } from '../services/api'
import { secureStorage } from '../services/secureStorage'


interface Household {
	id: string
	household_id: string
}


const user = ref<Household | null>(null)
const isInitialized = ref(false)
const isAuthenticated = computed(() => user.value !== null)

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
	const accessToken = await secureStorage.getAccessToken()
	if (accessToken) {
		try {
			await fetchCurrentUser()
		} catch (error) {
			console.error('Error fetching current user during init:', error)
			await secureStorage.removeAccessToken()
			await secureStorage.removeRefreshToken()
			user.value = null
		}
	} 
	isInitialized.value = true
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