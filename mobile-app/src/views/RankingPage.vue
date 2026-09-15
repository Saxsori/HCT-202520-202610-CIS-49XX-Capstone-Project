<template>
	<ion-page>
		<main-header header-title="Rankings & Badges" />
		<ion-content class="ion-padding">
			
			<ion-segment v-model="activeTab" class="rank-segment">
				<ion-segment-button value="leaderboard">
					<ion-label>Leaderboard</ion-label>
				</ion-segment-button>
				<ion-segment-button value="achievements">
					<ion-label>My Achievements</ion-label>
				</ion-segment-button>
			</ion-segment>
			
			<!-- Position Card -->
			<ion-card>
				<ion-card-content>
					<p class="pos-label">YOUR POSITION</p>
					<p class="pos-number">#{{ myPosition }}</p>
					<p class="pos-sub">{{ myPoints }} pts · of {{ totalHouseholds }} households</p>

					<div class="progress-wrap">
						<div class="progress-bar-bg">
							<div class="progress-bar-fill" :style="{ width: progressPct + '%' }" />
						</div>
						<div class="progress-labels">
							<span>0</span>
							<span class="mid">{{ ptsToNext }} pts to reach #{{ myPosition - 1 }}</span>
							<span>{{ nextThreshold }}</span>
						</div>
					</div>
				</ion-card-content>
			</ion-card>

			<!-- Leaderboard -->
			<ion-card>
				<ion-card-content>
					<ion-list class="leaderboard" lines="none">
						<ion-item
							v-for="(entry, index) in leaderboard"
							:key="entry.id"
							class="list-item"
							:class="{ 'highlighted-row': entry.isMe }"
						>
							<span v-if="index < 3" class="medal" slot="start">{{ medals[index] }}</span>
							<span v-else class="rank-badge" slot="start">#{{ index + 1 }}</span>
		
							<ion-label>
								<p class="name" :class="{ 'text-primary': entry.isMe }">{{ entry.name }}</p>
							</ion-label>
		
							<div slot="end" class="score-wrap">
								<p class="score" :class="{ 'text-primary': entry.isMe }">{{ entry.points.toLocaleString() }}</p>
								<p class="delta" :class="entry.delta >= 0 ? 'text-primary' : 'text-danger'">
									{{ entry.delta >= 0 ? '+' : '' }}{{ entry.delta }} today
								</p>
							</div>
						</ion-item>
					</ion-list>
				</ion-card-content>
			</ion-card>
		</ion-content>
	</ion-page>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { IonPage, IonContent, IonCard, IonCardContent, IonList, IonItem, IonLabel, IonSegment, IonSegmentButton } from '@ionic/vue';
import MainHeader from '@/components/MainHeader.vue';

const activeTab = ref<'leaderboard' | 'achievements'>('leaderboard');
const medals = ['🥇', '🥈', '🥉'];

const myPosition = 4;
const myPoints = 847;
const totalHouseholds = 47;
const nextThreshold = 1175;
const ptsToNext = nextThreshold - myPoints;
const progressPct = Math.round((myPoints / nextThreshold) * 100);

const leaderboard = ref([
	{ id: 1, name: 'Al Barsha · HH-1102', points: 1175, delta: 18,  isMe: false },
	{ id: 2, name: 'Deira · HH-0234',     points: 1048, delta: 5,   isMe: false },
	{ id: 3, name: 'Jumeirah · HH-3301',  points: 970,  delta: 31,  isMe: false },
	{ id: 4, name: 'HH-2847',             points: 847,  delta: 23,  isMe: true  },
	{ id: 5, name: 'Mirdif · HH-0891',    points: 803,  delta: -4,  isMe: false },
	{ id: 6, name: 'Karama · HH-1455',    points: 754,  delta: 12,  isMe: false },
]);
</script>

<style scoped>
/* Segment — same affordance fix as the forecast page (Step 20) */
.rank-segment {
	--background: transparent;
	padding: 4px;
	background: var(--ion-item-background);
	border: 1px solid var(--ion-border-color);
	border-radius: 999px;
	margin: 16px 0;
}
.rank-segment ion-segment-button {
	--color: var(--ion-color-medium);
	--color-checked: var(--ion-color-primary-contrast);
	--background: transparent;
	--background-checked: var(--ion-color-primary);
	--indicator-color: transparent;
	--border-radius: 999px;
	min-height: 36px;
	font-weight: 600;
	text-transform: none;
}
.rank-segment ion-segment-button::part(indicator-background) {
	background: var(--ion-color-primary);
	border-radius: 999px;
}

.pos-label  { font-size: 11px; color: var(--ion-color-primary); font-weight: 600; letter-spacing: 1.5px; text-align: center; margin: 0; }
.pos-number { font-size: 56px; font-weight: 700; color: var(--ion-color-primary); text-align: center; line-height: 1; margin: 8px 0 4px; }
.pos-sub    { font-size: 13px; color: var(--ion-color-medium); text-align: center; margin: 0; }

.progress-wrap { margin-top: 16px; }
.progress-bar-bg   { height: 6px; background: var(--ion-border-color); border-radius: 3px; overflow: hidden; }
.progress-bar-fill { height: 100%; background: var(--ion-color-primary); border-radius: 3px; }
.progress-labels   { display: flex; justify-content: space-between; margin-top: 6px; font-size: 11px; color: var(--ion-color-medium); }
.progress-labels .mid { color: var(--ion-color-primary); }

.leaderboard { margin-top: 16px; background: transparent; }
.list-item {
	--background: var(--ion-item-background);
	--padding-start: 16px;
	--inner-padding-end: 16px;
	border-radius: 12px;
	margin-bottom: 6px;
}
.highlighted-row {
	--background: rgba(var(--ion-color-primary-rgb), 0.08);
	border: 1px solid rgba(var(--ion-color-primary-rgb), 0.25);
}

.rank-badge { font-size: 12px; color: var(--ion-color-primary); font-weight: 700; width: 28px; }
.medal      { font-size: 20px; width: 28px; }

.name { font-size: 14px; font-weight: 600; margin: 0; }
.text-primary { color: var(--ion-color-primary); }
.text-danger  { color: var(--ion-color-danger); }

.score-wrap { text-align: right; }
.score { font-size: 16px; font-weight: 700; margin: 0; }
.delta { font-size: 11px; font-weight: 600; margin: 0; }
</style>