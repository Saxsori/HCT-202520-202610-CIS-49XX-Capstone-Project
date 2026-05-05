import { createRouter, createWebHistory } from '@ionic/vue-router';
import { RouteRecordRaw } from 'vue-router';
import HomePage from '../views/HomePage.vue';
import LoginPage from '@/views/LoginPage.vue';
import RankingPage from '@/views/RankingPage.vue';
import AIRecommendations from '@/views/AI-Recommendations.vue';
import EnergyForcast from '@/views/EnergyForcast.vue';
const routes: Array<RouteRecordRaw> = [
  {
    path: '/',
    redirect: '/login'
  },
  {
    path: '/login',
    name: 'Login',
    component: LoginPage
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
    component: HomePage,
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
  history: createWebHistory(import.meta.env.BASE_URL),
  routes
});

// Navigation guard for authentication
router.beforeEach((to, from, next) => {
  const user = localStorage.getItem('user');
  
  // Check if route requires authentication
  if (to.meta.requiresAuth && !user) {
    // Redirect to login if not authenticated
    next('/login');
  } 
  // Redirect to home if already logged in and trying to access login page
  else if (to.path === '/login' && user) {
    next('/home');
  } 
  else {
    next();
  }
});

export default router;
