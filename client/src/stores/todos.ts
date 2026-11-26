import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import * as api from '../api'
import type { Todo } from '../types'
import { useAuthStore } from './auth'

export const useTodosStore = defineStore('todos', () => {
  const auth = useAuthStore()
  const todos = ref<Todo[]>([])
  const loading = ref(false)
  const error = ref('')
  const remainingCount = computed(() => todos.value.filter((todo) => !todo.completed).length)

  async function loadTodos() {
    const token = auth.token
    if (!token) return
    todos.value = []
    loading.value = true
    error.value = ''
    try {
      const result = await api.getTodos(token)
      if (auth.token === token) todos.value = result
    } catch (err) {
      error.value = err instanceof Error ? err.message : '加载 Todo 失败'
    } finally {
      loading.value = false
    }
  }

  async function addTodo(title: string, dueAt: string | null = null) {
    if (!auth.token) return
    const todo = await api.createTodo(auth.token, title, dueAt)
    todos.value.unshift(todo)
  }

  async function toggleTodo(todo: Todo) {
    if (!auth.token) return
    const updated = await api.updateTodo(auth.token, todo.id, { completed: !todo.completed })
    replaceTodo(updated)
  }

  async function renameTodo(todo: Todo, title: string, dueAt: string | null = todo.dueAt) {
    if (!auth.token) return
    const updated = await api.updateTodo(auth.token, todo.id, { title, dueAt })
    replaceTodo(updated)
  }

  async function removeTodo(id: string) {
    if (!auth.token) return
    await api.deleteTodo(auth.token, id)
    todos.value = todos.value.filter((todo) => todo.id !== id)
  }

  function replaceTodo(updated: Todo) {
    const index = todos.value.findIndex((todo) => todo.id === updated.id)
    if (index !== -1) todos.value[index] = updated
  }

  function clear() {
    todos.value = []
    error.value = ''
  }

  return { todos, loading, error, remainingCount, loadTodos, addTodo, toggleTodo, renameTodo, removeTodo, clear }
})
