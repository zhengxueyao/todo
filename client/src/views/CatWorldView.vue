<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { createSmoothCat, createFurMaps, createFurMaterial, createCatAnimator, disposeCat, type CatParts, type CatState } from '../three/cat'

// 所有可调参数集中在这里，便于调整体验和性能。
const CONFIG = {
  // CC0 high-detail cat. Its host currently omits CORS; the rigged CDN below
  // is the explicit fallback, keeping animation available without a proxy.
  modelUrl: 'https://grab3d.com/dl/cartoon-cat/cartoon-cat.glb',
  animatedModelUrl: 'https://sceneview.github.io/models/platforms/ToonCat.glb',
  modelLoadTimeoutMs: 8000,
  stateMinMs: 8000,
  stateMaxMs: 15000,
  modelHeight: 2.0,
  maxPixelRatio: 1.75,
  backgroundColor: 0xf6f1ef,
  groundColor: 0xe6ece5,
  heartSpawnInterval: 0.24,
  hoverScale: 1.045,
  hoverDamping: 9,
  poseDamping: 5,
  touchTapMaxDistance: 18,
  camera: { fov: 36, near: 0.1, far: 100, position: [2.6, 1.9, 4.6] as const },
  orbit: { minDistance: 2.4, maxDistance: 6.5, minPolarAngle: 0.35, maxPolarAngle: 1.45 },
  colors: { heart: [0xf28ca0, 0xffbd87, 0x83bea5] },
} as const

type HeartParticle = {
  sprite: THREE.Sprite
  age: number
  lifetime: number
  velocity: THREE.Vector3
}

const router = useRouter()
const canvasHost = ref<HTMLDivElement | null>(null)
const currentState = ref<CatState>('STAND_IDLE')
const modelStatus = ref('奶油布偶 · 等待云端小猫')
const modelAttribution = ref<{ name: string; author: string; url: string; license: string } | null>(null)
const modelLoading = ref(true)
const sceneError = ref('')
const appearance = ref<'cloud' | 'plush'>('cloud')
const interactionHint = ref('移动鼠标到猫咪身上，或者触摸猫咪')
const isHovering = ref(false)
const touchEffectVisible = ref(false)
const touchEffectX = ref(0)
const touchEffectY = ref(0)
const touchEffectKey = ref(0)

const stateLabels: Record<CatState, string> = {
  STAND_IDLE: '站立发呆',
  WALK: '慢慢踱步',
  SLEEP_CURLED: '蜷着睡觉',
}
const states: CatState[] = ['STAND_IDLE', 'WALK', 'SLEEP_CURLED']

let scene: THREE.Scene
let camera: THREE.PerspectiveCamera
let renderer: THREE.WebGLRenderer
let controls: OrbitControls
let catRoot: THREE.Object3D | null = null
let catAnimator: ReturnType<typeof createCatAnimator> | null = null
let cloudCat: { model: THREE.Object3D; clips: THREE.AnimationClip[]; highDetail: boolean } | null = null
let plushCat: ReturnType<typeof createSmoothCat> | null = null
let furMaps: ReturnType<typeof createFurMaps>
let isDisposed = false
let modelAbortController: AbortController | null = null
let effectTimer: number | undefined
let effectFrame = 0
let catBaseScale = new THREE.Vector3(1, 1, 1)
let catBasePosition = new THREE.Vector3()
let animationFrame = 0
let nextStateAt = 0
let lastFrameAt = 0
let walkBlend = 0
let sleepBlend = 0
let hoverBlend = 0
let heartSpawnTimer = 0
let heartTexture: THREE.Texture | null = null
let heartGeometry: THREE.BufferGeometry | null = null
let resizeObserver: ResizeObserver | null = null
let touchTimer: number | undefined
let pointerDown = { x: 0, y: 0 }
const pointer = new THREE.Vector2()
const raycaster = new THREE.Raycaster()
const heartParticles: HeartParticle[] = []

function randomBetween(min: number, max: number) {
  return min + Math.random() * (max - min)
}

function scheduleNextState(now = performance.now()) {
  nextStateAt = now + randomBetween(CONFIG.stateMinMs, CONFIG.stateMaxMs)
}

function chooseNextState(): CatState {
  const candidates = states.filter((state) => state !== currentState.value)
  return candidates[Math.floor(Math.random() * candidates.length)] ?? 'STAND_IDLE'
}

