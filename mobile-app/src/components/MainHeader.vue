<template>
	<ion-header :translucent="false">
		<ion-toolbar class="app-toolbar">
			<!-- Plain element in the default slot instead of <ion-title>:
			     ion-title is single-line, fixed-height and (on iOS) absolutely centered,
			     which clips and misaligns a two-line block. -->
			<div class="header-title">
				<span class="title-text">{{ props.headerTitle }}</span>
				<span class="live-badge">
					<span class="live-dot" aria-hidden="true" />
					<template v-if="user?.household_id">
						<span class="household">{{ user.household_id }}</span>
						<span class="sep" aria-hidden="true">·</span>
					</template>
					<span class="live-label">Live</span>
				</span>
			</div>

			<ion-buttons slot="end">
				<ion-button fill="clear" color="medium" aria-label="Profile & Settings" @click="router.push('/settings')">
					<ion-icon slot="icon-only" :icon="settingsOutline" />
				</ion-button>
			</ion-buttons>
		</ion-toolbar>
	</ion-header>
</template>

<script setup lang="ts">
import { IonHeader, IonToolbar, IonButtons, IonButton, IonIcon } from '@ionic/vue';
import { watch, computed } from 'vue'
import { useAuth } from '@/composables/useAuth';
import { settingsOutline } from 'ionicons/icons';
import { useRouter } from 'vue-router';
import { useTokensBalance } from '../composables/useTokensBalance';
import { useOnboarding } from '../composables/useOnboarding';
import { useWallet } from '../composables/useWallet';


const { user } = useAuth();
const router = useRouter();
const props = defineProps<{
	headerTitle?: string;
}>();
const householdId = computed(() => user.value?.household_id || '');
const { checkAllowance } = useOnboarding();
const { refreshBalances } = useTokensBalance();
const { isConnected } = useWallet();


watch(
	[isConnected, householdId],
	async ([connected, id]) => {
		if (!connected || !id) return;
		try {
			await checkAllowance();
			await refreshBalances(id);
		} catch (e) {
			console.error(e);
		}
	},
	{ immediate: true }
);

</script>

<style scoped>
/* Taller than the default so both lines fit without clipping */
.app-toolbar {
	--min-height: 60px;
	--padding-start: 16px;
	--padding-end: 4px;
}

/* min-width: 0 lets the flex children shrink so long text truncates instead of overflowing */
.header-title {
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	gap: 2px;
	min-width: 0;
	max-width: 100%;
	padding: 6px 0;
}

.title-text {
	max-width: 100%;
	font-size: 20px;
	font-weight: 700;
	line-height: 1.2;
	letter-spacing: -0.3px;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

.live-badge {
	display: flex;
	align-items: center;
	gap: 5px;
	min-width: 0;
	max-width: 100%;
	font-size: 11px;
	line-height: 1.2;
	color: var(--ion-color-medium);
	white-space: nowrap;
}

/* The household id keeps its original casing and is the part that truncates */
.household {
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
}

.live-label {
	flex-shrink: 0;
	text-transform: uppercase;
	letter-spacing: 0.5px;
}

.sep { flex-shrink: 0; }

.live-dot {
	flex-shrink: 0;
	width: 6px;
	height: 6px;
	border-radius: 50%;
	background: var(--ion-color-primary);
	box-shadow: 0 0 6px var(--ion-color-primary);
	animation: pulse 2s ease-in-out infinite;
}

@keyframes pulse {
	0%, 100% { opacity: 1; transform: scale(1); }
	50% { opacity: 0.5; transform: scale(0.8); }
}

@media (max-width: 360px) {
	.title-text { font-size: 18px; }
}

@media (prefers-reduced-motion: reduce) {
	.live-dot { animation: none; }
}
</style>