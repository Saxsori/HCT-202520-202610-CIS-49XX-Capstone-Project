<template>
	<ion-page>
		<ion-tabs>
			<ion-router-outlet />
			<ion-tab-bar slot="bottom">
				<ion-tab-button tab="home" href="/home">
					<ion-icon :icon="home" />
					<ion-label>Home</ion-label>
				</ion-tab-button>

				<ion-tab-button tab="forecast" href="/forecast">
					<ion-icon :icon="analytics" />
					<ion-label>Energy Forecast</ion-label>
				</ion-tab-button>

				<ion-tab-button tab="Transferhistory" href="/Transferhistory">
					<ion-icon :icon="trophy" />
					<ion-label>Transfer History</ion-label>
				</ion-tab-button>
				<ion-tab-button tab="history" href="/history">
				<ion-icon :icon="time" />
				<ion-label>History</ion-label>
				</ion-tab-button>
			</ion-tab-bar>
		</ion-tabs>
	</ion-page>
</template>

<script setup lang="ts">
import { IonPage, IonTabs, IonRouterOutlet, IonTabBar, IonTabButton, IonLabel, IonIcon } from '@ionic/vue';
import { home, colorWand, bulb, trophy, analytics , time  } from 'ionicons/icons';
</script>