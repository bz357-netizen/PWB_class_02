import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { buildCharacter } from './agentDesigns.js'

/**
 * The four-character showcase (Scout, Nova, Atlas, Ember), adapted from the standalone "Agent
 * Series" page. It owns its own renderer, scene and animation loop and reports state changes
 * through `onChange`, so a React component only has to draw the controls.
 */
export const MODEL_URL = `${import.meta.env.BASE_URL}models/RobotExpressive.glb`

export const CREW = [
  { name: 'Scout', role: 'Playful companion', color: '#239bd0', desc: 'A glossy, floppy-eared optimist. Blue armor, luminous eyes, and boundless curiosity.', state: 'Walking' },
  { name: 'Nova', role: 'Dreamy inventor', color: '#8c65c3', desc: 'A long-eared daydreamer with a crystal heart and a backpack full of creative tools.', state: 'Dance' },
  { name: 'Atlas', role: 'Field explorer', color: '#858c78', desc: 'A precise industrial scout. Twin optical sensors, exposed actuators, and rugged armor.', state: 'Idle' },
  { name: 'Ember', role: 'Gentle friend', color: '#aa3c60', desc: 'A wide-eyed little companion wrapped in a stitched berry scarf. Shy, warm, and loyal.', state: 'Idle' },
]
export const MOVES = ['Idle', 'Walking', 'Running', 'Dance']
export const GESTURES = ['Wave', 'Jump', 'Yes', 'No', 'ThumbsUp', 'Punch']

const BACKGROUND = '#e9ede2'

function disposeMaterial(material) {
  for (const value of Object.values(material)) if (value?.isTexture) value.dispose()
  material.dispose()
}

function disposeTree(root) {
  root.traverse((object) => {
    object.geometry?.dispose?.()
    if (object.material) [].concat(object.material).forEach(disposeMaterial)
  })
}

/**
 * Builds the scene inside `viewport`. Throws if WebGL is unavailable. `loaded` resolves once all
 * four characters are in the scene and rejects if the model cannot be fetched or parsed.
 */
