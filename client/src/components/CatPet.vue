<script setup lang="ts">
import { computed, ref } from 'vue'

const isExcited = ref(false)
const petCount = ref(0)
const message = ref('陪你把今天的小事一件件完成。')

const petLabel = computed(() => (isExcited.value ? '正在开心地蹭你' : '摸摸小猫'))

function petCat() {
  petCount.value += 1
  isExcited.value = true
  message.value = petCount.value % 3 === 0 ? '喵！今天也要保持好心情。' : '呼噜呼噜～继续加油！'
  window.setTimeout(() => {
    isExcited.value = false
    message.value = '陪你把今天的小事一件件完成。'
  }, 1800)
}
</script>

<template>
  <aside class="cat-card" :class="{ excited: isExcited }">
    <div class="cat-card-topline">
      <span class="cat-status-dot" aria-hidden="true"></span>
      <span>陪伴中</span>
    </div>

    <button class="cat-stage" type="button" :aria-label="petLabel" @click="petCat">
      <span class="cat-shadow" aria-hidden="true"></span>
      <span class="cat-tail" aria-hidden="true"></span>
      <span class="cat-body" aria-hidden="true"></span>
      <span class="cat-head" aria-hidden="true">
        <span class="cat-ear cat-ear-left"></span>
        <span class="cat-ear cat-ear-right"></span>
        <span class="cat-face">
          <span class="cat-eye cat-eye-left"><i></i></span>
          <span class="cat-eye cat-eye-right"><i></i></span>
          <span class="cat-nose"></span>
          <span class="cat-mouth"></span>
          <span class="cat-whisker cat-whisker-left"></span>
          <span class="cat-whisker cat-whisker-right"></span>
        </span>
      </span>
      <span class="cat-paw cat-paw-left" aria-hidden="true"></span>
      <span class="cat-paw cat-paw-right" aria-hidden="true"></span>
      <span class="cat-bell" aria-hidden="true">✦</span>
    </button>

    <div class="cat-copy">
      <strong>小麦</strong>
      <span>{{ message }}</span>
    </div>
    <button class="cat-pet-button" type="button" @click="petCat">
      {{ isExcited ? '好开心！' : '摸摸小麦' }}
    </button>
  </aside>
</template>
