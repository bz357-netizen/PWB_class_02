import * as THREE from 'three'
import { PLANET_RADIUS } from './planet.js'
import { capsuleRadius, createWalker } from './planetWalker.js'
import { dayPhase, manhattanEnv } from './manhattanEnv.js'

/**
 * Household-centric villagers.
 *
 * Hard rules:
 * - Villagers exist only as residents of already-generated houses (`town.walls`).
 * - Never place free-roaming populations on empty terrain.
 * - Never generate extra houses for overflow or births.
 * - A villager's homeHouseId is permanent for their lifetime in this town generation.
 *
 * Companions (Scout / Lumi / Otto / Bao) stay in `planetAgent.js` — this module is separate.
 */

/** People-per-house by building kind. Unreachable doorsteps cannot host walkers. */
const CAPACITY_BY_KIND = {
  land: 4,
  mountain: 3,
  water: 0,
  legacy: 4,
}

/** Performance ceiling across the whole planet. Overflow never creates houses. */
export const MAX_VILLAGERS = 120

/**
 * Door openings measured from actual house geometry (model units at scale 1):
 * - land-house.glb Architecture door panel: 0.24 W × 0.46 H (y 0.19→0.65)
 * - mountain-house.glb door panel: 0.22 W × 0.43 H (y 0.565→0.995)
 * - water-house.glb door-like panel: ~0.22 W × 0.45 H
 * - legacy placeholder door in planetTown makeGeometries: BoxGeometry(0.22, 0.42)
 * Land scale range is [0.92, 1.08], so world door height is ~0.42–0.50.
 */
export const HOUSE_DOOR = { width: 0.24, height: 0.46 }
/** Adult standing height — shorter than the door with clearance to pass through. */
export const VILLAGER_HEIGHT = 0.36
/** Child standing height (~70% of adult). */
export const VILLAGER_CHILD_HEIGHT = 0.25

const ACTIVITIES = ['work', 'explore', 'collect']
const PALETTE = ['#c47a1a', '#5b8e9d', '#6d9f71', '#e07a5f', '#8c7aa9', '#d4a017', '#4f6f8c']
const SKIN_TONES = ['#e8c4a0', '#d4a574', '#c68642', '#f1d0b0', '#a8724a']
const HAIR_COLORS = ['#2b1d14', '#5a3a1e', '#8b6914', '#3d2b1f', '#1a1a1a', '#6b4423', '#c4a35a']
const ACCENT_COLORS = ['#c45c4a', '#4a7c59', '#3d5a80', '#b08968', '#7b5ea7', '#d4a017']
const FIRST = [
  'Ada', 'Bo', 'Cira', 'Dal', 'Eun', 'Fay', 'Gio', 'Hana', 'Ivo', 'Jia',
  'Kai', 'Lia', 'Mao', 'Ned', 'Ora', 'Pim', 'Quin', 'Rae', 'Sol', 'Tea',
  'Una', 'Val', 'Wen', 'Xo', 'Yara', 'Zed',
]

const tmpGoal = new THREE.Vector3()
const tmpSide = new THREE.Vector3()
const arc = (a, b) => Math.acos(Math.min(1, Math.max(-1, a.dot(b)))) * PLANET_RADIUS

function mulberry(seed) {
  let a = (seed >>> 0) || 1
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function pickName(rng, used) {
  for (let i = 0; i < 40; i++) {
    const name = FIRST[Math.floor(rng() * FIRST.length)]
    if (!used.has(name)) {
      used.add(name)
      return name
    }
  }
  const fallback = `${FIRST[Math.floor(rng() * FIRST.length)]}-${Math.floor(rng() * 90 + 10)}`
  used.add(fallback)
  return fallback
}

/** Occupancy capacity for an existing house. Zero means no residents may live there. */
export function householdCapacity(wall) {
  if (!wall?.entrance || wall.reachable === false) return 0
  const base = CAPACITY_BY_KIND[wall.kind] ?? CAPACITY_BY_KIND.legacy
  if (base <= 0) return 0
  const scale = Number.isFinite(wall.scale) ? wall.scale : 1
  return Math.max(1, Math.min(6, Math.round(base * (0.9 + scale * 0.12))))
}

function homeAt(wall) {
  if (wall.entrance) return wall.entrance.clone()
  return wall.dir
    .clone()
    .addScaledVector(wall.forward, -(wall.halfZ + 0.55) / PLANET_RADIUS)
    .normalize()
}

/** Stable 0..1 hash from a string id — appearance stays fixed for a villager lifetime. */
export function hash01(str, salt = 0) {
  let h = (salt * 374761393 + 1) >>> 0
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 0x9e3779b1) >>> 0
  }
  h ^= h >>> 16
  h = Math.imul(h, 0x85ebca6b) >>> 0
  h ^= h >>> 13
  return (h >>> 0) / 4294967296
}