export function createShowcase(viewport, { modelUrl = MODEL_URL, onChange } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true })
  let disposed = false
  const state = { selected: 0, sync: false, paused: false, speed: 1 }
  const agents = []
  let source = null // the loaded model the four characters were cloned from

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(BACKGROUND)
  scene.fog = new THREE.Fog(BACKGROUND, 30, 65)
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100)

  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.outputColorSpace = THREE.SRGBColorSpace
  viewport.append(renderer.domElement)

  const controls = new OrbitControls(camera, renderer.domElement)
  controls.enableDamping = true
  controls.minDistance = 3.5
  controls.maxDistance = 35
  controls.maxPolarAngle = Math.PI / 2.05

  // Narrow stages pull the camera back so all four stay in frame.
  const fitScale = () => Math.max(1, 1.7 / Math.max(camera.aspect, 0.2))
  const resetView = () => {
    const scale = fitScale()
    camera.position.set(3 * scale, 5.4 + (scale - 1) * 2.4, 17 * scale)
    controls.target.set(0, 2.2, 0)
    controls.update()
  }
  resetView()
  let moved = false // once the visitor orbits or zooms, resizing no longer re-frames
  controls.addEventListener('start', () => {
    moved = true
  })

  scene.add(new THREE.HemisphereLight(0xffffff, 0x89977a, 2.5))
  const light = new THREE.DirectionalLight(0xfff6e7, 3)
  light.position.set(-7, 14, 10)
  light.castShadow = true
  light.shadow.mapSize.set(2048, 2048)
  Object.assign(light.shadow.camera, { left: -16, right: 16, top: 12, bottom: -12 })
  light.shadow.bias = -0.001
  scene.add(light)
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: BACKGROUND, roughness: 1 }))
  floor.rotation.x = -Math.PI / 2
  floor.position.y = -0.13
  floor.receiveShadow = true
  scene.add(floor)
  const grid = new THREE.GridHelper(80, 80, 0xaab69b, 0xc7d0bc)
  grid.position.y = -0.12
  grid.material.transparent = true
  grid.material.opacity = 0.24
  scene.add(grid)

  const targets = () => (state.sync ? agents : [agents[state.selected]].filter(Boolean))

  const play = (agent, name, oneShot = false) => {
    const next = agent.actions[name]
    if (!next) return
    if (agent.active !== next) {
      agent.active?.fadeOut(0.25)
      next.reset().setEffectiveWeight(1).fadeIn(0.25).play()
    } else next.reset().play()
    next.setLoop(oneShot ? THREE.LoopOnce : THREE.LoopRepeat, oneShot ? 1 : Infinity)
    next.clampWhenFinished = oneShot
    agent.active = next
    agent.temporary = oneShot
    if (!oneShot) agent.state = name
  }

  const expressionOf = (agent, key) => {
    const face = agent?.faces[0]
    if (!face) return 0
    return face.morphTargetInfluences[face.morphTargetDictionary[key]] ?? 0
  }

  const snapshot = () => {
    const agent = agents[state.selected]
    return {
      ready: agents.length === CREW.length,
      selected: state.selected,
      sync: state.sync,
      paused: state.paused,
      speed: state.speed,
      states: agents.map((item) => item.state),
      expressions: agent ? agent.keys.map((key) => ({ key, value: expressionOf(agent, key) })) : [],
    }
  }
  const changed = () => {
    if (!disposed) onChange?.(snapshot())
  }

  const loaded = new GLTFLoader().loadAsync(modelUrl).then((gltf) => {
    if (disposed) {
      disposeTree(gltf.scene)
      return
    }
    CREW.forEach((member, index) => {
      const model = clone(gltf.scene)
      const faces = []
      model.traverse((object) => {
        if (!object.isMesh) return
        object.castShadow = true
        object.receiveShadow = true
        const recolor = (material) => {
          const next = material.clone()
          if (next.color && next.color.getHSL({}).l > 0.3) {
            next.color.lerp(new THREE.Color(member.color), 0.8)
            next.roughness = 0.55
            next.metalness = 0.12
          }
          return next
        }
        object.material = Array.isArray(object.material) ? object.material.map(recolor) : recolor(object.material)
        if (object.morphTargetDictionary && Object.keys(object.morphTargetDictionary).length) faces.push(object)
      })
      const design = buildCharacter(model, index)
      model.position.x = (index - 1.5) * 3.6
      model.rotation.y = 0.08
      scene.add(model)

      const base = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.4, 0.12, 64), new THREE.MeshStandardMaterial({ color: member.color, roughness: 0.8 }))
      base.position.set(model.position.x, -0.065, 0)
      base.receiveShadow = true
      scene.add(base)
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.52, 0.025, 8, 80), new THREE.MeshBasicMaterial({ color: member.color }))
      ring.rotation.x = -Math.PI / 2
      ring.position.set(model.position.x, 0.01, 0)
      scene.add(ring)

      const mixer = new THREE.AnimationMixer(model)
      const actions = {}
      gltf.animations.forEach((clip) => {
        actions[clip.name] = mixer.clipAction(clip)
      })
      const agent = {
        model,
        mixer,
        actions,
        faces,
        ring,
        design,
        state: member.state,
        active: null,
        temporary: false,
        keys: faces.length ? Object.keys(faces[0].morphTargetDictionary) : [],
      }
      agents.push(agent)
      mixer.addEventListener('finished', (event) => {
        if (agent.temporary && event.action === agent.active) play(agent, agent.state)
      })
      play(agent, member.state)
      mixer.update(index * 0.3)
    })
    source = gltf.scene
    changed()
  })

  const resize = () => {
    const width = viewport.clientWidth
    const height = viewport.clientHeight
    if (!width || !height) return
    renderer.setSize(width, height)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    if (!moved) resetView()
  }
  const observer = new ResizeObserver(resize)
  observer.observe(viewport)
  resize()

  const clock = new THREE.Clock()
  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.05)
    agents.forEach((agent, index) => {
      if (!state.paused) agent.mixer.update(dt * state.speed)
      agent.design.update(agent.mixer.time)
      agent.ring.visible = state.sync || index === state.selected
    })
    controls.update()
    renderer.render(scene, camera)
  })

  // A click (not a drag) on a character selects it.
  const ray = new THREE.Raycaster()
  const pointer = new THREE.Vector2()
  let down = null
  const onDown = (event) => {
    down = [event.clientX, event.clientY]
  }
  const onUp = (event) => {
    if (!down || Math.hypot(event.clientX - down[0], event.clientY - down[1]) > 5) return
    const rect = renderer.domElement.getBoundingClientRect()
    pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1)
    ray.setFromCamera(pointer, camera)
    const hit = ray.intersectObjects(agents.map((agent) => agent.model), true)[0]
    if (!hit) return
    for (let node = hit.object; node; node = node.parent) {
      const index = agents.findIndex((agent) => agent.model === node)
      if (index >= 0) {
        state.selected = index
        changed()
        return
      }
    }
  }
  const onContextLost = (event) => {
    event.preventDefault()
    onChange?.({ ...snapshot(), error: 'The graphics context was lost. Reload the page to restore the showcase.' })
  }
  renderer.domElement.addEventListener('pointerdown', onDown)
  renderer.domElement.addEventListener('pointerup', onUp)
  renderer.domElement.addEventListener('webglcontextlost', onContextLost)

  const dispose = () => {
    if (disposed) return
    disposed = true
    renderer.setAnimationLoop(null)
    observer.disconnect()
    renderer.domElement.removeEventListener('pointerdown', onDown)
    renderer.domElement.removeEventListener('pointerup', onUp)
    renderer.domElement.removeEventListener('webglcontextlost', onContextLost)
    controls.dispose()
    for (const agent of agents) {
      agent.mixer.stopAllAction()
      agent.mixer.uncacheRoot(agent.model)
    }
    disposeTree(scene)
    if (source) disposeTree(source)
    scene.clear()
    renderer.dispose()
    renderer.forceContextLoss()
    renderer.domElement.remove()
  }

  return {
    loaded,
    dispose,
    snapshot,
    select: (index) => {
      if (!agents[index]) return
      state.selected = index
      changed()
    },
    move: (name) => {
      targets().forEach((agent) => play(agent, name, false))
      changed()
    },
    gesture: (name) => {
      targets().forEach((agent) => play(agent, name, true))
      changed()
    },
    toggleSync: () => {
      state.sync = !state.sync
      if (state.sync && agents.length) agents.forEach((agent) => play(agent, agents[state.selected].state))
      changed()
    },
    togglePause: () => {
      state.paused = !state.paused
      changed()
    },
    setSpeed: (value) => {
      state.speed = value
      changed()
    },
    setExpression: (key, value) => {
      targets().forEach((agent) =>
        agent.faces.forEach((face) => {
          const index = face.morphTargetDictionary[key]
          if (index !== undefined) face.morphTargetInfluences[index] = value
        }),
      )
      changed()
    },
    resetView: () => {
      moved = false
      resetView()
    },
    focusAgent: () => {
      if (!agents.length) return
      moved = true
      const x = agents[state.selected].model.position.x
      camera.position.set(x + 2.6, 3.7, 7.7)
      controls.target.set(x, 2.45, 0)
      controls.update()
    },
  }
}