function changePose(nextState = chooseNextState()) {
  currentState.value = nextState
  scheduleNextState()
  interactionHint.value = `${stateLabels[nextState]}，可以拖动查看猫咪的立体姿态`
}

function addLights() {
  scene.add(new THREE.HemisphereLight(0xfff5eb, 0xa0b4aa, 2.0))
  const keyLight = new THREE.DirectionalLight(0xffe9dc, 2.6)
  keyLight.position.set(-3, 5, 4)
  keyLight.castShadow = true
  keyLight.shadow.mapSize.set(1024, 1024)
  keyLight.shadow.camera.left = keyLight.shadow.camera.bottom = -3
  keyLight.shadow.camera.right = keyLight.shadow.camera.top = 3
  keyLight.shadow.camera.near = 0.1
  keyLight.shadow.camera.far = 12
  keyLight.shadow.normalBias = 0.035
  keyLight.shadow.bias = -0.0001
  keyLight.shadow.radius = 6
  scene.add(keyLight)
  const fillLight = new THREE.DirectionalLight(0xe3edff, 0.85)
  fillLight.position.set(3, 2, 2)
  scene.add(fillLight)
  const rimLight = new THREE.DirectionalLight(0xffe8ef, 2.0)
  rimLight.position.set(-2, 3, -3)
  scene.add(rimLight)
}

function addGround() {
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(3.8, 64),
    new THREE.MeshStandardMaterial({ color: CONFIG.groundColor, roughness: 1 }),
  )
  ground.rotation.x = -Math.PI / 2
  ground.position.y = -0.03
  ground.receiveShadow = true
  scene.add(ground)

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(2.15, 2.2, 64),
    new THREE.MeshBasicMaterial({ color: 0xb8d6c8, transparent: true, opacity: 0.55, side: THREE.DoubleSide }),
  )
  ring.rotation.x = -Math.PI / 2
  ring.position.y = -0.01
  scene.add(ring)
}

function setShadows(object: THREE.Object3D) {
  object.traverse((child) => {
    if (child instanceof THREE.Mesh && child.name !== 'fur-shells') {
      child.castShadow = true
      child.receiveShadow = true
    }
  })
}

function normalizeModel(model: THREE.Object3D) {
  model.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(model)
  if (box.isEmpty()) throw new Error('猫咪模型没有可见网格')
  const size = box.getSize(new THREE.Vector3())
  const center = box.getCenter(new THREE.Vector3())
  const scale = CONFIG.modelHeight / Math.max(size.x, size.y, size.z)
  const pivot = new THREE.Group()
  model.position.sub(new THREE.Vector3(center.x, box.min.y, center.z))
  pivot.add(model)
  pivot.scale.setScalar(scale)
  setShadows(model)
  return pivot
}

function useCat(model: THREE.Object3D, status: string, parts: CatParts | null = null, clips: THREE.AnimationClip[] = []) {
  catAnimator?.dispose()
  if (catRoot) scene.remove(catRoot)
  catRoot = model
  catBaseScale.copy(model.scale)
  catBasePosition.copy(model.position)
  catAnimator = createCatAnimator(model, parts, clips)
  scene.add(model)
  modelStatus.value = status
}

function selectAppearance(next: 'cloud' | 'plush') {
  appearance.value = next
  setHoverState(false)
  if (next === 'cloud' && cloudCat) {
    useCat(cloudCat.model, cloudCat.highDetail ? '云端猫咪 · 精细毛绒' : '云端猫咪 · 柔软短绒', null, cloudCat.clips)
  } else if (plushCat) {
    useCat(plushCat.root, next === 'plush' ? '奶油布偶 · 软软毛绒' : modelLoading.value ? '奶油布偶 · 等待云端小猫' : '奶油布偶 · 云端暂不可用', plushCat.parts)
  }
}