function pick(list, t) {
  return list[Math.min(list.length - 1, Math.floor(t * list.length))]
}

const PERSONALITIES = [
  'Cheerful',
  'Stoic',
  'Curious',
  'Gentle',
  'Bold',
  'Thoughtful',
  'Playful',
  'Quiet',
  'Warm',
  'Practical',
]
const ADULT_JOBS = [
  'Farmer',
  'Baker',
  'Crafter',
  'Keeper',
  'Miller',
  'Gatherer',
  'Builder',
  'Trader',
  'Gardener',
  'Fisher',
]
const CHILD_JOBS = ['Learner', 'Helper', 'Explorer', 'Apprentice']
const ACCESSORY_LABELS = ['None', 'Hat', 'Scarf', 'Satchel', 'Tool belt']
const HAIR_STYLE_LABELS_F = ['Short crop', 'Long bob', 'Twin tails', 'Wavy fall']
const HAIR_STYLE_LABELS_M = ['Short crop', 'Full top', 'Side sweeps']

/**
 * Stable profile fields derived from the same id hash as appearance.
 * Does not invent new villagers — only labels for an existing record.
 */
export function profileFromId(id, role = 'adult') {
  const child = role === 'child'
  const personality = pick(PERSONALITIES, hash01(id, 11))
  const occupation = child
    ? pick(CHILD_JOBS, hash01(id, 12))
    : pick(ADULT_JOBS, hash01(id, 12))
  const age = child
    ? 4 + Math.floor(hash01(id, 13) * 9)
    : 18 + Math.floor(hash01(id, 13) * 48)
  return { personality, occupation, age }
}

/**
 * Procedural look from villager id (and optional clothing seed color).
 * Gender / hair / accessories are visual only — household roles stay adult/child.
 */
export function appearanceFromId(id, clothingColor, child = false) {
  const female = hash01(id, 1) < 0.5
  const skin = pick(SKIN_TONES, hash01(id, 2))
  const hair = pick(HAIR_COLORS, hash01(id, 3))
  const accent = pick(ACCENT_COLORS, hash01(id, 4))
  const clothes = clothingColor ?? pick(PALETTE, hash01(id, 5))
  const hairStyle = Math.floor(hash01(id, 6) * (female ? 4 : 3))
  const accessory = Math.floor(hash01(id, 7) * (child ? 3 : 5))
  return { female, skin, hair, accent, clothes, hairStyle, accessory, child }
}

export function clothingLabel(look) {
  if (!look) return '—'
  const hairStyles = look.female ? HAIR_STYLE_LABELS_F : HAIR_STYLE_LABELS_M
  const hair = hairStyles[look.hairStyle] ?? hairStyles[0]
  const accessory = ACCESSORY_LABELS[look.accessory] ?? ACCESSORY_LABELS[0]
  return `${look.clothes} tunic · ${hair} · ${accessory === 'None' ? 'no accessory' : accessory}`
}

export function activityLabel(state, activity, lastAction = null) {
  if (state === 'home') return 'At home'
  if (state === 'returning') return 'Returning home'
  if (state === 'away') {
    if (lastAction === 'chop') return 'Chopping trees'
    if (lastAction === 'mine') return 'Mining'
    if (lastAction === 'gather') return 'Gathering'
    if (lastAction === 'plant' || lastAction === 'till' || lastAction === 'tend') return 'Farming'
    if (lastAction === 'harvest') return 'Harvesting crops'
    if (activity === 'work') return 'Working nearby'
    if (activity === 'collect') return 'Collecting'
    if (activity === 'explore') return 'Exploring'
    return activity ? `Away · ${activity}` : 'Away'
  }
  return state || '—'
}

function emptyInventory() {
  return { wood: 0, stone: 0, ore: 0, crops: 0, forage: 0 }
}

function boxMesh(w, h, d, mat, x, y, z, pivot = 'center') {
  const geo = new THREE.BoxGeometry(w, h, d)
  // Pivot at top so walk swing rotates from hip / shoulder, not mid-limb.
  if (pivot === 'top') geo.translate(0, -h * 0.5, 0)
  const mesh = new THREE.Mesh(geo, mat)
  mesh.position.set(x, y, z)
  mesh.castShadow = true
  mesh.receiveShadow = false
  return mesh
}

