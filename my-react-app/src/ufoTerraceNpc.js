import * as THREE from 'three'
import { appearanceFromId, makeFigure, VILLAGER_HEIGHT } from './planetVillagers.js'
import { getCachedHouseModels, terraceStandLocal } from './houseModels.js'

/**
 * Permanent environmental villager on the terrace/deck of the house nearest the UFO.
 * Not part of household population, patrol, or resource collection.
 *
 * Feet sit on the measured wooden/stone terrace top from the house GLB (no house edits).
 */

export const UFO_TERRACE_LINE = 'Why is there ALWAYS a UFO above my house?!'

/** Fallback stands if models are not loaded yet (model units, scale 1). */
const FALLBACK_STAND = {
  mountain: { x: 0.48, y: 0.45, z: 0.42 },
  water: { x: 0.42, y: 1.27, z: 1.0 },
  land: { x: 0.28, y: 0.09, z: 0.65 },
  legacy: { x: 0.28, y: 0.02, z: 0.55 },
}

const NPC_ID = 'ufo-terrace-neighbor'
const NEAR_DIST = 15
const BUBBLE_MARGIN = 12
/** Tiny lift so soles sit on the top face instead of z-fighting into the boards. */
const FOOT_EPS = 0.004

const tmpUp = new THREE.Vector3()
const tmpSide = new THREE.Vector3()
const tmpFwd = new THREE.Vector3()
const tmpTo = new THREE.Vector3()
const tmpPos = new THREE.Vector3()
const tmpUfo = new THREE.Vector3()
const tmpCam = new THREE.Vector3()
const tmpNdc = new THREE.Vector3()
const tmpHead = new THREE.Vector3()
const tmpElev = new THREE.Vector3()
const basis = new THREE.Matrix4()
const quat = new THREE.Quaternion()

/** House whose origin direction is closest to the UFO's radial direction. */
export function pickHouseUnderUfo(walls, ufoDir) {
  if (!walls?.length || !ufoDir || ufoDir.lengthSq() < 1e-8) return null
  let best = null
  let bestDot = -Infinity
  for (const wall of walls) {
    const up = wall.dirOrigin ?? wall.dir
    if (!up) continue
    const dot = up.dot(ufoDir)
    if (dot > bestDot) {
      bestDot = dot
      best = wall
    }
  }
  return best
}

/**
 * Resolve local stand (x,y,z) on the actual terrace walking surface for this house kind.
 * Matches house instance basis: X = dir×forward, Y = dir, Z = forward.
 */
export function resolveTerraceStand(house, sideSign) {
  const kind = house?.kind === 'legacy' || house?.model === 'legacy' ? 'legacy' : house?.kind
  const models = getCachedHouseModels()
  const model = kind && kind !== 'legacy' ? models?.[kind] : null
  if (model?.terrace) {
    const stand = terraceStandLocal(model, sideSign)
    return { ...stand, source: stand.name || 'terrace' }
  }
  const fb = FALLBACK_STAND[kind] ?? FALLBACK_STAND.land
  const sign = sideSign >= 0 ? 1 : -1
  return { x: sign * Math.abs(fb.x), y: fb.y, z: fb.z, source: 'fallback' }
}

/**
 * World position of feet on the terrace, using the same compose as house instances.
 * Local offsets are in unscaled model units; scale is applied here.
 */
export function terraceFeetWorld(house, localStand, out = new THREE.Vector3()) {
  const up = house.dirOrigin
  const forward = house.headingOrigin
  const scale = Number.isFinite(house.scale) ? house.scale : 1
  // Same basis as writeModel: side = dir × forward, then origin + scale * (x,y,z).
  tmpSide.crossVectors(up, forward)
  if (tmpSide.lengthSq() < 1e-10) tmpSide.set(1, 0, 0)
  tmpSide.normalize()

  const lx = localStand.x * scale
  const ly = (localStand.y + FOOT_EPS) * scale
  const lz = localStand.z * scale

  return out
    .copy(up)
    .multiplyScalar(house.originRadius)
    .addScaledVector(tmpSide, lx)
    .addScaledVector(forward, lz)
    .addScaledVector(up, ly)
}