async function loadCatModel() {
  const loader = new GLTFLoader()
  const sources = [
    { url: CONFIG.modelUrl, highDetail: true },
    { url: CONFIG.animatedModelUrl, highDetail: false },
  ]
  for (const source of sources) {
    if (isDisposed) return
    const controller = new AbortController()
    modelAbortController = controller
    const timeout = window.setTimeout(() => controller.abort(), CONFIG.modelLoadTimeoutMs)
    try {
      const response = await fetch(source.url, { signal: controller.signal })
      if (!response.ok) throw new Error('猫咪模型请求失败：' + response.status)
      const data = await response.arrayBuffer()
      window.clearTimeout(timeout)
      const gltf = await loader.parseAsync(data, new URL('.', source.url).href)
      if (isDisposed) {
        disposeCat(gltf.scene)
        return
      }
      const oldMaterials = new Set<THREE.Material>()
      gltf.scene.traverse((child) => {
        if (!(child instanceof THREE.Mesh)) return
        const original = Array.isArray(child.material) ? child.material : [child.material]
        const materials = original.map((material) => {
          if (!(material instanceof THREE.MeshStandardMaterial)) return material
          oldMaterials.add(material)
          const fur = createFurMaterial(material.color, furMaps, material)
          fur.side = material.side
          fur.opacity = material.opacity
          fur.transparent = material.transparent
          fur.alphaTest = material.alphaTest
          return fur
        })
        child.material = Array.isArray(child.material) ? materials : materials[0]
      })
      oldMaterials.forEach((material) => material.dispose())
      cloudCat = { model: normalizeModel(gltf.scene), clips: gltf.animations, highDetail: source.highDetail }
      modelLoading.value = false
      modelAttribution.value = source.highDetail
        ? { name: 'Cartoon Cat', author: 'Grab3D', url: 'https://grab3d.com/models/animals/cartoon-cat/', license: 'CC0' }
        : { name: 'Toon Cat', author: 'Omabuarts Studio', url: 'https://sketchfab.com/3d-models/toon-cat-free-b2bd1ee7858444bda366110a2d960386', license: 'CC BY 4.0' }
      if (appearance.value === 'cloud') selectAppearance('cloud')
      return
    } catch (error) {
      if (isDisposed) return
      console.warn('公开猫咪模型加载失败，将使用下一种猫咪外观。', source.url, error)
    } finally {
      window.clearTimeout(timeout)
      if (modelAbortController === controller) modelAbortController = null
    }
  }
  modelLoading.value = false
  if (appearance.value === 'cloud') modelStatus.value = '奶油布偶 · 云端暂不可用'
}

function createHeartTexture() {
  if (heartTexture) return heartTexture
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 64
  const context = canvas.getContext('2d')
  if (!context) return null
  context.fillStyle = '#f28ca0'
  context.beginPath()
  context.moveTo(32, 54)
  context.bezierCurveTo(6, 37, 7, 15, 20, 11)
  context.bezierCurveTo(27, 9, 31, 14, 32, 19)
  context.bezierCurveTo(34, 14, 38, 9, 45, 11)
  context.bezierCurveTo(58, 15, 58, 37, 32, 54)
  context.fill()
  heartTexture = new THREE.CanvasTexture(canvas)
  heartTexture.colorSpace = THREE.SRGBColorSpace
  return heartTexture
}

function spawnHeartParticles(count = 1) {
  const texture = createHeartTexture()
  if (!texture || !catRoot) return
  for (let index = 0; index < count; index += 1) {
    const material = new THREE.SpriteMaterial({
      map: texture,
      color: CONFIG.colors.heart[Math.floor(Math.random() * CONFIG.colors.heart.length)],
      transparent: true,
      depthWrite: false,
      opacity: 0.95,
    })
    const sprite = new THREE.Sprite(material)
    heartGeometry = sprite.geometry
    sprite.position.copy(catRoot.getWorldPosition(new THREE.Vector3())).add(new THREE.Vector3(randomBetween(-0.55, 0.55), randomBetween(0.9, 1.65), randomBetween(0.25, 0.8)))
    const size = randomBetween(0.12, 0.23)
    sprite.scale.set(size, size, size)
    scene.add(sprite)
    heartParticles.push({
      sprite,
      age: 0,
      lifetime: randomBetween(0.9, 1.5),
      velocity: new THREE.Vector3(randomBetween(-0.1, 0.1), randomBetween(0.4, 0.75), randomBetween(-0.05, 0.08)),
    })
  }
}

function updateHeartParticles(delta: number) {
  for (let index = heartParticles.length - 1; index >= 0; index -= 1) {
    const particle = heartParticles[index]
    particle.age += delta
    particle.sprite.position.addScaledVector(particle.velocity, delta)
    particle.sprite.material.opacity = Math.max(0, 1 - particle.age / particle.lifetime)
    particle.sprite.scale.multiplyScalar(1 + delta * 0.2)
    if (particle.age >= particle.lifetime) {
      scene.remove(particle.sprite)
      particle.sprite.material.dispose()
      heartParticles.splice(index, 1)
    }
  }
}

