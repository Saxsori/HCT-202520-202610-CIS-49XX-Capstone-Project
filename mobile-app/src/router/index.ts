import { createRouter, createWebHistory  } from '@ionic/vue-router';
import { RouteRecordRaw } from 'vue-router';
import HomePage from '@/views/HomePage.vue';
import LoginPage from '@/views/LoginPage.vue';
import EnergyForcast from '@/views/EnergyForcast.vue';
import WalletPage from '@/views/WalletPage.vue';
import SettingsPage from '@/views/SettingsPage.vue';
import TabsPage from '@/components/TabsPage.vue';
import { registerAuthGuard } from './guards';
import EnergyHistory from '@/views/EnergyHistory.vue'
import TransferHistory from '@/views/TransferHistory.vue';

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
				path: 'Transferhistory',
				component: TransferHistory,
			},
			{
				path: 'forecast',
				component: EnergyForcast,
			},
			{
				path: 'history',
				component: EnergyHistory,
			},
			{
				path: 'wallet',
				component: WalletPage,
			},
			{
				path: 'settings',
				component: SettingsPage,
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

