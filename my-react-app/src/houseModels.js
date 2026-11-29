import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

/**
 * The three GLB houses (land cottage, water stilt house, mountain cabin), loaded once per page
 * and shared by every town. Geometry and materials come straight from the files. Nothing here
 * is ever disposed while the page lives, so towns only dispose what they own (instance buffers
 * and ink materials).
 *
 * Model convention (from the files): Y up, +Z is the front/entrance, Y = 0 is the lowest point.
 */
/** Resolve a public/ asset against Vite's BASE_URL (always absolute from the site root). */
function publicAsset(path) {
  const base = import.meta.env.BASE_URL || '/'
  const root = base.endsWith('/') ? base : `${base}/`
  return `${root}${String(path).replace(/^\//, '')}`
}

export const HOUSE_MODEL_URLS = {
  land: publicAsset('models/houses/land-house.glb'),
  water: publicAsset('models/houses/water-house.glb'),
  mountain: publicAsset('models/houses/mountain-house.glb'),
}

export const HOUSE_KINDS = Object.keys(HOUSE_MODEL_URLS)

/** Parts that touch the ground start no higher than this (model units). */
const CONTACT_BAND = 0.3
/** ...and are shorter than this. Anything taller is the body of the house. */
const CONTACT_MAX_HEIGHT = 1.2
/** Parts whose top reaches this high block robots. Lower trim (a step) does not. */
const COLLIDE_MIN_TOP = 0.12

const rectOf = (box) => ({ x0: box.min.x, x1: box.max.x, z0: box.min.z, z1: box.max.z })

function unionRect(rects) {
  const out = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity }
  for (const r of rects) {
    out.x0 = Math.min(out.x0, r.x0)
    out.x1 = Math.max(out.x1, r.x1)
    out.z0 = Math.min(out.z0, r.z0)
    out.z1 = Math.max(out.z1, r.z1)
  }
  return out
}

/** Reads a loaded GLB into plain data: parts to instance, and the numbers placement needs. */
function describe(kind, gltf) {
  const scene = gltf.scene
  scene.updateMatrixWorld(true)

  const parts = []
  const whole = new THREE.Box3()
  scene.traverse((object) => {
    if (!object.isMesh) return
    object.geometry.computeBoundingBox()
    const box = object.geometry.boundingBox.clone().applyMatrix4(object.matrixWorld)
    whole.union(box)
    parts.push({
      name: object.name || `${kind}-part`,
      geometry: object.geometry,
      material: object.material,
      matrix: object.matrixWorld.clone(),
      box,
    })
  })
  if (!parts.length) throw new Error(`${kind} house has no meshes`)

  const contacts = []
  const solid = []
  let bodyBottom = Infinity
  for (const part of parts) {
    const height = part.box.max.y - part.box.min.y
    const isContact = part.box.min.y <= CONTACT_BAND && height <= CONTACT_MAX_HEIGHT
    if (isContact) contacts.push({ ...rectOf(part.box), y: part.box.min.y })
    else bodyBottom = Math.min(bodyBottom, part.box.min.y)
    if (part.box.max.y >= COLLIDE_MIN_TOP) solid.push(rectOf(part.box))
  }
  if (!Number.isFinite(bodyBottom)) bodyBottom = whole.min.y

  const size = whole.getSize(new THREE.Vector3())
  const terrace = detectTerrace(kind, parts, bodyBottom, whole)
  return {
    kind,
    legacy: false,
    parts,
    size,
    /** Everything the model covers, for terrain sampling and spacing. */
    foot: rectOf(whole),
    /** What blocks robots (low trim excluded). */
    collision: unionRect(solid),
    /** Ground-touching parts. Each is sampled so no foundation, stair, or pile floats. */
    contacts,
    /** Height of the house body above Y = 0. Ground above this height buries the entrance. */
    bodyBottom,
    height: whole.max.y,
    /** Local box that covers the whole model, for inspection highlights. */
    bounds: whole.clone(),
    /**
     * Walkable terrace / deck / entry step in model-root space (Y = feet on the wooden/stone floor).
     * Used by environmental NPCs — does not change house geometry.
     */
    terrace,
  }
}

