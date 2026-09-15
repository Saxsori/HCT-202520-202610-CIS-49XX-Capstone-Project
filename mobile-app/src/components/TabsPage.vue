<template>
	<ion-page>
		<ion-tabs>
			<ion-router-outlet />
			<ion-tab-bar slot="bottom">
				<ion-tab-button tab="home" href="/home">
					<ion-icon :icon="home" />
					<ion-label>Home</ion-label>
				</ion-tab-button>

				<ion-tab-button tab="energy" href="/energy">
					<ion-icon :icon="bulb" />
					<ion-label>Energy Dashboard</ion-label>
				</ion-tab-button>

				<ion-tab-button tab="forecast" href="/forecast">
					<ion-icon :icon="analytics" />
					<ion-label>Energy Forecast</ion-label>
				</ion-tab-button>

				<ion-tab-button tab="ranking" href="/ranking">
					<ion-icon :icon="trophy" />
					<ion-label>Ranking</ion-label>
				</ion-tab-button>
			</ion-tab-bar>
		</ion-tabs>
	</ion-page>
</template>

<script setup lang="ts">
import { IonPage, IonTabs, IonRouterOutlet, IonTabBar, IonTabButton, IonLabel, IonIcon } from '@ionic/vue';
import { home, colorWand, bulb, trophy, analytics } from 'ionicons/icons';
</script>