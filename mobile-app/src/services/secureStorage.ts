import { Preferences } from '@capacitor/preferences'

// Note: This is a simple wrapper around Capacitor Preferences to provide a more convenient API for storing and retrieving data.
// @Capacitor/Preferences is a key-value storage system that is available on both iOS and Android. It is not intended for storing large amounts of data, but rather for small pieces of data such as user preferences or settings.
// It is NOT Encrypted, so it should not be used for storing sensitive information such as passwords or tokens. For sensitive information, consider using a secure storage solution such as @capacitor/secure-storage or @ionic/storage or ionic identity Vault which use
// IOS Keychain and Android Keystore to securely store data. These solutions provide encryption and other security features to protect sensitive information.


const ACCESS_TOKEN_KEY = import.meta.env.VITE_ACCESS_TOKEN_KEY || 'access_token'
const REFRESH_TOKEN_KEY = import.meta.env.VITE_REFRESH_TOKEN_KEY || 'refresh_token'

export const secureStorage = {
	async setAccessToken(token: string): Promise<void> {
		await Preferences.set({ key: ACCESS_TOKEN_KEY, value: token })
	},

	async getAccessToken(): Promise<string | null> {
		const { value } = await Preferences.get({ key: ACCESS_TOKEN_KEY })
		return value || null
	},

	async removeAccessToken(): Promise<void> {
		await Preferences.remove({ key: ACCESS_TOKEN_KEY })
	},

	async setRefreshToken(token: string): Promise<void> {
		await Preferences.set({ key: REFRESH_TOKEN_KEY, value: token })
	},

	async getRefreshToken(): Promise<string | null> {
		const { value } = await Preferences.get({ key: REFRESH_TOKEN_KEY })
		return value || null
	},

	async removeRefreshToken(): Promise<void> {
		await Preferences.remove({ key: REFRESH_TOKEN_KEY })
	}
}