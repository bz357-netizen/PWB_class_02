import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { makeFigure } from './planetVillagers.js'

const BACKGROUND = '#e9ede2'

function disposeFigure(group) {
  if (!group) return
  for (const geo of group.userData.geos ?? []) geo.dispose()
  for (const mat of group.userData.mats ?? []) mat.dispose()
}

function lookKey(look) {
  if (!look) return ''
  return [
    look.female ? 1 : 0,
    look.child ? 1 : 0,
    look.skin,
    look.hair,
    look.accent,
    look.clothes,
    look.hairStyle,
    look.accessory,
  ].join('|')
}

/**
 * Small Three.js stage that rebuilds the same Minecraft box figure used on the planet.
 * `setLook(look)` swaps the preview to the selected villager's real appearance.
 */
export function createVillagerPreview(viewport, { onReady, onError } = {}) {
  if (!viewport) throw new Error('Villager preview needs a viewport element')

  let renderer
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false })
  } catch (error) {
    const message = error?.message || String(error)
    throw new Error(/webgl/i.test(message) ? 'WebGL is not available in this browser' : message)
  }

  let disposed = false
  let figure = null
  let currentLookKey = ''
  let spin = 0.55

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(BACKGROUND)
  const camera = new THREE.PerspectiveCamera(34, 1, 0.05, 40)
  camera.position.set(0.55, 0.42, 1.15)

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.shadowMap.enabled = true
  renderer.domElement.style.display = 'block'
  renderer.domElement.style.width = '100%'
  renderer.domElement.style.height = '100%'
  viewport.append(renderer.domElement)

  const controls = new OrbitControls(camera, renderer.domElement)
  controls.enableDamping = true
  controls.enablePan = false
  controls.minDistance = 0.7
  controls.maxDistance = 2.8
  controls.target.set(0, 0.18, 0)
  controls.update()

  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a9478, 1.55))
  const key = new THREE.DirectionalLight(0xfff4e5, 1.8)
  key.position.set(2.2, 4.2, 2.4)
  key.castShadow = true
  scene.add(key)
  scene.add(new THREE.AmbientLight(0xdde4cf, 0.35))

  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(0.55, 48),
    new THREE.MeshStandardMaterial({ color: '#d7ddcb', roughness: 0.95, metalness: 0 }),
  )
  ground.rotation.x = -Math.PI / 2
  ground.receiveShadow = true
  scene.add(ground)

  const stage = new THREE.Group()
  scene.add(stage)

  const fit = () => {
    if (disposed) return
    const width = Math.max(viewport.clientWidth || 0, 1)
    const height = Math.max(viewport.clientHeight || 0, 1)
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
  }
  fit()

  const clearFigure = () => {
    if (!figure) return
    stage.remove(figure)
    disposeFigure(figure)
    figure = null
    currentLookKey = ''
  }

  const setLook = (look) => {
    if (disposed) return
    const nextKey = lookKey(look)
    if (!look) {
      clearFigure()
      return
    }
    if (nextKey === currentLookKey && figure) return
    try {
      clearFigure()
      figure = makeFigure(look)
      const height = figure.userData.height ?? 0.36
      const scale = 0.72 / height
      figure.scale.setScalar(scale)
      stage.add(figure)
      currentLookKey = nextKey
      fit()
    } catch (error) {
      clearFigure()
      console.error('Villager figure could not be built', error)
      onError?.(error)
    }
  }

  let frameId = 0
  let last = performance.now()
  const tick = (now) => {
    if (disposed) return
    frameId = requestAnimationFrame(tick)
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    if (figure) {
      figure.rotation.y += dt * spin
      const limbs = figure.userData.limbs
      if (limbs) {
        const phase = (figure.userData.phase = (figure.userData.phase ?? 0) + dt * 1.7)
        const swing = Math.sin(phase) * 0.05
        limbs.leftLeg.rotation.x = swing
        limbs.rightLeg.rotation.x = -swing
        limbs.leftArm.rotation.x = -swing * 0.8
        limbs.rightArm.rotation.x = swing * 0.8
      }
    }
    controls.update()
    renderer.render(scene, camera)
  }
  frameId = requestAnimationFrame(tick)

  const onResize = () => fit()
  window.addEventListener('resize', onResize)
  const resizeObserver =
    typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(() => {
          fit()
        })
      : null
  resizeObserver?.observe(viewport)

  // Defer ready until after layout so the first paint uses a real viewport size.
  Promise.resolve().then(() => {
    if (disposed) return
    fit()
    onReady?.()
  })

  return {
    setLook,
    setSpin: (value) => {
      spin = value
    },
    resetView: () => {
      camera.position.set(0.55, 0.42, 1.15)
      controls.target.set(0, 0.18, 0)
      controls.update()
    },
    dispose: () => {
      disposed = true
      cancelAnimationFrame(frameId)
      window.removeEventListener('resize', onResize)
      resizeObserver?.disconnect()
      controls.dispose()
      clearFigure()
      ground.geometry.dispose()
      ground.material.dispose()
      renderer.dispose()
      if (renderer.domElement.parentNode === viewport) {
        viewport.removeChild(renderer.domElement)
      }
    },
  }
}
