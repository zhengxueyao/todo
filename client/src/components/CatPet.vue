<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'

type PetMode = 'idle' | 'stretch' | 'play' | 'happy'
type RobotExpression = 'happy' | 'focus' | 'surprise' | 'oops'

const mode = ref<PetMode>('idle')
const expression = ref<RobotExpression>('happy')
const petCount = ref(0)
const message = ref('小机器人陪你完成今天的任务。')
const touchVisible = ref(false)
const touchX = ref(110)
const touchY = ref(105)
const touchKey = ref(0)
let modeTimer: number | undefined
let touchTimer: number | undefined

const expressionOptions = [
  { id: 'happy', label: '开心', symbol: '^_^', description: '电量满格，今天也要元气满满。' },
  { id: 'focus', label: '专注', symbol: '-_-', description: '进入专注模式，任务交给我。' },
  { id: 'surprise', label: '惊讶', symbol: 'O_O', description: '检测到新任务，马上处理！' },
  { id: 'oops', label: '卖萌', symbol: '>_<', description: '系统提示：需要一个小小的鼓励。' },
] as const

const currentExpression = computed(() => expressionOptions.find((item) => item.id === expression.value) ?? expressionOptions[0])

const petLabel = computed(() => {
  if (mode.value === 'stretch') return '小机器人正在伸展机械臂'
  if (mode.value === 'play') return '小机器人正在追逐能量球'
  return `小机器人当前表情是${currentExpression.value.label}，点击和它打招呼`
})

function runAction(nextMode: PetMode) {
  if (modeTimer) window.clearTimeout(modeTimer)
  mode.value = nextMode

  if (nextMode === 'stretch') {
    message.value = '机械臂伸展完成，继续出发吧。'
    modeTimer = window.setTimeout(resetMood, 3200)
    return
  }

  if (nextMode === 'play') {
    message.value = '能量球已启动，准备接收！'
    modeTimer = window.setTimeout(resetMood, 4200)
    return
  }

  petCount.value += 1
  message.value = petCount.value % 3 === 0 ? '收到鼓励，系统运行效率提升！' : '滴！机器人已经注意到你啦。'
  modeTimer = window.setTimeout(resetMood, 1800)
}

function selectExpression(nextExpression: RobotExpression) {
  expression.value = nextExpression
  message.value = currentExpression.value.description
}

function resetMood() {
  mode.value = 'idle'
  message.value = '小机器人陪你完成今天的任务。'
}

function petRobot(event: MouseEvent) {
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
  <aside class="pet-card robot-card" :class="[`is-${mode}`, `expression-${expression}`]">
    <div class="pet-card-topline">
      <span class="pet-status-dot" aria-hidden="true"></span>
      <span>{{ mode === 'play' ? '玩耍中' : mode === 'stretch' ? '伸展中' : `${currentExpression.label}陪伴中` }}</span>
    </div>

    <button class="pet-scene robot-scene" type="button" :aria-label="petLabel" @click="petRobot">
      <span class="pet-spark pet-spark-one" aria-hidden="true">✦</span>
      <span class="pet-spark pet-spark-two" aria-hidden="true">·</span>
      <span class="pet-floor" aria-hidden="true"></span>
      <span class="robot-energy" aria-hidden="true"><i></i></span>
      <span class="pet-actor robot-actor" aria-hidden="true">
        <span class="robot-antenna"><i></i></span>
        <span class="robot-head">
          <i class="robot-ear robot-ear-left"></i>
          <i class="robot-ear robot-ear-right"></i>
          <span class="robot-screen"><strong>{{ currentExpression.symbol }}</strong></span>
        </span>
        <span class="robot-neck"></span>
        <span class="robot-body">
          <i class="robot-chest"><b></b></i>
          <i class="robot-light robot-light-one"></i>
          <i class="robot-light robot-light-two"></i>
        </span>
        <span class="robot-arm robot-arm-left"></span>
        <span class="robot-arm robot-arm-right"></span>
        <span class="robot-leg robot-leg-left"></span>
        <span class="robot-leg robot-leg-right"></span>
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
        <span>滴～</span>
      </span>
    </button>

    <div class="pet-copy">
      <strong>小麦 · 任务机器人</strong>
      <span>{{ message }}</span>
    </div>

    <div class="robot-expression-picker" aria-label="切换机器人表情">
      <span class="robot-picker-label">表情</span>
      <button
        v-for="item in expressionOptions"
        :key="item.id"
        class="robot-expression-button"
        :class="{ selected: expression === item.id }"
        type="button"
        :aria-label="`切换为${item.label}表情 ${item.symbol}`"
        :aria-pressed="expression === item.id"
        @click="selectExpression(item.id)"
      >
        {{ item.symbol }}
      </button>
    </div>

    <div class="pet-actions">
      <button class="pet-action" :class="{ selected: mode === 'stretch' }" type="button" @click="runAction('stretch')">伸展机械臂</button>
      <button class="pet-action" :class="{ selected: mode === 'play' }" type="button" @click="runAction('play')">追能量球</button>
    </div>
  </aside>
</template>
