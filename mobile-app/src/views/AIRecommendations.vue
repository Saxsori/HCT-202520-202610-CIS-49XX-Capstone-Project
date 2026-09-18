<template>
	<ion-page>
		<main-header header-title="AI Recommendations" />
		<ion-content class="ion-padding">

			<!-- Top Card -->
			<ion-card>
				<ion-card-content>
					<div class="card-top-row">
						<span class="badge-impact">● HIGH IMPACT · TODAY</span>
						<ion-badge color="primary" class="pts-badge">+34 pts</ion-badge>
					</div>
					<h2>Shift Laundry to Peak Solar Hours</h2>
					<p class="card-desc">
						Solar peaks 11am-2pm at 4.8 kWh surplus. Running laundry during this window avoids grid draw.
					</p>
					<div class="stats-row">
						<div class="stat">
							<span class="stat-val text-primary">+34</span>
							<span class="stat-label">score pts</span>
						</div>
						<div class="stat">
							<span class="stat-val text-info">1.4</span>
							<span class="stat-label">kWh saved</span>
						</div>
						<div class="stat">
							<span class="stat-val text-warning">92%</span>
							<span class="stat-label">confidence</span>
						</div>
					</div>
					<ion-button expand="block" color="primary" @click="applySuggestion">
						Apply This Suggestion
					</ion-button>
				</ion-card-content>
			</ion-card>

			<!-- Medium Card -->
			<ion-card>
				<ion-card-content>
					<div class="card-header-row">
						<h3>Reduce Evening Consumption</h3>
						<ion-badge color="medium">Medium</ion-badge>
					</div>
					<p class="card-desc">
						3 neighbors need energy 6-9pm. Dimming lights 20% frees 0.6 kWh for transfer — earns 12 bonus pts.
					</p>
					<div class="tag-row">
						<ion-badge color="primary">+12 pts</ion-badge>
						<ion-badge color="info">0.6 kWh</ion-badge>
					</div>
				</ion-card-content>
			</ion-card>

			<!-- Timing Card -->
			<ion-card class="timing-card">
				<ion-card-content>
					<div class="card-header-row">
						<h3>Pre-Cool Before Peak</h3>
						<ion-badge color="warning">Timing</ion-badge>
					</div>
					<p class="card-desc">Run A/C 1-3pm using solar surplus. Reduces evening grid demand.</p>
				</ion-card-content>
			</ion-card>
		</ion-content>
	</ion-page>
</template>

<script setup lang="ts">
import MainHeader from '@/components/MainHeader.vue';
import { IonPage, IonContent, IonCard, IonCardContent, IonBadge, IonButton } from '@ionic/vue';

const applySuggestion = () => {
	console.log('Applying suggestion');
	// Add your logic here
};
</script>

<style scoped>
.header h1 { font-size: 22px; font-weight: 700; letter-spacing: -0.5px; margin: 0; }
.header p  { font-size: 12px; color: var(--ion-color-medium); margin-top: 1px; }

.card-top-row {
	display: flex;
	justify-content: space-between;
	align-items: center;
	margin-bottom: 10px;
}

.badge-impact {
	font-size: 10px;
	font-weight: 700;
	color: var(--ion-color-primary);
	letter-spacing: 0.8px;
}

.pts-badge { border-radius: 20px; }

ion-card h2 { font-size: 17px; font-weight: 700; margin: 0 0 6px; }
ion-card h3 { font-size: 15px; font-weight: 700; margin: 0; }

.card-desc { font-size: 13px; color: var(--ion-color-medium); line-height: 1.5; margin-bottom: 14px; }

.card-header-row {
	display: flex;
	justify-content: space-between;
	align-items: center;
	margin-bottom: 8px;
}

.stats-row { display: flex; gap: 24px; margin-bottom: 16px; }
.stat { display: flex; flex-direction: column; gap: 2px; }
.stat-val { font-size: 22px; font-weight: 700; }
.stat-label { font-size: 11px; color: var(--ion-color-medium); }

.text-primary { color: var(--ion-color-primary); }
.text-info    { color: var(--ion-color-info); }
.text-warning { color: var(--ion-color-warning); }

.tag-row { display: flex; gap: 8px; }

/* Timing card gets a subtle warning tint, same rgba approach as Step 23 */
.timing-card {
	--background: rgba(var(--ion-color-warning-rgb), 0.06);
	border-color: rgba(var(--ion-color-warning-rgb), 0.25);
}
</style>