const _tv = new THREE.Vector3()

/**
 * Sample the highest vertex Y in a horizontal band — the walking top of a deck/terrace slab.
 * Ignores roof/wall verts by requiring y within [yLo, yHi].
 * Low-poly box slabs often only have corner verts; enlarge the query to the full platform
 * and fall back to the part bounding-box top when needed.
 */
function sampleSurfaceTop(part, x0, x1, z0, z1, yLo, yHi) {
  const pos = part.geometry?.attributes?.position
  if (!pos) return part.box ? part.box.max.y : null
  let top = -Infinity
  let hits = 0
  for (let i = 0; i < pos.count; i++) {
    _tv.fromBufferAttribute(pos, i).applyMatrix4(part.matrix)
    if (_tv.x < x0 || _tv.x > x1 || _tv.z < z0 || _tv.z > z1) continue
    if (_tv.y < yLo || _tv.y > yHi) continue
    hits += 1
    if (_tv.y > top) top = _tv.y
  }
  if (hits > 0 && Number.isFinite(top)) return top
  // Corner-only boxes: any vert on the slab whose Y is in the walk band.
  const bx0 = part.box?.min.x ?? x0
  const bx1 = part.box?.max.x ?? x1
  const bz0 = part.box?.min.z ?? z0
  const bz1 = part.box?.max.z ?? z1
  top = -Infinity
  hits = 0
  for (let i = 0; i < pos.count; i++) {
    _tv.fromBufferAttribute(pos, i).applyMatrix4(part.matrix)
    if (_tv.x < bx0 - 1e-4 || _tv.x > bx1 + 1e-4 || _tv.z < bz0 - 1e-4 || _tv.z > bz1 + 1e-4) continue
    if (_tv.y < yLo || _tv.y > yHi) continue
    hits += 1
    if (_tv.y > top) top = _tv.y
  }
  if (hits > 0 && Number.isFinite(top)) return top
  return part.box ? part.box.max.y : null
}

function findPart(parts, name) {
  return parts.find((p) => p.name === name) ?? null
}

/**
 * Detect the actual terrace walking surface from mesh names + vertex tops.
 * Returns a stand pose in model units at scale 1 (feet on the floor, clear of the doorway).
 */
function detectTerrace(kind, parts, bodyBottom, whole) {
  const doorHalfW = 0.14

  if (kind === 'mountain') {
    const slab = findPart(parts, 'Upper_stone_terrace')
    if (slab) {
      const box = slab.box
      // Side of stairs (|x| < 0.275) so the doorway path stays clear.
      const x = THREE.MathUtils.clamp(box.max.x * 0.78, doorHalfW + 0.22, box.max.x - 0.06)
      const z = THREE.MathUtils.clamp(box.max.z * 0.72, box.min.z + 0.08, box.max.z - 0.06)
      const yLo = box.min.y - 0.02
      const yHi = box.max.y + 0.04
      const top =
        sampleSurfaceTop(slab, x - 0.08, x + 0.08, z - 0.08, z + 0.08, yLo, yHi) ?? box.max.y
      return {
        name: slab.name,
        x0: box.min.x,
        x1: box.max.x,
        z0: box.min.z,
        z1: box.max.z,
        y: top,
        standX: x,
        standZ: z,
        doorHalfW,
      }
    }
  }

  if (kind === 'land') {
    const step = findPart(parts, 'Entry_step')
    if (step) {
      const box = step.box
      // Stay ON the wooden step — previous stand x=0.48 was outside ±0.36 and floated.
      const x = THREE.MathUtils.clamp(box.max.x - 0.06, doorHalfW + 0.1, box.max.x - 0.04)
      const z = THREE.MathUtils.clamp((box.min.z + box.max.z) * 0.5 + 0.08, box.min.z + 0.06, box.max.z - 0.06)
      const top =
        sampleSurfaceTop(step, x - 0.06, x + 0.06, z - 0.06, z + 0.06, box.min.y - 0.02, box.max.y + 0.04) ??
        box.max.y
      return {
        name: step.name,
        x0: box.min.x,
        x1: box.max.x,
        z0: box.min.z,
        z1: box.max.z,
        y: top,
        standX: x,
        standZ: z,
        doorHalfW,
      }
    }
  }

  if (kind === 'water') {
    const arch = findPart(parts, 'Architecture')
    if (arch) {
      // Front wooden deck past the piles (z beyond ~0.6). Floor top verts cluster ~1.27.
      const z0 = 0.72
      const z1 = Math.min(arch.box.max.z - 0.08, 1.22)
      const x1 = Math.min(arch.box.max.x - 0.1, 0.55)
      const x = THREE.MathUtils.clamp(x1 * 0.85, doorHalfW + 0.2, x1)
      const z = THREE.MathUtils.clamp((z0 + z1) * 0.55, z0, z1)
      const yLo = bodyBottom - 0.02
      const yHi = bodyBottom + 0.22
      const top =
        sampleSurfaceTop(arch, x - 0.1, x + 0.1, z - 0.12, z + 0.12, yLo, yHi) ??
        sampleSurfaceTop(arch, -0.5, 0.5, z0, z1, yLo, yHi) ??
        bodyBottom + 0.12
      return {
        name: 'water-deck',
        x0: -x1,
        x1,
        z0,
        z1,
        y: top,
        standX: x,
        standZ: z,
        doorHalfW,
      }
    }
  }

  // Fallback: low platform near the front of the footprint, not the roof.
  const y = Number.isFinite(bodyBottom) ? bodyBottom : 0.02
  const x1 = Math.max(0.2, Math.min(Math.abs(whole.max.x), Math.abs(whole.min.x)) * 0.7)
  return {
    name: 'fallback',
    x0: -x1,
    x1,
    z0: whole.min.z * 0.2,
    z1: whole.max.z * 0.85,
    y,
    standX: x1 * 0.7,
    standZ: Math.max(0.2, whole.max.z * 0.55),
    doorHalfW,
  }
}