function disposeFigure(group) {
  if (!group) return
  group.removeFromParent()
  for (const geo of group.userData.geos ?? []) geo.dispose()
  for (const mat of group.userData.mats ?? []) mat.dispose()
}

/**
 * Reparent head-height meshes under a pivot so idle look can tilt toward the UFO
 * without touching makeFigure / household villagers.
 */
function attachHeadPivot(group) {
  const H = group.userData.height ?? VILLAGER_HEIGHT
  const u = H / 1.95
  const headS = 0.55 * u
  const headY = 0.6 * u + 0.75 * u + headS * 0.52
  const pivot = new THREE.Group()
  pivot.name = 'head-pivot'
  pivot.position.set(0, headY, 0)
  group.add(pivot)
  const move = []
  for (const child of [...group.children]) {
    if (child === pivot) continue
    if (child.position.y >= headY - headS * 0.55) move.push(child)
  }
  for (const child of move) {
    child.position.y -= headY
    pivot.add(child)
  }
  group.userData.headPivot = pivot
  group.userData.headY = headY
  return pivot
}

function buildBubble(mount) {
  const el = document.createElement('div')
  el.className = 'cmp-bubble is-say is-terrace-npc'
  el.style.setProperty('--cmp-accent', '#5b8e9d')
  const body = document.createElement('div')
  body.className = 'cmp-body'
  const name = document.createElement('span')
  name.className = 'cmp-name'
  name.textContent = 'Neighbor'
  const text = document.createElement('span')
  text.className = 'cmp-text'
  text.textContent = UFO_TERRACE_LINE
  body.append(name, text)
  const shell = document.createElement('div')
  shell.className = 'cmp-shell'
  shell.append(body)
  const tail = document.createElement('i')
  tail.className = 'cmp-tail'
  el.append(shell, tail)
  mount.appendChild(el)
  return el
}

/**
 * @param {HTMLElement} mount — canvas mount; bubble overlays here like companionBubbles
 */