function updatePointer(event: PointerEvent) {
  const bounds = renderer.domElement.getBoundingClientRect()
  pointer.x = ((event.clientX - bounds.left) / bounds.width) * 2 - 1
  pointer.y = -((event.clientY - bounds.top) / bounds.height) * 2 + 1
}

function isPointerOnCat(event: PointerEvent) {
  if (!catRoot) return false
  updatePointer(event)
  raycaster.setFromCamera(pointer, camera)
  return raycaster.intersectObject(catRoot, true).length > 0
}

function setHoverState(nextValue: boolean) {
  if (isHovering.value === nextValue) return
  isHovering.value = nextValue
  renderer.domElement.style.cursor = nextValue ? 'pointer' : 'default'
  if (nextValue) {
    interactionHint.value = '摸摸小猫会冒出爱心，拖动空白处可以旋转场景'
    spawnHeartParticles(3)
  } else {
    interactionHint.value = '移动鼠标到猫咪身上，或者触摸猫咪'
  }
}

function onPointerMove(event: PointerEvent) {
  if (event.pointerType !== 'touch') setHoverState(isPointerOnCat(event))
}

function onPointerDown(event: PointerEvent) {
  pointerDown = { x: event.clientX, y: event.clientY }
}

function onPointerLeave() { setHoverState(false) }

function onPointerUp(event: PointerEvent) {
  const distance = Math.hypot(event.clientX - pointerDown.x, event.clientY - pointerDown.y)
  if (distance <= CONFIG.touchTapMaxDistance && isPointerOnCat(event)) {
    showTouchEffect(event)
    setHoverState(true)
    if (event.pointerType === 'touch') {
      if (touchTimer) window.clearTimeout(touchTimer)
      touchTimer = window.setTimeout(() => setHoverState(false), 1000)
    }
  }
}

function showTouchEffect(event: PointerEvent) {
  const bounds = renderer.domElement.getBoundingClientRect()
  touchEffectX.value = event.clientX - bounds.left
  touchEffectY.value = event.clientY - bounds.top
  touchEffectKey.value += 1
  touchEffectVisible.value = false
  window.cancelAnimationFrame(effectFrame)
  if (effectTimer) window.clearTimeout(effectTimer)
  effectFrame = window.requestAnimationFrame(() => { touchEffectVisible.value = true })
  effectTimer = window.setTimeout(() => { touchEffectVisible.value = false }, 850)
  spawnHeartParticles(6)
}

function updatePose(elapsed: number, delta: number) {
  if (!catRoot) return
  if (performance.now() >= nextStateAt) changePose()

  const targetWalk = currentState.value === 'WALK' ? 1 : 0
  const targetSleep = currentState.value === 'SLEEP_CURLED' ? 1 : 0
  walkBlend = THREE.MathUtils.damp(walkBlend, targetWalk, CONFIG.poseDamping, delta)
  sleepBlend = THREE.MathUtils.damp(sleepBlend, targetSleep, CONFIG.poseDamping, delta)
  hoverBlend = THREE.MathUtils.damp(hoverBlend, isHovering.value ? 1 : 0, CONFIG.hoverDamping, delta)

  const breath = Math.sin(elapsed * (2.2 - sleepBlend * 0.5)) * 0.012
  const bob = Math.abs(Math.sin(elapsed * 6)) * 0.025 * walkBlend
  catRoot.position.y = catBasePosition.y + bob
  catRoot.position.x = catBasePosition.x + Math.sin(elapsed * 0.9) * walkBlend * 0.23
  catRoot.rotation.y = Math.cos(elapsed * 0.9) * walkBlend * 0.16
  catRoot.rotation.z = -sleepBlend * 0.06 + Math.sin(elapsed * 6) * walkBlend * 0.015
  const hoverScale = 1 + (CONFIG.hoverScale - 1) * hoverBlend
  catRoot.scale.set(
    catBaseScale.x * hoverScale * (1 - breath * 0.5 + sleepBlend * 0.08),
    catBaseScale.y * hoverScale * (1 + breath - sleepBlend * 0.10),
    catBaseScale.z * hoverScale * (1 - breath * 0.5 + sleepBlend * 0.08),
  )
  catAnimator?.update(elapsed, delta, walkBlend, sleepBlend, hoverBlend)
}

