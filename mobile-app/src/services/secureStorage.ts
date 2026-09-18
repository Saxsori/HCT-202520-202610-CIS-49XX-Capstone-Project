import { Capacitor } from '@capacitor/core'
import { SecureStorage } from '@aparajita/capacitor-secure-storage'

/**
 * Secure token storage wrapper.
 *
 * Native (iOS/Android): tokens are stored via @aparajita/capacitor-secure-storage,
 * which uses the iOS Keychain and Android Keystore (AES-GCM encrypted).
 *
 * Web: there is NO secure storage in a browser. The fallback below uses
 * localStorage and is DEV-ONLY. For production web, move the refresh token
 * to an httpOnly cookie (mirroring the admin flow) and keep the access token
 * in memory.
 */

const ACCESS_TOKEN_KEY = import.meta.env.VITE_ACCESS_TOKEN_KEY || 'access_token'
const REFRESH_TOKEN_KEY = import.meta.env.VITE_REFRESH_TOKEN_KEY || 'refresh_token'

const isNative = Capacitor.isNativePlatform()

async function setToken(key: string, value: string): Promise<void> {
	if (isNative) {
		await SecureStorage.set(key, value)
	} else {
		console.warn('[secureStorage] Using localStorage fallback (web) - not secure for production.')
		localStorage.setItem(key, value)
	}
}

async function getToken(key: string): Promise<string | null> {
	if (isNative) {
		const value = await SecureStorage.get(key)
		return typeof value === 'string' ? value : null
	}
	return localStorage.getItem(key)
}

async function removeToken(key: string): Promise<void> {
	if (isNative)
		await SecureStorage.remove(key)
	else
		localStorage.removeItem(key)
}

export const secureStorage = {
	async setAccessToken(token: string): Promise<void> {
		await setToken(ACCESS_TOKEN_KEY, token)
	},

	async getAccessToken(): Promise<string | null> {
		return getToken(ACCESS_TOKEN_KEY)
	},

	async removeAccessToken(): Promise<void> {
		await removeToken(ACCESS_TOKEN_KEY)
	},

	async setRefreshToken(token: string): Promise<void> {
		await setToken(REFRESH_TOKEN_KEY, token)
	},

	async getRefreshToken(): Promise<string | null> {
		return getToken(REFRESH_TOKEN_KEY)
	},

	async removeRefreshToken(): Promise<void> {
		await removeToken(REFRESH_TOKEN_KEY)
	},
}