/**
 * Minecraft-style low-poly villager from boxes only.
 * Local Y = 0 at the feet (walker.place puts the group origin on the terrain).
 * Adult height matches VILLAGER_HEIGHT so figures clear measured house doors.
 */
export function makeFigure(look) {
  const group = new THREE.Group()
  const H = look.child ? VILLAGER_CHILD_HEIGHT : VILLAGER_HEIGHT
  // Unit proportions inspired by Minecraft villagers, then scaled to standing height H.
  const u = H / 1.95
  const legH = 0.6 * u
  const bodyH = 0.75 * u
  const headS = 0.55 * u
  const bodyW = 0.5 * u
  const bodyD = 0.35 * u
  const armW = 0.2 * u
  const armH = 0.65 * u
  const legW = 0.2 * u
  const legD = 0.22 * u

  const clothesMat = new THREE.MeshStandardMaterial({ color: look.clothes, roughness: 0.78, metalness: 0.04 })
  const skinMat = new THREE.MeshStandardMaterial({ color: look.skin, roughness: 0.88, metalness: 0 })
  const hairMat = new THREE.MeshStandardMaterial({ color: look.hair, roughness: 0.9, metalness: 0 })
  const accentMat = new THREE.MeshStandardMaterial({ color: look.accent, roughness: 0.75, metalness: 0.05 })
  const pantsMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(look.clothes).offsetHSL(0, -0.05, -0.18),
    roughness: 0.85,
    metalness: 0.02,
  })
  const faceMat = new THREE.MeshStandardMaterial({ color: '#2a221c', roughness: 1, metalness: 0 })
  const mats = [clothesMat, skinMat, hairMat, accentMat, pantsMat, faceMat]
  const geos = []
  const add = (mesh) => {
    geos.push(mesh.geometry)
    group.add(mesh)
    return mesh
  }

  const hipY = legH
  const shoulderY = legH + bodyH - armH * 0.05
  const leftLeg = add(boxMesh(legW, legH, legD, pantsMat, -legW * 0.55, hipY, 0, 'top'))
  const rightLeg = add(boxMesh(legW, legH, legD, pantsMat, legW * 0.55, hipY, 0, 'top'))
  add(boxMesh(bodyW, bodyH, bodyD, clothesMat, 0, legH + bodyH * 0.5, 0))
  const leftArm = add(
    boxMesh(armW, armH, armW, clothesMat, -(bodyW * 0.5 + armW * 0.55), shoulderY, 0, 'top'),
  )
  const rightArm = add(
    boxMesh(armW, armH, armW, clothesMat, bodyW * 0.5 + armW * 0.55, shoulderY, 0, 'top'),
  )
  // Hands hang from arm tips (child meshes so they swing with the arm)
  const leftHand = boxMesh(armW * 0.9, armW * 0.7, armW * 0.9, skinMat, 0, -armH - armW * 0.2, 0)
  const rightHand = boxMesh(armW * 0.9, armW * 0.7, armW * 0.9, skinMat, 0, -armH - armW * 0.2, 0)
  geos.push(leftHand.geometry, rightHand.geometry)
  leftArm.add(leftHand)
  rightArm.add(rightHand)

  const headY = legH + bodyH + headS * 0.52
  add(boxMesh(headS, headS, headS, skinMat, 0, headY, 0))
  const eyeY = headY + headS * 0.08
  const eyeZ = headS * 0.52
  add(boxMesh(headS * 0.12, headS * 0.12, headS * 0.06, faceMat, -headS * 0.16, eyeY, eyeZ))
  add(boxMesh(headS * 0.12, headS * 0.12, headS * 0.06, faceMat, headS * 0.16, eyeY, eyeZ))
  add(boxMesh(headS * 0.1, headS * 0.12, headS * 0.08, skinMat, 0, headY - headS * 0.05, eyeZ))

  const hairTop = headY + headS * 0.5
  if (look.hairStyle === 0) {
    add(boxMesh(headS * 1.05, headS * 0.22, headS * 1.05, hairMat, 0, hairTop, 0))
  } else if (look.hairStyle === 1) {
    add(boxMesh(headS * 1.08, headS * 0.28, headS * 1.08, hairMat, 0, hairTop + headS * 0.02, 0))
    add(boxMesh(headS * 1.05, headS * 0.35, headS * 0.25, hairMat, 0, headY, -headS * 0.45))
  } else if (look.hairStyle === 2) {
    add(boxMesh(headS * 1.02, headS * 0.18, headS * 1.02, hairMat, 0, hairTop, 0))
    add(boxMesh(headS * 0.22, headS * 0.45, headS * 0.22, hairMat, -headS * 0.48, headY, 0))
    add(boxMesh(headS * 0.22, headS * 0.45, headS * 0.22, hairMat, headS * 0.48, headY, 0))
  } else {
    add(boxMesh(headS * 1.08, headS * 0.25, headS * 1.05, hairMat, 0, hairTop, 0))
    add(boxMesh(headS * 1.05, headS * 0.55, headS * 0.3, hairMat, 0, headY - headS * 0.05, -headS * 0.42))
    add(boxMesh(headS * 0.25, headS * 0.5, headS * 0.25, hairMat, -headS * 0.5, headY - headS * 0.05, 0))
    add(boxMesh(headS * 0.25, headS * 0.5, headS * 0.25, hairMat, headS * 0.5, headY - headS * 0.05, 0))
  }

  if (look.accessory === 1) {
    add(boxMesh(headS * 1.35, headS * 0.08, headS * 1.35, accentMat, 0, hairTop + headS * 0.06, 0))
    add(boxMesh(headS * 0.7, headS * 0.28, headS * 0.7, accentMat, 0, hairTop + headS * 0.22, 0))
  } else if (look.accessory === 2) {
    add(boxMesh(bodyW * 1.15, bodyH * 0.18, bodyD * 1.15, accentMat, 0, legH + bodyH * 0.85, 0))
  } else if (look.accessory === 3) {
    add(boxMesh(bodyW * 0.7, bodyH * 0.7, bodyD * 0.12, accentMat, 0, legH + bodyH * 0.35, bodyD * 0.55))
  } else if (look.accessory === 4) {
    add(boxMesh(armW * 1.2, armW * 1.4, armW * 0.7, accentMat, bodyW * 0.55, legH + bodyH * 0.35, bodyD * 0.35))
  }

  if (look.female && !look.child) {
    add(boxMesh(bodyW * 1.25, bodyH * 0.35, bodyD * 1.15, clothesMat, 0, legH + bodyH * 0.15, 0))
  } else if (!look.child) {
    add(boxMesh(bodyW * 1.05, bodyH * 0.1, bodyD * 1.05, accentMat, 0, legH + bodyH * 0.35, 0))
  }

  group.userData.mats = mats
  group.userData.geos = geos
  group.userData.limbs = { leftLeg, rightLeg, leftArm, rightArm }
  group.userData.height = H
  group.userData.look = look
  group.userData.phase = hash01(String(look.clothes) + look.skin, 9) * Math.PI * 2
  return group
}