/**
 * Local stand pose (model units, scale 1) with feet on the terrace top.
 * `sideSign` picks left/right of the door (±1).
 */
export function terraceStandLocal(model, sideSign = 1) {
  const sign = sideSign >= 0 ? 1 : -1
  if (!model?.terrace) {
    return { x: sign * 0.35, y: 0.02, z: 0.55 }
  }
  const t = model.terrace
  const x = sign * Math.abs(t.standX)
  // Keep clear of the doorway corridor.
  const minX = (t.doorHalfW ?? 0.14) + 0.12
  const clampedX = Math.abs(x) < minX ? sign * minX : x
  // Stay inside the measured platform.
  const insideX = THREE.MathUtils.clamp(clampedX, t.x0 + 0.04, t.x1 - 0.04)
  const insideZ = THREE.MathUtils.clamp(t.standZ, t.z0 + 0.04, t.z1 - 0.04)
  return { x: insideX, y: t.y, z: insideZ, name: t.name }
}

let cachedModels = null
let pending = null

/**
 * Resolves `{ models, failed }`. `models` holds each house that loaded. `failed` lists the ones
 * that did not, with the URL and a short message, so callers can say exactly what is missing.
 */
export function loadHouseModels() {
  if (pending) return pending
  const loader = new GLTFLoader()
  pending = Promise.all(
    HOUSE_KINDS.map(async (kind) => {
      const url = HOUSE_MODEL_URLS[kind]
      try {
        const gltf = await loader.loadAsync(url)
        return { kind, model: describe(kind, gltf) }
      } catch (error) {
        console.error(`House model failed to load: ${url}`, error)
        return { kind, url, error: error?.message ?? 'unknown error' }
      }
    }),
  ).then((results) => {
    const models = {}
    const failed = []
    for (const item of results) {
      if (item.model) models[item.kind] = item.model
      else failed.push({ kind: item.kind, url: item.url, error: item.error })
    }
    cachedModels = models
    // Let a later town try again if everything failed (for example, a dropped connection).
    if (!Object.keys(models).length) {
      pending = null
      cachedModels = null
    }
    return { models, failed }
  })
  return pending
}

/** Already-loaded house models, or null while loading / after total failure. */
export function getCachedHouseModels() {
  return cachedModels
}
