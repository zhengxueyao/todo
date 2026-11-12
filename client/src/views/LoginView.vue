<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { ApiError } from '../api'
import { useAuthStore } from '../stores/auth'

const router = useRouter()
const auth = useAuthStore()
const isRegister = ref(false)
const email = ref('')
const password = ref('')
const loading = ref(false)
const error = ref('')

async function submit() {
  error.value = ''
  loading.value = true

  try {
    if (isRegister.value) {
      await auth.register(email.value, password.value)
    } else {
      await auth.login(email.value, password.value)
    }
    await router.push('/todos')
  } catch (err) {
    error.value = err instanceof ApiError ? err.message : '操作失败，请稍后重试'
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <main class="auth-page">
    <section class="auth-card">
      <div class="brand-mark">✓</div>
      <p class="eyebrow">MY DAILY SPACE</p>
      <h1>{{ isRegister ? '创建你的账号' : '欢迎回来' }}</h1>
      <p class="muted">把今天要做的事，清楚地放在眼前。</p>

      <form class="auth-form" @submit.prevent="submit">
        <label>
          邮箱
          <input v-model.trim="email" type="email" autocomplete="email" placeholder="you@example.com" required />
        </label>
        <label>
          密码
          <input
            v-model="password"
            type="password"
            :autocomplete="isRegister ? 'new-password' : 'current-password'"
            placeholder="至少 6 位字符"
            minlength="6"
            maxlength="72"
            required
          />
        </label>

        <p v-if="error" class="error-message" role="alert">{{ error }}</p>
        <button class="primary-button" type="submit" :disabled="loading">
          {{ loading ? '处理中…' : isRegister ? '注册并开始' : '登录' }}
        </button>
      </form>

      <button class="text-button" type="button" :disabled="loading" @click="isRegister = !isRegister; error = ''">
        {{ isRegister ? '已有账号？返回登录' : '还没有账号？立即注册' }}
      </button>
    </section>
  </main>
</template>
