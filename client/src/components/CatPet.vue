<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'

type PetMode = 'idle' | 'stretch' | 'play' | 'happy'

const mode = ref<PetMode>('idle')
const petCount = ref(0)
const message = ref('异瞳布偶小麦陪你完成今天的任务。')
const touchVisible = ref(false)
const touchX = ref(110)
const touchY = ref(105)
const touchKey = ref(0)
let modeTimer: number | undefined
let touchTimer: number | undefined

const petLabel = computed(() => {
  if (mode.value === 'stretch') return '小麦正在伸懒腰'
  if (mode.value === 'play') return '小麦正在玩球'
  return '摸摸异瞳布偶猫小麦'
})

function runAction(nextMode: PetMode) {
  if (modeTimer) window.clearTimeout(modeTimer)
  mode.value = nextMode

  if (nextMode === 'stretch') {
    message.value = '伸个懒腰，再开始今天的任务。'
    modeTimer = window.setTimeout(resetMood, 3200)
    return
  }

  if (nextMode === 'play') {
    message.value = '球球，快到这边来！'
    modeTimer = window.setTimeout(resetMood, 4200)
    return
  }

  petCount.value += 1
  message.value = petCount.value % 3 === 0 ? '喵！蓝眼睛和金眼睛都在发光。' : '呼噜呼噜～再摸一下嘛！'
  modeTimer = window.setTimeout(resetMood, 1800)
}

function resetMood() {
  mode.value = 'idle'
  message.value = '异瞳布偶小麦陪你完成今天的任务。'
}

function petCat(event: MouseEvent) {
  const scene = event.currentTarget as HTMLElement
  const bounds = scene.getBoundingClientRect()
  touchX.value = Math.max(26, Math.min(bounds.width - 26, event.clientX - bounds.left))
  touchY.value = Math.max(26, Math.min(bounds.height - 26, event.clientY - bounds.top))
  touchKey.value += 1
  touchVisible.value = false
  if (touchTimer) window.clearTimeout(touchTimer)
  window.requestAnimationFrame(() => {
    touchVisible.value = true
  })
  touchTimer = window.setTimeout(() => {
    touchVisible.value = false
  }, 900)
  runAction('happy')
}

onBeforeUnmount(() => {
  if (modeTimer) window.clearTimeout(modeTimer)
  if (touchTimer) window.clearTimeout(touchTimer)
})
</script>

<template>
  <aside class="pet-card ragdoll-card" :class="`is-${mode}`">
    <div class="pet-card-topline">
      <span class="pet-status-dot" aria-hidden="true"></span>
      <span>{{ mode === 'play' ? '玩耍中' : mode === 'stretch' ? '伸懒腰中' : '陪伴中' }}</span>
    </div>

    <button class="pet-scene ragdoll-scene" type="button" :aria-label="petLabel" @click="petCat">
      <span class="pet-spark pet-spark-one" aria-hidden="true">✦</span>
      <span class="pet-spark pet-spark-two" aria-hidden="true">·</span>
      <span class="pet-floor" aria-hidden="true"></span>
      <span class="pet-ball" aria-hidden="true"><i></i></span>
      <span class="pet-actor ragdoll-actor" aria-hidden="true">
        <span class="pet-tail ragdoll-tail"></span>
        <span class="pet-body ragdoll-body"><i class="pet-belly"></i><i class="ragdoll-chest"></i></span>
        <span class="pet-head ragdoll-head">
          <i class="pet-ear pet-ear-left"></i>
          <i class="pet-ear pet-ear-right"></i>
          <i class="ragdoll-mask"></i>
          <i class="pet-eye pet-eye-left"></i>
          <i class="pet-eye pet-eye-right"></i>
          <i class="pet-muzzle"></i>
          <i class="pet-nose"></i>
          <i class="pet-mouth"></i>
          <i class="pet-whisker pet-whisker-left"></i>
          <i class="pet-whisker pet-whisker-right"></i>
        </span>
        <span class="pet-leg pet-leg-back ragdoll-leg"></span>
        <span class="pet-leg pet-leg-front ragdoll-leg"></span>
        <span class="pet-collar"></span>
        <span class="pet-bell">✦</span>
      </span>
      <span
        v-if="touchVisible"
        :key="touchKey"
        class="pet-touch-effect"
        :style="{ left: `${touchX}px`, top: `${touchY}px` }"
        aria-hidden="true"
      >
        <i class="touch-ring"></i>
        <i class="touch-heart touch-heart-one">♥</i>
        <i class="touch-heart touch-heart-two">♥</i>
        <span>摸摸～</span>
      </span>
    </button>

    <div class="pet-copy">
      <strong>小麦 · 异瞳布偶</strong>
      <span>{{ message }}</span>
    </div>
    <div class="pet-actions">
      <button class="pet-action" :class="{ selected: mode === 'stretch' }" type="button" @click="runAction('stretch')">伸懒腰</button>
      <button class="pet-action" :class="{ selected: mode === 'play' }" type="button" @click="runAction('play')">玩球</button>
    </div>
  </aside>
</template>
