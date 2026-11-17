import * as THREE from 'three'

export type CatState = 'STAND_IDLE' | 'WALK' | 'SLEEP_CURLED'

export type CatParts = {
  body: THREE.Group
  head: THREE.Group
  legs: THREE.Group[]
  ears: THREE.Group[]
  eyes: THREE.Group[]
  lids: THREE.Mesh[]
  tail: THREE.Group[]
}

export const FUR = {
  length: 0.035,
  layers: 6,
  normalStrength: 0.32,
  rimStrength: 0.2,
  cream: 0xf8ecde,
  cocoa: 0xc4a8a1,
  pink: 0xf1bdc5,
} as const

// These are data maps, so they deliberately remain in NoColorSpace.
export function createFurMaps() {
  const size = 128
  const height = new Float32Array(size * size)
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const wave = Math.sin(x * Math.PI / 4 + Math.sin(y * Math.PI / 16) * 0.8)
      height[y * size + x] = wave * 0.35 + Math.random() * 0.25
    }
  }
  const normal = new Uint8Array(size * size * 4)
  const roughness = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const index = y * size + x
      const dx = height[y * size + (x + 1) % size] - height[y * size + (x + size - 1) % size]
      const dy = height[((y + 1) % size) * size + x] - height[((y + size - 1) % size) * size + x]
      const n = new THREE.Vector3(-dx, -dy, 1).normalize()
      normal.set([(n.x * 0.5 + 0.5) * 255, (n.y * 0.5 + 0.5) * 255, (n.z * 0.5 + 0.5) * 255, 255], index * 4)
      const value = 215 + height[index] * 28
      roughness.set([value, value, value, 255], index * 4)
    }
  }
  const normalMap = new THREE.DataTexture(normal, size, size)
  const roughnessMap = new THREE.DataTexture(roughness, size, size)
  for (const map of [normalMap, roughnessMap]) {
    map.userData.sharedFurMap = true
    map.wrapS = map.wrapT = THREE.RepeatWrapping
    map.repeat.set(5, 5)
    map.generateMipmaps = true
    map.minFilter = THREE.LinearMipmapLinearFilter
    map.magFilter = THREE.LinearFilter
    map.needsUpdate = true
  }
  return { normalMap, roughnessMap }
}

export function createFurMaterial(color: THREE.ColorRepresentation, maps: ReturnType<typeof createFurMaps>, source?: THREE.MeshStandardMaterial) {
  const material = new THREE.MeshPhysicalMaterial({
    color,
    map: source?.map ?? null,
    normalMap: source?.normalMap ?? maps.normalMap,
    normalScale: new THREE.Vector2(FUR.normalStrength, FUR.normalStrength),
    roughnessMap: source?.roughnessMap ?? maps.roughnessMap,
    roughness: 1,
    metalness: 0,
    sheen: 0.85,
    sheenColor: new THREE.Color(0xfff1ed),
    sheenRoughness: 0.95,
  })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.furRimColor = { value: new THREE.Color(0xffeee5) }
    shader.uniforms.furRimStrength = { value: FUR.rimStrength }
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `
      #include <common>
      uniform vec3 furRimColor;
      uniform float furRimStrength;
    `).replace('#include <opaque_fragment>', `
      float furFresnel = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);
      outgoingLight += furRimColor * furFresnel * furRimStrength;
      #include <opaque_fragment>
    `)
  }
  material.customProgramCacheKey = () => 'cat-fur-rim-v1'
  return material
}

