export interface User {
  id: string
  email: string
}

export interface Todo {
  id: string
  title: string
  completed: boolean
  dueAt: string | null
  createdAt: string
  updatedAt: string
}

export interface AuthResponse {
  token: string
  user: User
}
