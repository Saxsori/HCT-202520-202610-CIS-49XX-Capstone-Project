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
import { IonHeader, IonToolbar, IonTitle, IonContent, IonPage, IonInput, IonItem, IonButton, IonSpinner } from '@ionic/vue';
import { useAuth } from '@/composables/useAuth';

const { login } = useAuth();
const router = useRouter();

const householdId = ref('');
const password = ref('');
const loading = ref(false);
const errorMessage = ref('');

const submit = async () => {
	loading.value = true;
	errorMessage.value = '';

	try {
		// TODO: Replace 'device-id-placeholder' with actual device ID (e.g., from Capacitor Device plugin) if needed for your authentication flow
		await login(householdId.value, password.value, 'device-id-placeholder'); // Replace with actual device ID if needed
		router.push('/home');
	} catch (error) {
		errorMessage.value = 'An error occurred during login';
	} finally {
		loading.value = false;
	}
};
</script>
