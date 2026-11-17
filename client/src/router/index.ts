import { createRouter, createWebHistory } from 'vue-router'
import LoginView from '../views/LoginView.vue'
import TodosView from '../views/TodosView.vue'
import CatWorldView from '../views/CatWorldView.vue'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', redirect: '/todos' },
    { path: '/login', component: LoginView },
    { path: '/todos', component: TodosView, meta: { requiresAuth: true } },
    { path: '/cat-world', component: CatWorldView, meta: { requiresAuth: true } },
  ],
})

router.beforeEach((to) => {
  const token = localStorage.getItem('todo_token')

  if (to.meta.requiresAuth && !token) {
    return { path: '/login' }
  }

  if (to.path === '/login' && token) {
    return { path: '/todos' }
  }
})

export default router
