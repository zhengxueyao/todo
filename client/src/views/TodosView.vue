<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ApiError } from '../api'
import CatPet from '../components/CatPet.vue'
import type { Todo } from '../types'
import { useAuthStore } from '../stores/auth'
import { useTodosStore } from '../stores/todos'

const router = useRouter()
const auth = useAuthStore()
const todosStore = useTodosStore()
const newTitle = ref('')
const editingId = ref<string | null>(null)
const editingTitle = ref('')
const filter = ref<'all' | 'active' | 'completed'>('all')
const actionError = ref('')
const busy = ref(false)

const visibleTodos = computed(() => {
  if (filter.value === 'active') return todosStore.todos.filter((todo) => !todo.completed)
  if (filter.value === 'completed') return todosStore.todos.filter((todo) => todo.completed)
  return todosStore.todos
})

onMounted(() => todosStore.loadTodos())

async function addTodo() {
  const title = newTitle.value.trim()
  if (!title || busy.value) return
  actionError.value = ''
  busy.value = true
  try {
    await todosStore.addTodo(title)
    newTitle.value = ''
  } catch (err) {
    actionError.value = err instanceof ApiError ? err.message : '创建失败'
  } finally {
    busy.value = false
  }
}

async function toggle(todo: Todo) {
  if (busy.value) return
  actionError.value = ''
  busy.value = true
  try {
    await todosStore.toggleTodo(todo)
  } catch (err) {
    actionError.value = err instanceof ApiError ? err.message : '更新失败'
  } finally {
    busy.value = false
  }
}

async function startEditing(todo: Todo) {
  editingId.value = todo.id
  editingTitle.value = todo.title
  await nextTick()
  document.querySelector<HTMLInputElement>('.edit-input')?.focus()
}

async function saveEditing(todo: Todo) {
  const title = editingTitle.value.trim()
  if (busy.value) return
  if (!title) {
    actionError.value = 'Todo 标题不能为空'
    return
  }
  actionError.value = ''
  busy.value = true
  try {
    await todosStore.renameTodo(todo, title)
    editingId.value = null
  } catch (err) {
    actionError.value = err instanceof ApiError ? err.message : '更新失败'
  } finally {
    busy.value = false
  }
}

async function remove(id: string) {
  if (busy.value) return
  actionError.value = ''
  busy.value = true
  try {
    await todosStore.removeTodo(id)
  } catch (err) {
    actionError.value = err instanceof ApiError ? err.message : '删除失败'
  } finally {
    busy.value = false
  }
}

function logout() {
  auth.logout()
  todosStore.clear()
  router.push('/login')
}
</script>

<template>
  <main class="app-page">
    <header class="topbar">
      <div>
        <p class="eyebrow">TODAY, {{ new Date().toLocaleDateString('zh-CN', { month: 'long', day: 'numeric' }) }}</p>
        <h1>我的 Todo</h1>
      </div>
      <div class="user-area">
        <span>{{ auth.user?.email }}</span>
        <button class="pet-world-button" type="button" :disabled="busy" @click="router.push('/cat-world')">3D 猫咪</button>
        <button class="logout-button" type="button" :disabled="busy" @click="logout">退出</button>
      </div>
    </header>

    <div class="content-grid">
      <section class="todo-shell">
      <form class="add-form" @submit.prevent="addTodo">
        <span class="plus-icon">＋</span>
        <input v-model="newTitle" type="text" maxlength="200" placeholder="今天想完成什么？" aria-label="新 Todo" :disabled="busy" />
        <button class="primary-button compact" type="submit" :disabled="busy || todosStore.loading || !newTitle.trim()">添加</button>
      </form>

      <p v-if="actionError || todosStore.error" class="error-message panel-error" role="alert">
        {{ actionError || todosStore.error }}
      </p>

      <div class="list-toolbar">
        <span class="todo-count">{{ todosStore.remainingCount }} 项待完成</span>
        <div class="filters">
          <button :class="{ selected: filter === 'all' }" type="button" @click="filter = 'all'">全部</button>
          <button :class="{ selected: filter === 'active' }" type="button" @click="filter = 'active'">进行中</button>
          <button :class="{ selected: filter === 'completed' }" type="button" @click="filter = 'completed'">已完成</button>
        </div>
      </div>

      <div v-if="todosStore.loading" class="empty-state">正在加载…</div>
      <div v-else-if="visibleTodos.length === 0" class="empty-state">
        <span class="empty-icon">✦</span>
        <strong>{{ filter === 'all' ? '还没有 Todo' : '这里暂时是空的' }}</strong>
        <span>写下第一件要完成的事吧。</span>
      </div>
      <ul v-else class="todo-list">
        <li v-for="todo in visibleTodos" :key="todo.id" class="todo-item" :class="{ done: todo.completed }">
          <button class="check-button" type="button" :disabled="busy" :aria-label="todo.completed ? '标记为未完成' : '标记为已完成'" :aria-pressed="todo.completed" @click="toggle(todo)">
            <span v-if="todo.completed">✓</span>
          </button>
          <form v-if="editingId === todo.id" class="edit-form" @submit.prevent="saveEditing(todo)">
            <input v-model="editingTitle" class="edit-input" aria-label="编辑 Todo 标题" maxlength="200" :disabled="busy" @keydown.esc.prevent="editingId = null" />
            <button class="icon-button" type="submit" :disabled="busy">保存</button>
            <button class="icon-button" type="button" :disabled="busy" @click="editingId = null">取消</button>
          </form>
          <button v-else class="todo-title" type="button" :disabled="busy" @dblclick="startEditing(todo)">{{ todo.title }}</button>
          <div v-if="editingId !== todo.id" class="todo-actions">
            <button class="icon-button" type="button" :disabled="busy" aria-label="编辑" @click="startEditing(todo)">✎</button>
            <button class="icon-button danger" type="button" :disabled="busy" aria-label="删除" @click="remove(todo.id)">×</button>
          </div>
        </li>
      </ul>
      </section>
      <CatPet />
    </div>
    <p class="hint">双击 Todo 可快速编辑 · 点击小麦可以和它打个招呼</p>
  </main>
</template>