/** Slight limb swing / idle bob — no skeletal animation. */
function animateFigure(group, dt, moving) {
  const limbs = group.userData.limbs
  if (!limbs) return
  const phase = (group.userData.phase = (group.userData.phase ?? 0) + dt * (moving ? 7.5 : 1.6))
  const swing = moving ? Math.sin(phase) * 0.35 : Math.sin(phase) * 0.04
  limbs.leftLeg.rotation.x = swing
  limbs.rightLeg.rotation.x = -swing
  limbs.leftArm.rotation.x = -swing * 0.85
  limbs.rightArm.rotation.x = swing * 0.85
}

function turnToward(walker, target, dt, rate) {
  tmpGoal.copy(target).addScaledVector(walker.dir, -target.dot(walker.dir))
  if (tmpGoal.lengthSq() < 1e-8) return
  tmpGoal.normalize()
  tmpSide.crossVectors(walker.forward, tmpGoal)
  const angle = Math.atan2(tmpSide.dot(walker.dir), walker.forward.dot(tmpGoal))
  const turn = Math.max(-rate * dt, Math.min(rate * dt, angle))
  walker.forward.applyAxisAngle(walker.dir, turn)
  walker.forward.addScaledVector(walker.dir, -walker.forward.dot(walker.dir)).normalize()
}

/**
 * Creates the villager simulation layer. Call `rebuild(walls)` after every town build.
 * If `walls` is empty or no house has capacity, no villagers exist.
 *
 * @param {{ onTrip?: (trip: object) => void }} [options]
 * `onTrip` receives completed movement segments for infrastructure analysis.
 */
