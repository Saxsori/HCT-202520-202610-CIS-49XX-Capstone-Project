<template>
	<ion-page>
		<ion-tabs>
			<ion-router-outlet />
			<ion-tab-bar slot="bottom">
				<ion-tab-button tab="home" href="/home">
					<ion-icon :icon="homeOutline" />
					<ion-label>Home</ion-label>
				</ion-tab-button>

				<ion-tab-button tab="forecast" href="/forecast">
					<ion-icon :icon="analyticsOutline" />
					<ion-label>Energy Forecast</ion-label>
				</ion-tab-button>

				<ion-tab-button tab="wallet" href="/wallet">
					<ion-icon :icon="trophyOutline" />
					<ion-label>Settlement</ion-label>
				</ion-tab-button>
			</ion-tab-bar>
		</ion-tabs>
	</ion-page>
</template>

<script setup lang="ts">
import { IonPage, IonTabs, IonRouterOutlet, IonTabBar, IonTabButton, IonLabel, IonIcon } from '@ionic/vue';
import { homeOutline, trophyOutline, analyticsOutline } from 'ionicons/icons';
</script>