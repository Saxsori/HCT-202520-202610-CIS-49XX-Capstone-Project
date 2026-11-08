<template>
	<ion-page>
		<ion-tabs>
			<ion-router-outlet />
			<ion-tab-bar slot="bottom">
				<ion-tab-button tab="home" href="/home">
					<ion-icon :icon="homeOutline" />
					<ion-label>Home</ion-label>
				</ion-tab-button>

				<ion-tab-button tab="history" href="/history">
					<ion-icon :icon="flash" />
					<ion-label>Energy Status</ion-label>
				</ion-tab-button>
				<ion-tab-button tab="settlement" href="/wallet">
					<ion-icon :icon="swapHorizontalOutline" />
					<ion-label>Settlement</ion-label>
				</ion-tab-button>
				<ion-tab-button tab="profile" href="/settings">
					<ion-icon :icon="personOutline" />
					<ion-label>Profile</ion-label>
				</ion-tab-button>
			</ion-tab-bar>
		</ion-tabs>
	</ion-page>
</template>

<script setup lang="ts">
import { IonPage, IonTabs, IonRouterOutlet, IonTabBar, IonTabButton, IonLabel, IonIcon } from '@ionic/vue';
import { homeOutline, flash, personOutline, swapHorizontalOutline } from 'ionicons/icons';
</script>