function resize() {
  if (!canvasHost.value) return
  const width = Math.max(1, canvasHost.value.clientWidth)
  const height = Math.max(1, canvasHost.value.clientHeight)
  camera.aspect = width / height
  camera.updateProjectionMatrix()
  renderer.setSize(width, height, false)
}

function animate(now: number) {
  animationFrame = window.requestAnimationFrame(animate)
  const delta = Math.min(0.25, lastFrameAt ? (now - lastFrameAt) / 1000 : 0.016)
  lastFrameAt = now
  const elapsed = now / 1000
  updatePose(elapsed, delta)
  if (isHovering.value) {
    heartSpawnTimer += delta
    if (heartSpawnTimer >= CONFIG.heartSpawnInterval) {
      heartSpawnTimer = 0
      spawnHeartParticles()
    }
  } else {
    heartSpawnTimer = 0
  }
  updateHeartParticles(delta)
  controls.update()
  renderer.render(scene, camera)
}

async function initScene() {
  await nextTick()
  if (!canvasHost.value) return

  scene = new THREE.Scene()
  scene.background = new THREE.Color(CONFIG.backgroundColor)
  camera = new THREE.PerspectiveCamera(CONFIG.camera.fov, 1, CONFIG.camera.near, CONFIG.camera.far)
  camera.position.set(...CONFIG.camera.position)
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, CONFIG.maxPixelRatio))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 0.95
  canvasHost.value.appendChild(renderer.domElement)

  controls = new OrbitControls(camera, renderer.domElement)
  controls.enableDamping = true
  controls.minDistance = CONFIG.orbit.minDistance
  controls.maxDistance = CONFIG.orbit.maxDistance
  controls.minPolarAngle = CONFIG.orbit.minPolarAngle
  controls.maxPolarAngle = CONFIG.orbit.maxPolarAngle
  controls.target.set(0, 0.95, 0)
  controls.update()

  addLights()
  addGround()
  resize()
  scheduleNextState()
  furMaps = createFurMaps()
  plushCat = createSmoothCat(furMaps)
  plushCat.root = normalizeModel(plushCat.root)
  useCat(plushCat.root, '奶油布偶 · 等待云端小猫', plushCat.parts)
  void loadCatModel()

  renderer.domElement.addEventListener('pointermove', onPointerMove)
  renderer.domElement.addEventListener('pointerdown', onPointerDown)
  renderer.domElement.addEventListener('pointerup', onPointerUp)
  renderer.domElement.addEventListener('pointerleave', onPointerLeave)
  renderer.domElement.addEventListener('pointercancel', onPointerLeave)
  window.addEventListener('resize', resize)
  resizeObserver = new ResizeObserver(resize)
  resizeObserver.observe(canvasHost.value)
  animationFrame = window.requestAnimationFrame(animate)
}

onMounted(() => {
  void initScene().catch((error) => {
    console.error('猫咪场景初始化失败。', error)
    sceneError.value = '暂时无法打开 3D 场景，请检查浏览器是否支持 WebGL。'
  })
})

onBeforeUnmount(() => {
  isDisposed = true
  modelAbortController?.abort()
  window.cancelAnimationFrame(animationFrame)
  window.cancelAnimationFrame(effectFrame)
  if (touchTimer) window.clearTimeout(touchTimer)
  if (effectTimer) window.clearTimeout(effectTimer)
  resizeObserver?.disconnect()
  window.removeEventListener('resize', resize)
  renderer?.domElement.removeEventListener('pointermove', onPointerMove)
  renderer?.domElement.removeEventListener('pointerdown', onPointerDown)
  renderer?.domElement.removeEventListener('pointerup', onPointerUp)
  renderer?.domElement.removeEventListener('pointerleave', onPointerLeave)
  renderer?.domElement.removeEventListener('pointercancel', onPointerLeave)
  catAnimator?.dispose()
  controls?.dispose()
  if (scene) disposeCat(scene)
  scene?.traverse((object) => {
    if (object instanceof THREE.DirectionalLight) object.shadow.dispose()
  })
  if (plushCat && plushCat.root !== catRoot) disposeCat(plushCat.root)
  if (cloudCat && cloudCat.model !== catRoot) disposeCat(cloudCat.model)
  heartParticles.forEach((particle) => particle.sprite.material.dispose())
  heartParticles.length = 0
  furMaps?.normalMap.dispose()
  furMaps?.roughnessMap.dispose()
  heartTexture?.dispose()
  heartGeometry?.dispose()
  renderer?.dispose()
  renderer?.domElement.remove()
})
</script>

