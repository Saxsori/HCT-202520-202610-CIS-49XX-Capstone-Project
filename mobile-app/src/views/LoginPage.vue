<template>
	<ion-page>
		<ion-header>
			<ion-toolbar>
				<ion-title>Login</ion-title>
			</ion-toolbar>
		</ion-header>

		<ion-content class="ion-padding" :fullscreen="true">
			<div class="flex min-h-full flex-col justify-center gap-6 px-2">
				<div class="flex flex-col gap-1 text-center">
					<h1 class="text-2xl font-semibold">Welcome back</h1>
					<p class="text-sm" style="color: var(--ion-color-medium)">
						Sign in with your household credentials
					</p>
				</div>

				<form @submit.prevent="submit" class="flex flex-col gap-4">
					<ion-item fill="outline" shape="round">
						<ion-input
							v-model="householdId"
							type="text"
							placeholder="Household Id"
							label="Household Id"
							label-placement="floating"
							autocomplete="username"
							inputmode="text"
							enterkeyhint="next"
							required
						/>
					</ion-item>

					<ion-item fill="outline" shape="round">
						<ion-input
							v-model="password"
							placeholder="Password"
							type="password"
							label="Password"
							label-placement="floating"
							autocomplete="current-password"
							enterkeyhint="go"
							required
						/>
					</ion-item>

					<p v-if="errorMessage" class="text-sm" style="color: var(--ion-color-danger)">
						{{ errorMessage }}
					</p>

					<ion-button expand="block" shape="round" type="submit" :disabled="loading">
						<ion-spinner v-if="loading" name="crescent" class="mr-2" />
						{{ loading ? 'Logging in...' : 'Log in' }}
					</ion-button>
				</form>
			</div>
		</ion-content>
	</ion-page>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import axios from 'axios';
import { IonHeader, IonToolbar, IonTitle, IonContent, IonPage, IonInput, IonItem, IonButton, IonSpinner } from '@ionic/vue';
import { useAuth } from '@/composables/useAuth';

const { login } = useAuth();
const router = useRouter();

const householdId = ref('');
const password = ref('');
const loading = ref(false);
const errorMessage = ref('');

const submit = async () => {
	if (loading.value) return;

	if (!householdId.value.trim() || !password.value) {
		errorMessage.value = 'Please enter your household ID and password';
		return;
	}

	loading.value = true;
	errorMessage.value = '';

	try {
		// TODO: replace with the real device ID (e.g. Capacitor Device plugin)
		await login(householdId.value.trim(), password.value, 'device-id-placeholder');
		await router.replace('/home'); // replace so Back doesn't return to the login page
	} catch (error) {
		if (axios.isAxiosError(error)) {
			if (!error.response) {
				errorMessage.value = 'Cannot reach the server. Please check your connection.';
			} else if (error.response.status === 401) {
				errorMessage.value = 'Invalid household ID or password';
			} else if (error.response.status === 422) {
				errorMessage.value = 'Please check the details you entered';
			} else {
				errorMessage.value = error.response.data?.detail ?? 'Login failed. Please try again.';
			}
		} else {
			errorMessage.value = 'Login succeeded but your profile could not be loaded.';
		}
		console.error('Login error:', error);
	} finally {
		loading.value = false;
	}
};
</script>