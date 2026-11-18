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
const BASE = import.meta.env.BASE_URL

export const HOUSE_MODEL_URLS = {
  land: `${BASE}models/houses/land-house.glb`,
  water: `${BASE}models/houses/water-house.glb`,
  mountain: `${BASE}models/houses/mountain-house.glb`,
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
  }
}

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
    // Let a later town try again if everything failed (for example, a dropped connection).
    if (!Object.keys(models).length) pending = null
    return { models, failed }
  })
  return pending
}