export function createPlanetVillagers(options = {}) {
  const onTrip = typeof options.onTrip === 'function' ? options.onTrip : null
  const root = new THREE.Group()
  root.name = 'planet-villagers'
  root.visible = false

  /** @type {Map<number, object>} houseId → household */
  const households = new Map()
  /** @type {Map<string, object>} villagerId → villager */
  const byId = new Map()
  let nextId = 1
  let disposed = false
  let birthCool = 18
  let generation = 0

  const clearAll = () => {
    for (const villager of byId.values()) {
      root.remove(villager.group)
      for (const geo of villager.group.userData.geos ?? []) geo.dispose()
      for (const mat of villager.group.userData.mats ?? []) mat.dispose()
    }
    byId.clear()
    households.clear()
    nextId = 1
  }

  const createVillager = ({
    houseId,
    household,
    role,
    parentIds = [],
    partnerId = null,
    rng,
    usedNames,
    color,
  }) => {
    const id = `v${nextId++}`
    const child = role === 'child'
    const clothes = color ?? PALETTE[Math.floor(rng() * PALETTE.length)]
    const look = appearanceFromId(id, clothes, child)
    const group = makeFigure(look)
    group.name = `villager-${id}`
    const walker = createWalker()
    const at = homeAt(household.wall)
    walker.start(at, household.wall.forward)
    const profile = profileFromId(id, role)
    const villager = {
      id,
      name: pickName(rng, usedNames),
      role,
      /** Permanent home — identity of this villager for the current town generation. */
      homeHouseId: houseId,
      householdId: houseId,
      parentIds: [...parentIds],
      partnerId,
      childIds: [],
      group,
      walker,
      state: 'home',
      activity: null,
      lastAction: null,
      timer: 2 + rng() * 8,
      goal: null,
      /** Last reported trip origin (unit dir) for infrastructure logging. */
      tripFrom: null,
      tripFromKind: 'house',
      color: new THREE.Color(look.clothes).getHexString(),
      look,
      occupation: profile.occupation,
      inventory: emptyInventory(),
      workCool: 0,
    }
    root.add(group)
    byId.set(id, villager)
    household.residents.push(id)
    household.residentInfo.push({
      id,
      name: villager.name,
      role,
      parentIds: villager.parentIds,
      partnerId,
    })
    return villager
  }

  /**
   * Rebuild households from existing house instances only.
   * No houses → no villagers. Never invents new residential sites.
   */
  const rebuild = (walls, seed = 1) => {
    if (disposed) return
    clearAll()
    generation += 1
    birthCool = 12 + Math.random() * 10
    const list = Array.isArray(walls) ? walls : []
    const rng = mulberry((seed * 9973 + list.length * 131) >>> 0)
    const usedNames = new Set()
    let total = 0

    for (let houseId = 0; houseId < list.length; houseId++) {
      const wall = list[houseId]
      const capacity = householdCapacity(wall)
      const household = {
        houseId,
        capacity,
        residents: [],
        residentInfo: [],
        wall,
      }
      households.set(houseId, household)
      // Annotate the live wall record for inspect / debug — does not affect geometry or placement.
      wall.houseId = houseId
      wall.household = household

      if (capacity <= 0 || total >= MAX_VILLAGERS) continue

      // Seed a household: one adult, often a partner, rarely a child — never over capacity.
      const wantAdults = Math.min(capacity, 1 + (rng() < 0.75 ? 1 : 0))
      const colorA = PALETTE[Math.floor(rng() * PALETTE.length)]
      const adultA = createVillager({
        houseId,
        household,
        role: 'adult',
        rng,
        usedNames,
        color: colorA,
      })
      total += 1

      let adultB = null
      if (wantAdults > 1 && total < MAX_VILLAGERS) {
        adultB = createVillager({
          houseId,
          household,
          role: 'adult',
          partnerId: adultA.id,
          rng,
          usedNames,
          color: PALETTE[Math.floor(rng() * PALETTE.length)],
        })
        adultA.partnerId = adultB.id
        household.residentInfo.find((r) => r.id === adultA.id).partnerId = adultB.id
        total += 1
      }

      const free = capacity - household.residents.length
      if (free > 0 && adultB && rng() < 0.35 && total < MAX_VILLAGERS) {
        const child = createVillager({
          houseId,
          household,
          role: 'child',
          parentIds: [adultA.id, adultB.id],
          rng,
          usedNames,
        })
        adultA.childIds.push(child.id)
        adultB.childIds.push(child.id)
        total += 1
      }
    }

    root.visible = byId.size > 0
  }

  const freeSlots = (household) =>
    Math.max(0, (household?.capacity ?? 0) - (household?.residents?.length ?? 0))

  /** Birth only into an existing household with spare capacity. Never adds a house. */
  const tryBirth = (rng) => {
    if (byId.size >= MAX_VILLAGERS) return false
    const candidates = []
    for (const household of households.values()) {
      if (freeSlots(household) <= 0) continue
      const adults = household.residents
        .map((id) => byId.get(id))
        .filter((v) => v && v.role === 'adult' && v.partnerId)
      if (adults.length < 2) continue
      candidates.push(household)
    }
    if (!candidates.length) return false
    const household = candidates[Math.floor(rng() * candidates.length)]
    const parents = household.residents
      .map((id) => byId.get(id))
      .filter((v) => v && v.role === 'adult' && v.partnerId)
      .slice(0, 2)
    if (parents.length < 2) return false
    const child = createVillager({
      houseId: household.houseId,
      household,
      role: 'child',
      parentIds: parents.map((p) => p.id),
      rng,
      usedNames: new Set([...byId.values()].map((v) => v.name)),
    })
    for (const parent of parents) parent.childIds.push(child.id)
    return true
  }

  const pickWanderGoal = (home, activity, rng, villager = null, town = null, params = null, surface = null, worldMods = null) => {
    if (worldMods?.pickGoal && villager && activity !== 'explore') {
      const aimed = worldMods.pickGoal(villager, home, activity, town, params, surface, rng)
      if (aimed) return aimed
    }
    const reach =
      activity === 'work' ? 1.6 + rng() * 2.2 : activity === 'collect' ? 1.1 + rng() * 1.8 : 2.2 + rng() * 3.2
    const angle = rng() * Math.PI * 2
    tmpSide.set(0, 1, 0).cross(home)
    if (tmpSide.lengthSq() < 1e-8) tmpSide.set(1, 0, 0)
    tmpSide.normalize()
    tmpGoal.crossVectors(home, tmpSide).normalize()
    // Tangent heading on the sphere, then step `reach` world units from the doorstep.
    const heading = tmpSide
      .clone()
      .multiplyScalar(Math.cos(angle))
      .addScaledVector(tmpGoal, Math.sin(angle))
      .normalize()
    return home
      .clone()
      .multiplyScalar(Math.cos(reach / PLANET_RADIUS))
      .addScaledVector(heading, Math.sin(reach / PLANET_RADIUS))
      .normalize()
  }

  const emitTrip = (villager, to, purpose, toKind, params, surface) => {
    if (!onTrip || !villager.tripFrom || !to) return
    onTrip(
      {
        villagerId: villager.id,
        name: villager.name,
        houseId: villager.homeHouseId,
        purpose,
        from: villager.tripFrom.clone(),
        to: to.clone().normalize(),
        fromKind: villager.tripFromKind || 'house',
        toKind,
      },
      params,
      surface,
    )
    villager.tripFrom = to.clone().normalize()
    villager.tripFromKind = toKind
  }

  const setAway = (villager, activity, rng, town = null, params = null, surface = null, worldMods = null) => {
    villager.state = 'away'
    villager.activity = activity
    villager.lastAction = null
    villager.timer = activity === 'work' ? 14 + rng() * 18 : activity === 'collect' ? 8 + rng() * 12 : 10 + rng() * 16
    const household = households.get(villager.homeHouseId)
    const home = household ? homeAt(household.wall) : villager.walker.dir.clone()
    villager.goal = pickWanderGoal(home, activity, rng, villager, town, params, surface, worldMods)
    villager.tripFrom = home.clone()
    villager.tripFromKind = 'house'
  }

  const setReturn = (villager) => {
    const prevActivity = villager.activity
    villager.state = 'returning'
    villager.activity = null
    const household = households.get(villager.homeHouseId)
    villager.goal = household ? homeAt(household.wall) : villager.walker.dir.clone()
    villager.timer = 40
    if (!villager.tripFrom) {
      villager.tripFrom = villager.walker.dir.clone()
      villager.tripFromKind =
        prevActivity === 'work' ? 'workplace' : prevActivity === 'collect' ? 'resource' : 'explore'
    }
  }

  const setHome = (villager, household) => {
    villager.state = 'home'
    villager.activity = null
    villager.goal = null
    villager.timer = 4 + Math.random() * 10
    const at = homeAt(household.wall)
    villager.walker.start(at, household.wall.forward)
    villager.tripFrom = at.clone()
    villager.tripFromKind = 'house'
  }

  const update = (dt, params, surface, town, worldMods = null) => {
    if (disposed) return
    const enabled = params?.planetVillagers !== false
    const hideTown = params?.debug?.hideTown === true
    root.visible = enabled && !hideTown && byId.size > 0
    if (!enabled || hideTown || !byId.size) return

    const walls = town?.walls ?? []
    const trunks = town?.trunks ?? []
    const cars = town?.cars ?? []
    // Collision radius from adult standing height (door-scaled), not the old capsule stub.
    const collision = {
      walls,
      trunks,
      cars,
      capsuleRadius: capsuleRadius(VILLAGER_HEIGHT),
      speed: 0,
    }

    const envSnap = manhattanEnv.snapshot()
    const hour = envSnap.hour ?? params.timeOfDay ?? 12
    const phase = dayPhase(hour)
    const dayOut = phase === 'morning' || phase === 'day'
    const goHome = phase === 'evening' || phase === 'night'
    const rng = Math.random
    const simTime = worldMods?.simTime ?? 0

    birthCool -= dt
    if (birthCool <= 0) {
      birthCool = 22 + rng() * 28
      // Slow household growth only when there is free capacity in some existing house.
      if (rng() < 0.45) tryBirth(rng)
    }

    for (const villager of byId.values()) {
      const household = households.get(villager.homeHouseId)
      if (!household?.wall) {
        villager.group.visible = false
        continue
      }
      villager.group.visible = true
      villager.timer -= dt
      if (villager.workCool > 0) villager.workCool -= dt

      if (villager.state === 'home') {
        if (dayOut && villager.timer <= 0) {
          if (villager.role === 'child') {
            if (rng() < 0.55) setAway(villager, 'explore', rng, town, params, surface, worldMods)
            else villager.timer = 3 + rng() * 6
          } else {
            setAway(
              villager,
              ACTIVITIES[Math.floor(rng() * ACTIVITIES.length)],
              rng,
              town,
              params,
              surface,
              worldMods,
            )
          }
        }
        villager.walker.place(villager.group, dt, params, surface, collision)
        animateFigure(villager.group, dt, false)
        continue
      }

      if (villager.state === 'away') {
        if (goHome || villager.timer <= 0) {
          const toKind =
            villager.activity === 'work'
              ? 'workplace'
              : villager.activity === 'collect'
                ? 'resource'
                : 'explore'
          if (villager.goal) {
            emitTrip(villager, villager.walker.dir, villager.activity || 'explore', toKind, params, surface)
          }
          setReturn(villager)
        } else if (villager.goal && arc(villager.walker.dir, villager.goal) < 0.35) {
          const toKind =
            villager.activity === 'work'
              ? 'workplace'
              : villager.activity === 'collect'
                ? 'resource'
                : 'explore'
          emitTrip(villager, villager.goal, villager.activity || 'explore', toKind, params, surface)
          // Physical world interaction at the work / forage spot.
          if (worldMods?.performAction && villager.workCool <= 0) {
            const result = worldMods.performAction(
              villager,
              villager.activity,
              town,
              params,
              surface,
              simTime,
            )
            if (result?.kind) {
              villager.lastAction = result.kind
              villager.workCool = 2.2 + rng() * 1.4
              if (worldMods.getInventory) {
                villager.inventory = worldMods.getInventory(villager.id)
              }
            }
          }
          // Reached a work / forage spot — linger, then pick another nearby goal.
          villager.goal = pickWanderGoal(
            homeAt(household.wall),
            villager.activity,
            rng,
            villager,
            town,
            params,
            surface,
            worldMods,
          )
          villager.timer = Math.max(villager.timer, 3 + rng() * 5)
        } else if (
          worldMods?.performAction &&
          villager.workCool <= 0 &&
          (villager.activity === 'work' || villager.activity === 'collect') &&
          rng() < 0.02
        ) {
          // Opportunistic chop/mine/gather while walking past resources.
          const result = worldMods.performAction(
            villager,
            villager.activity,
            town,
            params,
            surface,
            simTime,
          )
          if (result?.kind) {
            villager.lastAction = result.kind
            villager.workCool = 2.2 + rng() * 1.4
            if (worldMods.getInventory) villager.inventory = worldMods.getInventory(villager.id)
          }
        }
      }

      if (villager.state === 'returning') {
        const home = homeAt(household.wall)
        villager.goal = home
        if (arc(villager.walker.dir, home) < 0.22) {
          emitTrip(villager, home, 'return', 'house', params, surface)
          setHome(villager, household)
          villager.walker.place(villager.group, dt, params, surface, collision)
          animateFigure(villager.group, dt, false)
          continue
        }
      }

      const goal = villager.goal
      if (goal) turnToward(villager.walker, goal, dt, 2.8)
      const pace = villager.role === 'child' ? 0.55 : villager.activity === 'work' ? 0.7 : 0.85
      const speed = (params.planetAgentSpeed ?? 1) * pace * 0.9
      villager.walker.step(dt, speed * dt * 1.15, params, 0.35, collision)
      villager.walker.place(villager.group, dt, params, surface, collision)
      animateFigure(villager.group, dt, true)
    }
  }

  const dispose = () => {
    disposed = true
    clearAll()
  }

  const stats = () => {
    let occupied = 0
    let capacity = 0
    for (const h of households.values()) {
      capacity += h.capacity
      if (h.residents.length) occupied += 1
    }
    return {
      households: households.size,
      occupiedHouseholds: occupied,
      capacity,
      villagers: byId.size,
      generation,
    }
  }

  const householdOf = (houseId) => households.get(houseId) ?? null
  const getById = (id) => byId.get(id) ?? null

  const serializeLook = (look) =>
    look
      ? {
          female: look.female,
          skin: look.skin,
          hair: look.hair,
          accent: look.accent,
          clothes: look.clothes,
          hairStyle: look.hairStyle,
          accessory: look.accessory,
          child: look.child,
        }
      : null

  const serializeVillager = (villager) => {
    const look = serializeLook(villager.look)
    const profile = profileFromId(villager.id, villager.role)
    const familyIds = [
      villager.partnerId,
      ...villager.parentIds,
      ...villager.childIds,
    ].filter(Boolean)
    const family = familyIds
      .map((id) => byId.get(id))
      .filter(Boolean)
      .map((member) => ({
        id: member.id,
        name: member.name,
        role: member.role,
        relation:
          member.id === villager.partnerId
            ? 'partner'
            : villager.parentIds.includes(member.id)
              ? 'parent'
              : villager.childIds.includes(member.id)
                ? 'child'
                : 'family',
      }))
    return {
      id: villager.id,
      name: villager.name,
      role: villager.role,
      homeHouseId: villager.homeHouseId,
      householdId: villager.householdId,
      partnerId: villager.partnerId,
      parentIds: [...villager.parentIds],
      childIds: [...villager.childIds],
      state: villager.state,
      activity: villager.activity,
      lastAction: villager.lastAction,
      activityLabel: activityLabel(villager.state, villager.activity, villager.lastAction),
      color: villager.color,
      look,
      gender: look?.female ? 'Female' : 'Male',
      age: profile.age,
      personality: profile.personality,
      occupation: villager.occupation || profile.occupation,
      clothing: clothingLabel(look),
      inventory: { ...(villager.inventory || emptyInventory()) },
      family,
    }
  }

  /** Full read-only snapshot for the Villagers UI — live sim entities only. */
  const getSnapshot = () => {
    const villagers = [...byId.values()].map(serializeVillager)
    const houseList = [...households.values()].map((h) => ({
      houseId: h.houseId,
      capacity: h.capacity,
      kind: h.wall?.kind ?? 'legacy',
      residents: h.residents.map((id) => {
        const live = byId.get(id)
        return live
          ? {
              id: live.id,
              name: live.name,
              role: live.role,
              partnerId: live.partnerId,
              parentIds: [...live.parentIds],
              color: live.color,
            }
          : null
      }).filter(Boolean),
    }))
    return {
      ready: true,
      live: !disposed,
      generation,
      stats: stats(),
      villagers,
      households: houseList,
      updatedAt: Date.now(),
    }
  }

  return {
    root,
    rebuild,
    update,
    dispose,
    stats,
    householdOf,
    getById,
    getSnapshot,
    /** Read-only snapshot for inspect UI. */
    listHouseholds: () =>
      [...households.values()].map((h) => ({
        houseId: h.houseId,
        capacity: h.capacity,
        residents: h.residentInfo.map((r) => ({ ...r })),
      })),
  }
}
