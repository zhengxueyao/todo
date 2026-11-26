import type { AuthResponse, Todo } from './types'

interface ApiErrorBody {
  error?: string
}

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message)
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
  })

  if (!response.ok) {
    if (response.status === 401 && path.startsWith('/api/todos')) {
      localStorage.removeItem('todo_token')
      localStorage.removeItem('todo_user')
      window.location.replace('/login')
    }
    const body = (await response.json().catch(() => ({}))) as ApiErrorBody
    throw new ApiError(body.error ?? '请求失败，请稍后重试', response.status)
  }

  return response.json() as Promise<T>
}

export function login(email: string, password: string) {
  return request<AuthResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  })
}

export function register(email: string, password: string) {
  return request<AuthResponse>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  })
}

function authHeaders(token: string) {
  return { Authorization: `Bearer ${token}` }
}

export async function getTodos(token: string) {
  const response = await request<{ todos: Todo[] }>('/api/todos', {
    headers: authHeaders(token),
  })
  return response.todos
}

export async function createTodo(token: string, title: string, dueAt: string | null = null) {
  const response = await request<{ todo: Todo }>('/api/todos', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ title, dueAt }),
  })
  return response.todo
}

export async function updateTodo(
  token: string,
  id: string,
  changes: Partial<Pick<Todo, 'title' | 'completed' | 'dueAt'>>,
) {
  const response = await request<{ todo: Todo }>(`/api/todos/${id}`, {
    method: 'PATCH',
    headers: authHeaders(token),
    body: JSON.stringify(changes),
  })
  return response.todo
}

export function deleteTodo(token: string, id: string) {
  return request<{ success: true }>(`/api/todos/${id}`, {
    method: 'DELETE',
    headers: authHeaders(token),
  })
}