export function createUfoTerraceNpc(mount) {
  const root = new THREE.Group()
  root.name = 'ufo-terrace-npc'
  root.visible = false

  let figure = null
  let headPivot = null
  let house = null
  let phase = 0
  let disposed = false
  const bubble = buildBubble(mount)
  let bubbleW = 0
  let bubbleH = 0

  const clear = () => {
    disposeFigure(figure)
    figure = null
    headPivot = null
    house = null
    root.visible = false
    bubble.classList.remove('is-visible')
  }

  const rebuild = (walls, ufo) => {
    if (disposed) return
    clear()
    if (!ufo?.root?.visible || !ufo.dir || ufo.dir.lengthSq() < 1e-8) return
    const pick = pickHouseUnderUfo(walls, ufo.dir)
    if (!pick?.dirOrigin || !pick.headingOrigin || !Number.isFinite(pick.originRadius)) return

    house = pick
    const look = appearanceFromId(NPC_ID, '#5b8e9d', false)
    figure = makeFigure(look)
    figure.name = 'ufo-terrace-neighbor'
    // makeFigure pivots at the feet (local Y = 0) — keep that; do not offset the group.
    headPivot = attachHeadPivot(figure)
    root.add(figure)

    const up = house.dirOrigin
    const forward = house.headingOrigin
    // Prefer the terrace side that faces toward the UFO (same side basis as house instances).
    tmpSide.crossVectors(up, forward).normalize()
    tmpTo.copy(ufo.dir).addScaledVector(up, -ufo.dir.dot(up))
    const sideSign = tmpTo.dot(tmpSide) >= 0 ? 1 : -1

    const local = resolveTerraceStand(house, sideSign)
    terraceFeetWorld(house, local, tmpPos)
    figure.position.copy(tmpPos)
    figure.userData.terraceStand = local

    // Initial face toward UFO (refined every frame in update).
    tmpTo.copy(ufo.root.position).sub(figure.position)
    tmpTo.addScaledVector(up, -tmpTo.dot(up))
    if (tmpTo.lengthSq() < 1e-8) tmpTo.copy(forward)
    else tmpTo.normalize()
    tmpSide.crossVectors(up, tmpTo).normalize()
    basis.makeBasis(tmpSide, up, tmpTo)
    figure.quaternion.setFromRotationMatrix(basis)

    root.visible = true
    bubbleW = bubble.offsetWidth
    bubbleH = bubble.offsetHeight
  }

  const update = (dt, { camera, width, height, ufo, shown = true }) => {
    if (disposed || !figure || !house) {
      bubble.classList.remove('is-visible')
      return
    }
    if (!shown || !ufo?.root?.visible) {
      root.visible = false
      bubble.classList.remove('is-visible')
      return
    }
    root.visible = true
    phase += dt

    // Keep feet locked to the terrace (orientation/spin of planet carries both house + NPC).
    const local = figure.userData.terraceStand
    if (local) {
      terraceFeetWorld(house, local, tmpPos)
      figure.position.copy(tmpPos)
    }

    tmpUp.copy(house.dirOrigin)
    tmpUfo.copy(ufo.root.position)
    tmpTo.copy(tmpUfo).sub(figure.position)
    tmpTo.addScaledVector(tmpUp, -tmpTo.dot(tmpUp))
    if (tmpTo.lengthSq() > 1e-8) {
      tmpFwd.copy(tmpTo).normalize()
      tmpSide.crossVectors(tmpUp, tmpFwd).normalize()
      basis.makeBasis(tmpSide, tmpUp, tmpFwd)
      quat.setFromRotationMatrix(basis)
      figure.quaternion.slerp(quat, 1 - Math.exp(-dt * 3.2))
    }

    // Look up at the saucer + subtle idle sway.
    tmpElev.copy(tmpUfo).sub(figure.position)
    const elevLen = tmpElev.length()
    const flat = elevLen > 1e-4 ? Math.asin(THREE.MathUtils.clamp(tmpElev.dot(tmpUp) / elevLen, -1, 1)) : 0.4
    const basePitch = -THREE.MathUtils.clamp(flat * 0.55, 0.08, 0.55)
    if (headPivot) {
      headPivot.rotation.x = basePitch + Math.sin(phase * 1.1) * 0.045
      headPivot.rotation.y = Math.sin(phase * 0.65) * 0.09
      headPivot.rotation.z = Math.sin(phase * 0.4) * 0.02
    }
    const limbs = figure.userData.limbs
    if (limbs) {
      const swing = Math.sin(phase * 1.4) * 0.03
      limbs.leftArm.rotation.x = -0.15 + swing
      limbs.rightArm.rotation.x = -0.12 - swing
      limbs.leftLeg.rotation.x = 0
      limbs.rightLeg.rotation.x = 0
    }

    if (!shown || width < 1 || height < 1) {
      bubble.classList.remove('is-visible')
      return
    }
    figure.updateMatrixWorld(true)
    const headY = figure.userData.headY ?? VILLAGER_HEIGHT * 0.92
    tmpHead.set(0, headY + 0.06, 0)
    figure.localToWorld(tmpHead)
    camera.getWorldPosition(tmpCam)
    const dist = tmpCam.distanceTo(tmpHead)
    tmpNdc.copy(tmpHead).project(camera)
    const x = (tmpNdc.x * 0.5 + 0.5) * width
    const y = (-tmpNdc.y * 0.5 + 0.5) * height
    const inFront = tmpNdc.z > -1 && tmpNdc.z < 1
    const onScreen =
      inFront &&
      x > BUBBLE_MARGIN - bubbleW / 2 &&
      x < width - BUBBLE_MARGIN + bubbleW / 2 &&
      y > bubbleH + BUBBLE_MARGIN &&
      y < height + 40
    const near = dist < NEAR_DIST
    const visible = near && onScreen
    if (visible) {
      if (!bubbleW || !bubbleH) {
        bubbleW = bubble.offsetWidth
        bubbleH = bubble.offsetHeight
      }
      const left = Math.round(x - bubbleW / 2)
      const top = Math.round(y - bubbleH - 14)
      bubble.style.transform = `translate3d(${left}px, ${top}px, 0)`
    }
    bubble.classList.toggle('is-visible', visible)
  }

  const dispose = () => {
    disposed = true
    clear()
    bubble.remove()
  }

  return {
    root,
    rebuild,
    update,
    dispose,
    getHouse: () => house,
    getFigure: () => figure,
  }
}
