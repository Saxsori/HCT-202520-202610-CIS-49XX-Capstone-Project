import { createRouter, createWebHistory  } from '@ionic/vue-router';
import { RouteRecordRaw } from 'vue-router';

import HomePage from '@/views/HomePage.vue';
import LoginPage from '@/views/LoginPage.vue';
import EnergyForcast from '@/views/EnergyForcast.vue';
import AIRecommendations from '@/views/AIRecommendations.vue';
import RankingPage from '@/views/RankingPage.vue';
import TabsPage from '@/components/TabsPage.vue';
import { registerAuthGuard } from './guards';

const routes: Array<RouteRecordRaw> = [
	{
		path: '/',
		redirect: '/home',
	},
	{
		path: '/login',
		name: 'Login',
		component: LoginPage,
		meta: { requiresAuth: false },
	},
	{
		path: '/',
		component: TabsPage,
		children: [
			{
				path: '',
				redirect: '/home',
			},
			{
				path: 'home',
				name: 'Home',
				component: HomePage,
			},
			{
				path: 'energy',
				component: EnergyForcast,
			},
			{
				path: 'ai',
				component: AIRecommendations,
			},
			{
				path: 'ranking',
				component: RankingPage,
			},
			{
				path: '/forecast',
				component: EnergyForcast,
			}
		],
	},
];

const router = createRouter({
	history: createWebHistory(import.meta.env.BASE_URL),
	routes,
});

registerAuthGuard(router);

export default router;