<template>
  <main class="cat-world-page">
    <header class="cat-world-toolbar">
      <div>
        <p class="eyebrow">THREE.JS PET ROOM</p>
        <h1>异瞳布偶猫 · 小麦</h1>
        <p class="cat-world-subtitle">软软的毛，慢慢的呼吸。拖动旋转，摸摸会冒爱心。</p>
      </div>
      <div class="cat-world-actions">
        <button class="pet-world-button" type="button" @click="changePose()">换姿势</button>
        <button class="logout-button" type="button" @click="router.push('/todos')">返回 Todo</button>
      </div>
    </header>

    <section class="cat-world-card">
      <div class="cat-world-canvas-shell">
        <div class="cat-world-appearance" aria-label="猫咪外观">
          <button type="button" :aria-pressed="appearance === 'cloud'" @click="selectAppearance('cloud')">云端小猫</button>
          <button type="button" :aria-pressed="appearance === 'plush'" @click="selectAppearance('plush')">毛绒布偶</button>
        </div>
        <div class="cat-world-poses" aria-label="猫咪姿势">
          <button v-for="state in states" :key="state" type="button" :aria-pressed="currentState === state" @click="changePose(state)">{{ stateLabels[state] }}</button>
        </div>
        <p v-if="sceneError" class="cat-world-error" role="alert">{{ sceneError }}</p>
        <div ref="canvasHost" class="cat-world-canvas" aria-label="Three.js 立体小猫场景"></div>
        <div
          v-if="touchEffectVisible"
          :key="touchEffectKey"
          class="cat-world-touch-effect"
          :style="{ left: `${touchEffectX}px`, top: `${touchEffectY}px` }"
          aria-hidden="true"
        >
          <span class="cat-world-touch-ring"></span>
          <span class="cat-world-touch-heart cat-world-touch-heart-left">♥</span>
          <span class="cat-world-touch-heart cat-world-touch-heart-right">♥</span>
          <strong>摸摸～</strong>
        </div>
      </div>
      <div class="cat-world-hud">
        <div>
          <span class="cat-world-label">当前姿势</span>
          <strong>{{ stateLabels[currentState] }}</strong>
        </div>
        <div>
          <span class="cat-world-label">模型状态</span>
          <strong>{{ modelStatus }}</strong>
        </div>
        <p>{{ interactionHint }}</p>
      </div>
    </section>
    <p v-if="modelAttribution && appearance === 'cloud'" class="cat-world-credit">
      模型：<a :href="modelAttribution.url" target="_blank" rel="noopener noreferrer">{{ modelAttribution.name }}</a>
      · {{ modelAttribution.author }} · {{ modelAttribution.license }}。已调整毛绒材质与动画。
    </p>
  </main>
</template>

<style scoped>
.cat-world-appearance,
.cat-world-poses {
  position: absolute;
  z-index: 3;
  display: flex;
  gap: 4px;
  padding: 5px;
  border: 1px solid rgba(215, 211, 207, .55);
  border-radius: 24px;
  background: rgba(255, 252, 249, .88);
}
.cat-world-appearance { top: 18px; left: 18px; }
.cat-world-poses { bottom: 18px; left: 50%; transform: translateX(-50%); white-space: nowrap; }
.cat-world-appearance button,
.cat-world-poses button {
  padding: 7px 12px;
  border: 0;
  border-radius: 18px;
  color: #82767a;
  background: transparent;
  font: inherit;
  font-size: 12px;
}
.cat-world-appearance button[aria-pressed="true"],
.cat-world-poses button[aria-pressed="true"] { color: #6d5563; background: #f0e2e6; }
.cat-world-credit { color: #958b91; font-size: 11px; line-height: 1.6; text-align: center; }
.cat-world-credit a { color: inherit; text-underline-offset: 3px; }
.cat-world-error { position: absolute; z-index: 3; inset: 45% 20px auto; color: #916377; text-align: center; }
</style>
