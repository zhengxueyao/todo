import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import * as api from '../api'
import type { User } from '../types'

const TOKEN_KEY = 'todo_token'
const USER_KEY = 'todo_user'

export const useAuthStore = defineStore('auth', () => {
  const token = ref(localStorage.getItem(TOKEN_KEY) ?? '')
  const user = ref<User | null>(readUser())
  const isAuthenticated = computed(() => Boolean(token.value))

  function readUser(): User | null {
    const saved = localStorage.getItem(USER_KEY)
    if (!saved) return null

    try {
      return JSON.parse(saved) as User
    } catch {
      localStorage.removeItem(USER_KEY)
      return null
    }
  }

  function saveSession(nextToken: string, nextUser: User) {
    token.value = nextToken
    user.value = nextUser
    localStorage.setItem(TOKEN_KEY, nextToken)
    localStorage.setItem(USER_KEY, JSON.stringify(nextUser))
  }

  async function login(email: string, password: string) {
    const response = await api.login(email, password)
    saveSession(response.token, response.user)
  }

  async function register(email: string, password: string) {
    const response = await api.register(email, password)
    saveSession(response.token, response.user)
  }

  function logout() {
    token.value = ''
    user.value = null
    localStorage.removeItem(TOKEN_KEY)
    localStorage.removeItem(USER_KEY)
  }

  return { token, user, isAuthenticated, login, register, logout }
})
