<template>
	<ion-page>
		<ion-header>
			<ion-toolbar>
				<ion-title>Login</ion-title>
			</ion-toolbar>
		</ion-header>
		<ion-content>
			<div> Login content</div>
			<ion-item>
				<ion-input
					v-model="householdId"
					placeholder="Household Id"
					type="text"
					label="Household Id"
					label-placement="floating"
					autocomplete="email"
				/>
			</ion-item>
			<ion-item>
				<ion-input
					v-model="password"
					placeholder="Password"
					type="password"
					label="Password"
					label-placement="floating"
					autocomplete="current-password"
				/>
			</ion-item>

			<p v-if="errorMessage" class="error-message">{{ errorMessage }}</p>

			<ion-button expand="block" :disabled="loading" @click="submit">
				{{ loading ? 'Logging in...' : 'Log in' }}
			</ion-button>

			
		</ion-content>
	</ion-page>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { IonHeader, IonToolbar, IonTitle, IonContent, IonPage, IonInput, IonItem, IonButton } from '@ionic/vue';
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
		await login(householdId.value, password.value, 'device-id-placeholder'); // Replace with actual device ID if needed
		router.push('/home');
	} catch (error) {
		errorMessage.value = 'An error occurred during login';
	} finally {
		loading.value = false;
	}
};
</script>