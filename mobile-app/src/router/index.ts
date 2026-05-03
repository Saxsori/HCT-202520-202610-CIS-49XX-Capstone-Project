import { createRouter, createWebHistory } from '@ionic/vue-router';
import { RouteRecordRaw } from 'vue-router';
import HomePage from '../views/HomePage.vue';
import LoginPage from '../views/LoginPage.vue';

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
    path: '/home',
    name: 'Home',
    component: HomePage,
    meta: { requiresAuth: true }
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
