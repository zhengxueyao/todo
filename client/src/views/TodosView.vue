<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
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
const newDueAt = ref('')
const editingId = ref<string | null>(null)
const editingTitle = ref('')
const editingDueAt = ref('')
const filter = ref<'all' | 'active' | 'completed' | 'overdue'>('all')
const searchQuery = ref('')
const sortBy = ref<'newest' | 'oldest' | 'dueSoon' | 'dueLate'>('newest')
const actionError = ref('')
const busy = ref(false)
const nowTick = ref(Date.now())
let clockTimer: number | undefined
const reminderTimers = new Map<string, number>()
const remindedTodoIds = new Set<string>()

const createdAtFormatter = new Intl.DateTimeFormat('zh-CN', {
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

function formatCreatedAt(createdAt: string) {
  const date = new Date(createdAt)
  return Number.isNaN(date.getTime()) ? '时间未知' : createdAtFormatter.format(date)
}

function formatDueAt(dueAt: string | null) {
  if (!dueAt) return ''
  const date = new Date(dueAt)
  return Number.isNaN(date.getTime()) ? '截止时间无效' : createdAtFormatter.format(date)
}

function toApiDateTime(value: string) {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

function toDateTimeLocal(value: string | null) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const pad = (part: number) => String(part).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function isOverdue(todo: Todo) {
  return !todo.completed && Boolean(todo.dueAt) && new Date(todo.dueAt as string).getTime() < nowTick.value
}

const totalCount = computed(() => todosStore.todos.length)
const completedCount = computed(() => todosStore.todos.filter((todo) => todo.completed).length)
const overdueCount = computed(() => todosStore.todos.filter(isOverdue).length)
const progressPercent = computed(() => totalCount.value === 0 ? 0 : Math.round((completedCount.value / totalCount.value) * 100))
const progressStyle = computed(() => ({ background: `conic-gradient(#3f8f77 ${progressPercent.value}%, #eaf4f0 0)` }))

const visibleTodos = computed(() => {
  const query = searchQuery.value.trim().toLocaleLowerCase()
  const filtered = todosStore.todos.filter((todo) => {
    const matchesSearch = !query || todo.title.toLocaleLowerCase().includes(query)
    const matchesFilter = filter.value === 'all'
      || (filter.value === 'active' && !todo.completed)
      || (filter.value === 'completed' && todo.completed)
      || (filter.value === 'overdue' && isOverdue(todo))
    return matchesSearch && matchesFilter
  })

  return [...filtered].sort((left, right) => {
    if (sortBy.value === 'oldest') return left.createdAt.localeCompare(right.createdAt)
    if (sortBy.value === 'dueSoon' || sortBy.value === 'dueLate') {
      if (left.dueAt && !right.dueAt) return -1
      if (!left.dueAt && right.dueAt) return 1
      const leftTime = left.dueAt ? new Date(left.dueAt).getTime() : 0
      const rightTime = right.dueAt ? new Date(right.dueAt).getTime() : 0
      return sortBy.value === 'dueSoon' ? leftTime - rightTime : rightTime - leftTime
    }
    return right.createdAt.localeCompare(left.createdAt)
  })
})

const emptyStateTitle = computed(() => {
  if (searchQuery.value.trim()) return '没有找到匹配的任务'
  if (filter.value === 'overdue') return '暂时没有逾期任务'
  return filter.value === 'all' ? '还没有 Todo' : '这里暂时是空的'
})

function clearReminderTimers() {
  reminderTimers.forEach((timer) => window.clearTimeout(timer))
  reminderTimers.clear()
}

function scheduleReminders() {
  clearReminderTimers()
  const maxTimerDelay = 2_147_000_000
  for (const todo of todosStore.todos) {
    if (todo.completed || !todo.dueAt || remindedTodoIds.has(todo.id)) continue
    const dueTime = new Date(todo.dueAt).getTime()
    const delay = dueTime - Date.now()
    if (!Number.isFinite(delay) || delay <= 0) continue
    const timer = window.setTimeout(() => {
      if (dueTime > Date.now()) {
        scheduleReminders()
        return
      }
      remindedTodoIds.add(todo.id)
      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification('Todo 截止提醒', { body: `「${todo.title}」已到截止时间。` })
      }
      nowTick.value = Date.now()
    }, Math.min(delay, maxTimerDelay))
    reminderTimers.set(todo.id, timer)
  }
}

async function requestReminderPermission() {
  if (!('Notification' in window) || Notification.permission !== 'default') return
  await Notification.requestPermission()
}

async function addTodo() {
  const title = newTitle.value.trim()
  if (!title || busy.value) return
  actionError.value = ''
  busy.value = true
  try {
    const dueAt = toApiDateTime(newDueAt.value)
    if (newDueAt.value && !dueAt) {
      actionError.value = '截止时间格式无效'
      return
    }
    await todosStore.addTodo(title, dueAt)
    if (dueAt) await requestReminderPermission()
    newTitle.value = ''
    newDueAt.value = ''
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
  editingDueAt.value = toDateTimeLocal(todo.dueAt)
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
    const dueAt = toApiDateTime(editingDueAt.value)
    if (editingDueAt.value && !dueAt) {
      actionError.value = '截止时间格式无效'
      return
    }
    await todosStore.renameTodo(todo, title, dueAt)
    if (dueAt) await requestReminderPermission()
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

onMounted(() => {
  clockTimer = window.setInterval(() => {
    nowTick.value = Date.now()
  }, 30_000)
  todosStore.loadTodos()
})

watch(
  () => todosStore.todos.map((todo) => `${todo.id}:${todo.dueAt}:${todo.completed}`).join('|'),
  scheduleReminders,
  { immediate: true },
)

onBeforeUnmount(() => {
  if (clockTimer) window.clearInterval(clockTimer)
  clearReminderTimers()
})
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
        <label class="add-due-field">
          <span>截止</span>
          <input v-model="newDueAt" type="datetime-local" aria-label="截止时间" :disabled="busy" />
        </label>
        <button class="primary-button compact" type="submit" :disabled="busy || todosStore.loading || !newTitle.trim()">添加</button>
      </form>

      <section class="todo-summary" aria-label="任务统计">
        <div class="progress-ring" :style="progressStyle">
          <div class="progress-ring-inner">
            <strong>{{ progressPercent }}%</strong>
            <span>已完成</span>
          </div>
        </div>
        <div class="summary-copy">
          <span class="summary-label">任务进度</span>
          <strong>{{ completedCount }} / {{ totalCount }} 项</strong>
          <span>{{ overdueCount ? `${overdueCount} 项已逾期` : '当前没有逾期任务' }}</span>
        </div>
        <div class="summary-metrics">
          <div><strong>{{ todosStore.remainingCount }}</strong><span>待完成</span></div>
          <div><strong>{{ completedCount }}</strong><span>已完成</span></div>
          <div><strong>{{ overdueCount }}</strong><span>已逾期</span></div>
        </div>
      </section>

      <p v-if="actionError || todosStore.error" class="error-message panel-error" role="alert">
        {{ actionError || todosStore.error }}
      </p>

      <div class="todo-tools">
        <label class="todo-search">
          <span aria-hidden="true">⌕</span>
          <input v-model="searchQuery" type="search" placeholder="搜索任务" aria-label="搜索任务" />
        </label>
        <label class="todo-sort">
          <span>排序</span>
          <select v-model="sortBy" aria-label="任务排序方式">
            <option value="newest">最新创建</option>
            <option value="oldest">最早创建</option>
            <option value="dueSoon">截止时间最近</option>
            <option value="dueLate">截止时间最晚</option>
          </select>
        </label>
      </div>

      <div class="list-toolbar">
        <span class="todo-count">显示 {{ visibleTodos.length }} / {{ totalCount }} 项任务</span>
        <div class="filters">
          <button :class="{ selected: filter === 'all' }" type="button" @click="filter = 'all'">全部</button>
          <button :class="{ selected: filter === 'active' }" type="button" @click="filter = 'active'">进行中</button>
          <button :class="{ selected: filter === 'completed' }" type="button" @click="filter = 'completed'">已完成</button>
          <button :class="{ selected: filter === 'overdue' }" type="button" @click="filter = 'overdue'">逾期</button>
        </div>
      </div>

      <div v-if="todosStore.loading" class="empty-state">正在加载…</div>
      <div v-else-if="visibleTodos.length === 0" class="empty-state">
        <span class="empty-icon">✦</span>
        <strong>{{ emptyStateTitle }}</strong>
        <span>{{ searchQuery ? '换个关键词试试。' : '写下第一件要完成的事吧。' }}</span>
      </div>
      <ul v-else class="todo-list">
        <li v-for="todo in visibleTodos" :key="todo.id" class="todo-item" :class="{ done: todo.completed, overdue: isOverdue(todo) }">
          <button class="check-button" type="button" :disabled="busy" :aria-label="todo.completed ? '标记为未完成' : '标记为已完成'" :aria-pressed="todo.completed" @click="toggle(todo)">
            <span v-if="todo.completed">✓</span>
          </button>
          <form v-if="editingId === todo.id" class="edit-form" @submit.prevent="saveEditing(todo)">
            <input v-model="editingTitle" class="edit-input" aria-label="编辑 Todo 标题" maxlength="200" :disabled="busy" @keydown.esc.prevent="editingId = null" />
            <input v-model="editingDueAt" class="edit-due-input" type="datetime-local" aria-label="编辑截止时间" :disabled="busy" />
            <button class="icon-button" type="submit" :disabled="busy">保存</button>
            <button class="icon-button" type="button" :disabled="busy" @click="editingId = null">取消</button>
          </form>
          <div v-else class="todo-content">
            <button class="todo-title" type="button" :disabled="busy" @dblclick="startEditing(todo)">{{ todo.title }}</button>
            <span v-if="todo.dueAt" class="todo-due" :class="{ overdue: isOverdue(todo) }">
              {{ isOverdue(todo) ? '已逾期 · ' : '截止 · ' }}{{ formatDueAt(todo.dueAt) }}
            </span>
          </div>
          <div v-if="editingId !== todo.id" class="todo-actions">
            <button class="icon-button" type="button" :disabled="busy" aria-label="编辑" @click="startEditing(todo)">✎</button>
            <button class="icon-button danger" type="button" :disabled="busy" aria-label="删除" @click="remove(todo.id)">×</button>
          </div>
          <time class="todo-created-at" :datetime="todo.createdAt" :title="`发布时间：${new Date(todo.createdAt).toLocaleString('zh-CN')}`">
            {{ formatCreatedAt(todo.createdAt) }}
          </time>
        </li>
      </ul>
      </section>
      <CatPet />
    </div>
    <p class="hint">双击 Todo 可快速编辑 · 点击小麦机器人可以和它打个招呼</p>
  </main>
</template>
