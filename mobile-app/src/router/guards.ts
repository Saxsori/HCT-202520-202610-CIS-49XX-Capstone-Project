import type { Router } from 'vue-router';
import { useAuth } from '@/composables/useAuth';


export function registerAuthGuard(router: Router) {
	router.beforeEach(async (to) => {
		const { isAuthenticated, init, isInitialized } = useAuth();

		if (!isInitialized.value)
			await init();

		const requiresAuth = to.meta.requiresAuth !== false;

		if (requiresAuth && !isAuthenticated.value)
			return { name: 'Login' }; 

		if (to.name === 'Login' && isAuthenticated.value)
			return { name: 'Home' };

		return true
	});
}