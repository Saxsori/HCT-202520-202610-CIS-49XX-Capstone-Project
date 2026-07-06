import { createRouter, createWebHistory  } from '@ionic/vue-router';
import { RouteRecordRaw } from 'vue-router';

const routes: Array<RouteRecordRaw> = [
  {
    path: '/',
    redirect: '/login'
  },
  {
    path: '/login',
    name: 'Login',
    component: () => import('@/views/LoginPage.vue')
  },
  {
    path: '/ranking',
    name: 'Ranking',
    meta : { requiresAuth: true },
    component: () => import('@/views/RankingPage.vue')
  },
  {
    path: '/home',
    name: 'Home',
    component: () => import('@/views/HomePage.vue'),
    meta: { requiresAuth: true }
  },
   {
    path: '/ai-recommendation',
    name: 'AIRecommendation',
    meta : { requiresAuth: true },
    component: () => import('@/views/AI-Recommendations.vue')
  },
  {
    path: '/energy-forcast',
    name: 'EnergyForcast',
    meta : { requiresAuth: true },
    component: () => import('@/views/EnergyForcast.vue')
  }
];

const router = createRouter({
  history: createWebHistory (import.meta.env.BASE_URL),
  routes
});

// Navigation guard for authentication
router.beforeEach((to, from, next) => {
  const user = localStorage.getItem('user');

  if (to.meta.requiresAuth && !user) {
    next({ name: 'Login', replace: true }); // replace clears history stack
  } else if (to.name === 'Login' && user) {
    next({ name: 'Home', replace: true });
  } else {
    next();
  }
});

export default router;
