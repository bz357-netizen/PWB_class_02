/**
 * Movement trails drawn on the planet surface for robots (red) and villagers (blue).
 * Read-only: samples positions after simulation updates; never steers agents or villagers.
 */
import * as THREE from 'three'

const LIFT = 0.06
const MIN_STEP = 0.045
const MAX_GAP = 0.55
const MAX_SEG_VERTS = 180_000
const GROW = 24_000

function makeGlowMaterial(color, opacity = 0.92) {
  return new THREE.LineBasicMaterial({
    color,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    linewidth: 2,
  })
}

function makeLayer(color, softColor) {
  const geom = new THREE.BufferGeometry()
  const positions = new Float32Array(GROW * 3)
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geom.setDrawRange(0, 0)
  geom.computeBoundingSphere()

  const core = new THREE.LineSegments(geom, makeGlowMaterial(color, 0.95))
  core.frustumCulled = false
  core.renderOrder = 8

  const soft = new THREE.LineSegments(geom, makeGlowMaterial(softColor, 0.35))
  soft.frustumCulled = false
  soft.renderOrder = 7
  soft.scale.setScalar(1.002)

  const group = new THREE.Group()
  group.add(soft, core)
  group.visible = false

  return { group, geom, core, soft, vertCount: 0, capacity: GROW, dirty: false }
}

function ensureCapacity(layer, need) {
  if (need <= layer.capacity) return
  const next = Math.min(MAX_SEG_VERTS, Math.max(need, layer.capacity + GROW))
  const grown = new Float32Array(next * 3)
  grown.set(layer.geom.getAttribute('position').array.subarray(0, layer.vertCount * 3))
  layer.geom.setAttribute('position', new THREE.BufferAttribute(grown, 3))
  layer.capacity = next
}

function pushSegment(layer, ax, ay, az, bx, by, bz) {
  if (layer.vertCount + 2 > MAX_SEG_VERTS) return
  ensureCapacity(layer, layer.vertCount + 2)
  const arr = layer.geom.getAttribute('position').array
  const i = layer.vertCount * 3
  arr[i] = ax
  arr[i + 1] = ay
  arr[i + 2] = az
  arr[i + 3] = bx
  arr[i + 4] = by
  arr[i + 5] = bz
  layer.vertCount += 2
  layer.dirty = true
}

function flush(layer) {
  if (!layer.dirty) return
  const attr = layer.geom.getAttribute('position')
  attr.needsUpdate = true
  layer.geom.setDrawRange(0, layer.vertCount)
  layer.geom.computeBoundingSphere()
  layer.dirty = false
}

function liftPoint(out, x, y, z) {
  const len = Math.hypot(x, y, z) || 1
  const s = (len + LIFT) / len
  out.set(x * s, y * s, z * s)
  return out
}

export function createPlanetTrails() {
  const root = new THREE.Group()
  root.name = 'planet-trails'

  const agentLayer = makeLayer(0xff3b3b, 0xff7070)
  const villagerLayer = makeLayer(0x3b8cff, 0x7ab0ff)
  root.add(agentLayer.group, villagerLayer.group)

  /** @type {Map<string, THREE.Vector3>} */
  const lastByKey = new Map()
  const scratch = new THREE.Vector3()
  const prev = new THREE.Vector3()
  let lastClearAt = 0

  const clear = () => {
    agentLayer.vertCount = 0
    villagerLayer.vertCount = 0
    agentLayer.geom.setDrawRange(0, 0)
    villagerLayer.geom.setDrawRange(0, 0)
    agentLayer.dirty = false
    villagerLayer.dirty = false
    lastByKey.clear()
  }

  const sampleRoot = (layer, prefix, sourceRoot, enabled) => {
    if (!enabled || !sourceRoot) return
    for (const child of sourceRoot.children) {
      if (!child?.visible) continue
      const id = child.name || child.uuid
      const key = `${prefix}:${id}`
      liftPoint(scratch, child.position.x, child.position.y, child.position.z)
      const last = lastByKey.get(key)
      if (!last) {
        lastByKey.set(key, scratch.clone())
        continue
      }
      const dist = last.distanceTo(scratch)
      if (dist < MIN_STEP) continue
      if (dist > MAX_GAP) {
        last.copy(scratch)
        continue
      }
      prev.copy(last)
      pushSegment(layer, prev.x, prev.y, prev.z, scratch.x, scratch.y, scratch.z)
      last.copy(scratch)
    }
  }

  const update = (params, agentRoot, villagerRoot) => {
    const debug = params?.debug ?? {}
    const clearAt = Number(debug.clearTrailsAt) || 0
    if (clearAt > 0 && clearAt !== lastClearAt) {
      lastClearAt = clearAt
      clear()
    }

    const agentsOn = debug.agentTrails === true
    const villagersOn = debug.villagerTrails === true

    if (agentsOn) sampleRoot(agentLayer, 'a', agentRoot, true)
    if (villagersOn) sampleRoot(villagerLayer, 'v', villagerRoot, true)

    flush(agentLayer)
    flush(villagerLayer)

    agentLayer.group.visible = agentsOn && agentLayer.vertCount > 0
    villagerLayer.group.visible = villagersOn && villagerLayer.vertCount > 0
    // Keep empty layers hidden but still allow "on" with no movement yet.
    if (agentsOn && agentLayer.vertCount === 0) agentLayer.group.visible = false
    if (villagersOn && villagerLayer.vertCount === 0) villagerLayer.group.visible = false
  }

  const dispose = () => {
    clear()
    agentLayer.geom.dispose()
    agentLayer.core.material.dispose()
    agentLayer.soft.material.dispose()
    villagerLayer.geom.dispose()
    villagerLayer.core.material.dispose()
    villagerLayer.soft.material.dispose()
  }

  return { root, update, clear, dispose }
}