// Instanced shells share one draw call per part. Each shell thins the
// same UV-anchored strands, rather than drawing transparent solid skins.
function addFurShells(mesh: THREE.Mesh, length: number = FUR.length) {
  const geometry = new THREE.InstancedBufferGeometry().copy(mesh.geometry as THREE.InstancedBufferGeometry)
  geometry.instanceCount = FUR.layers
  geometry.setAttribute('furLayer', new THREE.InstancedBufferAttribute(
    Float32Array.from({ length: FUR.layers }, (_, i) => (i + 1) / FUR.layers), 1,
  ))
  const base = mesh.material as THREE.MeshPhysicalMaterial
  const material = new THREE.ShaderMaterial({
    uniforms: { furColor: { value: base.color }, furLength: { value: length } },
    vertexShader: `
      attribute float furLayer;
      uniform float furLength;
      varying vec2 vFurUv;
      varying float vLayer;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vFurUv = uv;
        vLayer = furLayer;
        vec3 p = position + normal * furLength * furLayer;
        p.x += sin(position.y * 8.0) * furLength * furLayer * furLayer * 0.18;
        vec4 viewPosition = modelViewMatrix * vec4(p, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vView = -viewPosition.xyz;
        gl_Position = projectionMatrix * viewPosition;
      }
    `,
    fragmentShader: `
      uniform vec3 furColor;
      varying vec2 vFurUv;
      varying float vLayer;
      varying vec3 vNormal;
      varying vec3 vView;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main() {
        vec2 strandUv = vFurUv * vec2(220.0, 160.0);
        vec2 cell = floor(strandUv);
        float density = hash(cell);
        vec2 center = vec2(hash(cell + 7.0), hash(cell + 19.0));
        vec2 offset = fract(strandUv) - center;
        float radius = mix(0.36, 0.12, vLayer);
        float strand = 1.0 - smoothstep(radius * 0.45, radius, length(offset));
        float alpha = strand * (1.0 - vLayer * 0.72);
        if (density < vLayer * 0.55 || alpha < 0.15) discard;
        vec3 n = normalize(vNormal);
        float rim = pow(1.0 - abs(dot(n, normalize(vView))), 2.6);
        float light = 0.68 + 0.32 * max(dot(n, normalize(vec3(-0.4, 0.8, 0.5))), 0.0);
        gl_FragColor = vec4(furColor * light + vec3(1.0, 0.92, 0.88) * rim * 0.18, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
  })
  const shells = new THREE.Mesh(geometry, material)
  shells.name = 'fur-shells'
  shells.renderOrder = 1
  // Raycast the opaque surface; the shells need not participate in touch hits.
  shells.raycast = () => {}
  mesh.add(shells)
}

export function createSmoothCat(maps: ReturnType<typeof createFurMaps>) {
  const root = new THREE.Group()
  root.name = 'smooth-ragdoll-cat'
  const cream = createFurMaterial(FUR.cream, maps)
  const cocoa = createFurMaterial(FUR.cocoa, maps)
  const white = createFurMaterial(0xfff6eb, maps)
  const pink = new THREE.MeshPhysicalMaterial({ color: FUR.pink, roughness: 0.9 })
  const dark = new THREE.MeshPhysicalMaterial({ color: 0x473e49, roughness: 0.6 })
  const sphere = new THREE.SphereGeometry(1, 36, 24)

  function ellipsoid(parent: THREE.Object3D, material: THREE.Material, position: [number, number, number], scale: [number, number, number], furry = true) {
    const geometry = sphere.clone()
    geometry.scale(...scale)
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.set(...position)
    mesh.castShadow = true
    mesh.receiveShadow = true
    if (furry) addFurShells(mesh)
    parent.add(mesh)
    return mesh
  }

  const body = new THREE.Group()
  body.position.y = 0.56
  root.add(body)
  const torso = ellipsoid(body, cream, [0, 0, -0.08], [0.44, 0.47, 0.4])
  const vertices = torso.geometry.getAttribute('position')
  for (let i = 0; i < vertices.count; i += 1) {
    const fullness = 1 - vertices.getY(i) * 0.18
    vertices.setX(i, vertices.getX(i) * fullness)
    vertices.setZ(i, vertices.getZ(i) * fullness)
  }
  torso.geometry.computeVertexNormals()
  const torsoShell = torso.children[0] as THREE.Mesh
  torsoShell.geometry.setAttribute('position', torso.geometry.getAttribute('position'))
  torsoShell.geometry.setAttribute('normal', torso.geometry.getAttribute('normal'))
  ellipsoid(body, white, [0, 0.02, 0.25], [0.32, 0.35, 0.15])

  const head = new THREE.Group()
  head.position.set(0, 1.16, 0.08)
  root.add(head)
  ellipsoid(head, cream, [0, 0, 0], [0.61, 0.49, 0.45])
  for (const side of [-1, 1]) {
    ellipsoid(head, cocoa, [side * 0.24, -0.015, 0.345], [0.275, 0.275, 0.145])
    ellipsoid(head, white, [side * 0.145, -0.20, 0.43], [0.18, 0.14, 0.10])
    ellipsoid(head, pink, [side * 0.355, -0.15, 0.431], [0.075, 0.04, 0.013], false)
  }
  ellipsoid(head, pink, [0, -0.135, 0.55], [0.059, 0.04, 0.035], false)
  const mouthCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.065, -0.235, 0.522), new THREE.Vector3(-0.03, -0.255, 0.535),
    new THREE.Vector3(0, -0.22, 0.545), new THREE.Vector3(0.03, -0.255, 0.535),
    new THREE.Vector3(0.065, -0.235, 0.522),
  ])
  head.add(new THREE.Mesh(new THREE.TubeGeometry(mouthCurve, 20, 0.007, 6, false), dark))

  const eyes: THREE.Group[] = []
  const lids: THREE.Mesh[] = []
  for (const side of [-1, 1]) {
    const eye = new THREE.Group()
    eye.name = side < 0 ? 'left-eye' : 'right-eye'
    eye.position.set(side * 0.23, 0.035, 0.472)
    head.add(eye)
    const iris = new THREE.MeshPhysicalMaterial({ color: side < 0 ? 0x89c7e6 : 0xe8bf77, roughness: 0.3, clearcoat: 0.6 })
    ellipsoid(eye, dark, [0, 0, 0], [0.124, 0.151, 0.049], false)
    ellipsoid(eye, iris, [0, -0.005, 0.034], [0.103, 0.125, 0.025], false)
    ellipsoid(eye, dark, [0, 0, 0.057], [0.061, 0.092, 0.016], false)
    const highlight = new THREE.MeshBasicMaterial({ color: 0xffffff })
    ellipsoid(eye, highlight, [-0.034, 0.051, 0.07], [0.031, 0.038, 0.014], false)
    ellipsoid(eye, highlight, [0.025, -0.042, 0.072], [0.013, 0.014, 0.008], false)
    // A fur-colored lid covers the eye during closure; the eye group also
    // compresses, keeping the iris, pupil and highlights together.
    const lid = ellipsoid(head, cocoa, [side * 0.23, 0.035, 0.522], [0.132, 0.157, 0.041], false)
    const closedEye = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.083, 0, 0.07), new THREE.Vector3(-0.043, -0.022, 0.07),
      new THREE.Vector3(0, -0.03, 0.07), new THREE.Vector3(0.043, -0.022, 0.07),
      new THREE.Vector3(0.083, 0, 0.07),
    ])
    lid.add(new THREE.Mesh(new THREE.TubeGeometry(closedEye, 16, 0.008, 6, false), dark))
    lid.visible = false
    eyes.push(eye)
    lids.push(lid)
  }

  const ears: THREE.Group[] = []
  for (const side of [-1, 1]) {
    const ear = new THREE.Group()
    ear.position.set(side * 0.395, 0.33, -0.015)
    ear.rotation.z = side * -0.22
    head.add(ear)
    const outerEar = ellipsoid(ear, cocoa, [0, 0.09, 0], [0.20, 0.265, 0.145])
    const innerEar = ellipsoid(ear, pink, [0, 0.10, 0.123], [0.117, 0.168, 0.033], false)
    for (const [mesh, height] of [[outerEar, 0.265], [innerEar, 0.168]] as const) {
      const position = mesh.geometry.getAttribute('position')
      for (let i = 0; i < position.count; i += 1) {
        position.setX(i, position.getX(i) * (1 - Math.max(0, position.getY(i) / height) * 0.35))
      }
      mesh.geometry.computeVertexNormals()
    }
    const earShell = outerEar.children[0] as THREE.Mesh
    earShell.geometry.setAttribute('position', outerEar.geometry.getAttribute('position'))
    earShell.geometry.setAttribute('normal', outerEar.geometry.getAttribute('normal'))
    ears.push(ear)
  }

  const legs: THREE.Group[] = []
  for (const [x, z] of [[-0.29, 0.24], [0.29, 0.24], [-0.30, -0.25], [0.30, -0.25]]) {
    const leg = new THREE.Group()
    leg.position.set(x, 0.32, z)
    root.add(leg)
    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.12, 10, 24), cocoa)
    shin.position.y = -0.13
    shin.castShadow = true
    shin.receiveShadow = true
    addFurShells(shin, 0.024)
    leg.add(shin)
    ellipsoid(leg, white, [0, -0.23, 0.045], [0.155, 0.105, 0.185])
    legs.push(leg)
  }

  const tail: THREE.Group[] = []
  let parent: THREE.Object3D = root
  for (let i = 0; i < 6; i += 1) {
    const segment = new THREE.Group()
    segment.position.set(i === 0 ? 0.32 : 0, i === 0 ? 0.36 : 0.18, i === 0 ? -0.25 : 0)
    segment.rotation.z = i === 0 ? -1.05 : 0.28
    parent.add(segment)
    const radius = 0.115 - i * 0.009
    ellipsoid(segment, i === 5 ? white : cocoa, [0, 0.10, 0], [radius, 0.23, radius])
    tail.push(segment)
    parent = segment
  }

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.305, 0.026, 12, 48), new THREE.MeshPhysicalMaterial({ color: 0xb2cbdc, roughness: 0.8 }))
  collar.rotation.x = Math.PI / 2
  collar.position.set(0, 0.855, 0.07)
  root.add(collar)
  ellipsoid(root, new THREE.MeshPhysicalMaterial({ color: 0xe8c58a, roughness: 0.5 }), [0, 0.80, 0.385], [0.066, 0.068, 0.035], false)
  sphere.dispose()
  return { root, parts: { body, head, legs, ears, eyes, lids, tail } as CatParts }
}

export function createCatAnimator(root: THREE.Object3D, parts: CatParts | null, clips: THREE.AnimationClip[] = []) {
  const bones: THREE.Bone[] = []
  root.traverse((child) => { if (child instanceof THREE.Bone) bones.push(child) })
  const headBone = bones.find((bone) => /^head(?:_|$)/i.test(bone.name))
  const bodyBone = bones.find((bone) => /^torso/i.test(bone.name))
  // GLTFLoader sanitizes names: "eye.L_022" becomes "eyeL_022".
  const earBones = bones.filter((bone) => /^ear[LR._]/i.test(bone.name))
  const eyeBones = bones.filter((bone) => /^eye[LR._]/i.test(bone.name))
  const tailBones = bones.filter((bone) => /^tail/i.test(bone.name) && !/end|ctrl/i.test(bone.name))
  const legBones = bones.filter((bone) => /^leg[._]?upper[._]?F|^thigh[._]?B/i.test(bone.name))
  const rests = new Map(bones.map((bone) => [bone, { quaternion: bone.quaternion.clone(), scale: bone.scale.clone() }]))
  const mixer = clips.length ? new THREE.AnimationMixer(root) : null
  const walkClip = clips.find((clip) => /walk|run|take/i.test(clip.name)) ?? clips[0]
  const walkAction = mixer && walkClip ? mixer.clipAction(walkClip).play() : null
  walkAction?.setEffectiveWeight(0)
  const earSprings = Array.from({ length: Math.max(2, earBones.length) }, () => ({ value: 0, velocity: 0 }))
  const tailSprings = Array.from({ length: Math.max(6, tailBones.length) }, () => ({ value: 0, velocity: 0 }))
  const axisX = new THREE.Vector3(1, 0, 0)
  const axisZ = new THREE.Vector3(0, 0, 1)
  const rotation = new THREE.Quaternion()
  let nextBlink = 0
  let blinkStart = -1
  let nextTwitch = 0
  let twitchStart = -1
  let wasHovered = false

  return {
    update(elapsed: number, delta: number, walk: number, sleep: number, hover: number) {
      if (!nextBlink) nextBlink = elapsed + 2 + Math.random() * 2
      if (elapsed >= nextBlink) {
        blinkStart = elapsed
        nextBlink = elapsed + 2.8 + Math.random() * 3.5
      }
      if (!nextTwitch) nextTwitch = elapsed + 1.2 + Math.random() * 2
      if (elapsed >= nextTwitch || (hover > 0.4 && !wasHovered)) {
        twitchStart = elapsed
        nextTwitch = elapsed + 3 + Math.random() * 4
      }
      wasHovered = hover > 0.4
      const blinkAge = elapsed - blinkStart
      const closure = Math.max(sleep, blinkAge >= 0 && blinkAge < 0.24 ? Math.sin(blinkAge / 0.24 * Math.PI) ** 2 : 0)
      const eyeOpen = Math.max(0.045, 1 - closure)
      const twitchAge = elapsed - twitchStart
      const twitch = twitchAge >= 0 && twitchAge < 0.65 ? Math.sin(twitchAge * 28) * Math.exp(-twitchAge * 6) * (1 - sleep) : 0

      // Substeps keep the damped spring stable on both 30 Hz and 144 Hz screens.
      const steps = Math.max(1, Math.ceil(delta / (1 / 120)))
      const step = delta / steps
      for (let s = 0; s < steps; s += 1) {
        earSprings.forEach((spring, i) => {
          const target = twitch * (i === 0 ? 0.18 : -0.13)
          spring.velocity += ((target - spring.value) * 160 - spring.velocity * 14) * step
          spring.value += spring.velocity * step
        })
        tailSprings.forEach((spring, i) => {
          const target = Math.sin(elapsed * (2.1 + hover * 0.8) - i * 0.48) * (0.10 + hover * 0.08) * (1 - sleep * 0.7)
            + (i ? tailSprings[i - 1].value * 0.35 : 0) + sleep * 0.32
          spring.velocity += ((target - spring.value) * 65 - spring.velocity * 9) * step
          spring.value += spring.velocity * step
        })
      }

      if (parts) {
        const breath = Math.sin(elapsed * (2.2 - sleep * 0.5)) * 0.018
        parts.body.scale.set(1 + sleep * 0.14 - breath * 0.5, 1 - sleep * 0.24 + breath, 1 + sleep * 0.12 - breath * 0.5)
        parts.body.position.y = 0.56 - sleep * 0.06
        parts.head.position.set(sleep * -0.13, 1.16 - sleep * 0.45 + breath * 0.12, 0.08 + sleep * 0.14)
        parts.head.rotation.set(sleep * 0.13, Math.sin(elapsed * 1.1) * 0.035 * (1 - sleep), sleep * 0.22 + Math.sin(elapsed * 1.8) * 0.025)
        parts.eyes.forEach((eye) => {
          eye.scale.y = eyeOpen
          eye.position.z = 0.472 - closure * 0.035
        })
        parts.lids.forEach((lid) => {
          lid.visible = closure > 0.08
          lid.scale.y = closure
          lid.scale.z = 1 - closure * 0.65
          lid.position.y = 0.035 + (1 - closure) * 0.15
          lid.position.z = 0.522 - closure * 0.017
        })
        parts.legs.forEach((leg, i) => {
          const phase = i === 0 || i === 3 ? 0 : Math.PI
          leg.rotation.x = Math.sin(elapsed * 6 + phase) * walk * 0.42 + sleep * 0.85
          leg.position.y = 0.32 - sleep * 0.1
        })
        parts.ears.forEach((ear, i) => { ear.rotation.z = (i === 0 ? 0.22 : -0.22) + earSprings[i].value - sleep * (i === 0 ? 0.1 : -0.1) })
        parts.tail.forEach((segment, i) => { segment.rotation.z = (i === 0 ? -1.05 : 0.28) + tailSprings[i].value })
        return
      }

      bones.forEach((bone) => {
        const rest = rests.get(bone)!
        bone.quaternion.copy(rest.quaternion)
        bone.scale.copy(rest.scale)
      })
      walkAction?.setEffectiveWeight(walk * (1 - sleep))
      mixer?.update(delta)
      if (headBone) {
        headBone.quaternion.multiply(rotation.setFromAxisAngle(axisX, sleep * 0.35 + Math.sin(elapsed * 1.6) * 0.02))
      }
      if (bodyBone) {
        const breath = Math.sin(elapsed * 2.0) * 0.012
        bodyBone.scale.multiply(new THREE.Vector3(1 - breath / 2, 1 + breath, 1 - breath / 2))
        bodyBone.quaternion.multiply(rotation.setFromAxisAngle(axisZ, sleep * 0.2))
      }
      eyeBones.forEach((eye) => { eye.scale.y *= eyeOpen })
      earBones.forEach((ear, i) => { ear.quaternion.multiply(rotation.setFromAxisAngle(axisZ, earSprings[i].value)) })
      tailBones.forEach((tail, i) => { tail.quaternion.multiply(rotation.setFromAxisAngle(axisZ, tailSprings[i].value)) })
      if (!walkAction) {
        legBones.forEach((leg, i) => { leg.quaternion.multiply(rotation.setFromAxisAngle(axisX, Math.sin(elapsed * 6 + i * Math.PI) * walk * 0.4)) })
      }
      legBones.forEach((leg) => { leg.quaternion.multiply(rotation.setFromAxisAngle(axisX, sleep * 0.8)) })
    },
    dispose() {
      mixer?.stopAllAction()
      mixer?.uncacheRoot(root)
      bones.forEach((bone) => {
        const rest = rests.get(bone)!
        bone.quaternion.copy(rest.quaternion)
        bone.scale.copy(rest.scale)
      })
    },
  }
}

export function disposeCat(object: THREE.Object3D) {
  const geometries = new Set<THREE.BufferGeometry>()
  const materials = new Set<THREE.Material>()
  const textures = new Set<THREE.Texture>()
  object.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return
    geometries.add(child.geometry)
    for (const material of Array.isArray(child.material) ? child.material : [child.material]) {
      materials.add(material)
      for (const value of Object.values(material)) {
        if (value instanceof THREE.Texture && !value.userData.sharedFurMap) textures.add(value)
      }
    }
    if (child instanceof THREE.SkinnedMesh) child.skeleton.dispose()
  })
  geometries.forEach((geometry) => geometry.dispose())
  materials.forEach((material) => material.dispose())
  textures.forEach((texture) => texture.dispose())
}
