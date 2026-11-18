import * as THREE from 'three'
import { PLANET_RADIUS } from './planet.js'
import { dayPhase, needsShelter } from './manhattanEnv.js'

/**
 * Per-robot environment behaviour helpers.
 *
 * Modes
 *   explore      — normal independent roaming
 *   seekShelter  — walk toward a reachable covered doorstep
 *   sheltering   — idle / chat beside that doorstep
 *   seekRest     — walk toward a quiet resting spot for the night
 *   resting      — quiet idle (no Death / collapse clip)
 *   exposed      — no reachable shelter; wait honestly in the open
 *
 * Priorities (highest first)
 *   1. User conversation (temporary wake)
 *   2. Storm / rain shelter
 *   3. Night rest
 *   4. Morning wake
 *   5. Clear / snow / wind exploration modifiers
 */

/** Personality-specific reaction delays so the four do not move in lockstep. */
export const ENV_PERSONALITY = {
  scout: {
    shelterDelay: [2.8, 6.5],
    restDelay: [8, 16],
    wakeDelay: [1.2, 3.5],
    clearDelay: [1.5, 4],
    snowChance: 0.35,
    windChance: 0.4,
    restClip: 'Idle',
    shelterClip: 'Idle',
  },
  nova: {
    shelterDelay: [3.5, 7.5],
    restDelay: [5, 12],
    wakeDelay: [2, 5],
    clearDelay: [2, 5],
    snowChance: 0.55,
    windChance: 0.3,
    restClip: 'Idle',
    shelterClip: 'Sitting',
  },
  atlas: {
    shelterDelay: [1.2, 3.2],
    restDelay: [4, 9],
    wakeDelay: [0.8, 2.2],
    clearDelay: [1, 2.5],
    snowChance: 0.25,
    windChance: 0.45,
    restClip: 'Sitting',
    shelterClip: 'Idle',
  },
  ember: {
    shelterDelay: [0.8, 2.4],
    restDelay: [2.5, 6],
    wakeDelay: [2.5, 6],
    clearDelay: [2, 4.5],
    snowChance: 0.4,
    windChance: 0.55,
    restClip: 'Sitting',
    shelterClip: 'Sitting',
  },
}

const between = ([lo, hi]) => lo + Math.random() * (hi - lo)
const tmpSide = new THREE.Vector3()
const tmpFwd = new THREE.Vector3()
const tmpSlot = new THREE.Vector3()

export function createEnvState(id) {
  const personality = ENV_PERSONALITY[id] ?? ENV_PERSONALITY.scout
  return {
    id,
    mode: 'explore',
    target: null,
    shelterKey: null,
    slot: 0,
    since: 0,
    delayUntil: 0,
    reactAt: between([6, 14]),
    wakeHold: 0,
    announced: null,
    arrived: false,
    personality,
  }
}

/** Covered, walkable doorsteps only. Water houses are never shelters for ground robots. */
export function listShelters(walls) {
  if (!walls?.length) return []
  return walls.filter((wall) => wall.shelter === true || (wall.reachable !== false && wall.kind !== 'water'))
}

/**
 * Picks a nearby shelter and a unique offset around its entrance so robots do
 * not stack on the same spot. Returns null when nothing reachable exists.
 */
export function assignShelter(walls, fromDir, claimed, preferKey) {
  const shelters = listShelters(walls)
  if (!shelters.length) return null
  let pool = shelters
  if (preferKey) {
    const keep = shelters.find((wall) => shelterKey(wall) === preferKey)
    if (keep) pool = [keep]
  }
  let best = null
  let bestScore = -Infinity
  for (const wall of pool) {
    const key = shelterKey(wall)
    const used = claimed.get(key) ?? 0
    const near = fromDir.dot(wall.entrance ?? wall.dir)
    const score = near * 4 - used * 0.35
    if (score > bestScore) {
      bestScore = score
      best = wall
    }
  }
  if (!best) return null
  const key = shelterKey(best)
  const slot = claimed.get(key) ?? 0
  claimed.set(key, slot + 1)
  return {
    wall: best,
    key,
    slot,
    target: slotAround(best, slot),
  }
}

function shelterKey(wall) {
  const d = wall.dir
  return `${d.x.toFixed(3)},${d.y.toFixed(3)},${d.z.toFixed(3)}`
}

/** Offset around a doorstep. Slot 0 is the entrance; later slots fan left/right. */
function slotAround(wall, slot) {
  const entrance = wall.entrance ?? wall.dir
  const forward = wall.forward
  tmpSide.crossVectors(entrance, forward).normalize()
  if (tmpSide.lengthSq() < 1e-6) tmpSide.set(0, 1, 0).cross(entrance).normalize()
  tmpFwd.copy(forward).addScaledVector(entrance, -forward.dot(entrance)).normalize()
  const sideSign = slot === 0 ? 0 : slot % 2 === 1 ? 1 : -1
  const sideStep = Math.ceil(slot / 2) * 0.42
  const back = 0.15 + (slot > 0 ? 0.08 : 0)
  return tmpSlot
    .copy(entrance)
    .addScaledVector(tmpSide, (sideSign * sideStep) / PLANET_RADIUS)
    .addScaledVector(tmpFwd, -back / PLANET_RADIUS)
    .normalize()
    .clone()
}

export function arcDistance(a, b) {
  return Math.acos(Math.min(1, Math.max(-1, a.dot(b)))) * PLANET_RADIUS
}

/** Speed multipliers from weather, wind, and time of day. */
export function envSpeedMul(env, personalityId) {
  let mul = 1
  if (env.weather === 'snow') mul *= 0.55
  if (env.weather === 'storm') mul *= 0.7
  if (env.windy) mul *= 0.72
  if (env.phase === 'evening') mul *= 0.78
  if (env.phase === 'morning') mul *= 0.9
  if (personalityId === 'scout' && env.weather === 'snow') mul *= 1.08
  if (personalityId === 'ember') mul *= 0.92
  return mul
}

/**
 * Decides the next mode. Returns null when the current mode should continue.
 * `talking` temporarily wakes a resting robot without clearing its destination.
 */
export function nextEnvMode(state, env, walls, fromDir, claimed, clock, talking) {
  const p = state.personality
  if (talking) {
    if (state.mode === 'resting' || state.mode === 'sheltering') state.wakeHold = Math.max(state.wakeHold, 4)
    return null
  }

  const shelter = needsShelter(env.weather)
  const night = env.phase === 'night'
  const morning = env.phase === 'morning'
  const clearish = !shelter && (env.weather === 'clear' || env.weather === 'overcast' || env.weather === 'fog' || env.weather === 'snow')

  // Morning / clear always wins over an unfinished seek, so weather changes during a
  // conversation or a long walk never leave a robot permanently hunting for rain cover.
  if ((morning || clearish) && (state.mode === 'resting' || state.mode === 'sheltering' || state.mode === 'exposed' || state.mode === 'seekShelter' || state.mode === 'seekRest')) {
    if (state.wakeHold > 0 && (state.mode === 'resting' || state.mode === 'sheltering')) return null
    if (clock < state.delayUntil && (state.mode === 'resting' || state.mode === 'sheltering' || state.mode === 'exposed')) return null
    if (state.mode === 'resting' || state.mode === 'sheltering' || state.mode === 'exposed') {
      state.delayUntil = clock + between(morning ? p.wakeDelay : p.clearDelay)
    }
    return { mode: 'explore', target: null, shelterKey: null, slot: 0 }
  }

  // Rain / storm: seek or hold shelter.
  if (shelter) {
    if (state.wakeHold > 0 && (state.mode === 'sheltering' || state.mode === 'exposed')) return null
    if (state.mode === 'sheltering' || state.mode === 'exposed') return null
    if (state.mode === 'seekShelter') {
      const dist = state.target ? arcDistance(fromDir, state.target) : Infinity
      if (state.target && dist < 0.9) {
        return { mode: 'sheltering', target: state.target, shelterKey: state.shelterKey, slot: state.slot }
      }
      // Give up on an unreachable door after a short try. Do not claim to be sheltered.
      if (clock - state.since > 16) {
        if (state.target && dist < 2.2) {
          return { mode: 'sheltering', target: state.target, shelterKey: state.shelterKey, slot: state.slot }
        }
        return { mode: 'exposed', target: fromDir.clone(), shelterKey: null, slot: 0 }
      }
      return null
    }
    if (clock < state.delayUntil) return null
    const pick = assignShelter(walls, fromDir, claimed, state.shelterKey)
    if (!pick) {
      state.delayUntil = clock + between(p.shelterDelay)
      return { mode: 'exposed', target: fromDir.clone(), shelterKey: null, slot: 0 }
    }
    return { mode: 'seekShelter', target: pick.target, shelterKey: pick.key, slot: pick.slot }
  }

  // Night rest once the rain has passed (or never started).
  if (night) {
    if (state.wakeHold > 0 && state.mode === 'resting') return null
    if (state.mode === 'resting') return null
    // Already under a roof from earlier rain: settle into quiet rest without walking again.
    if (state.mode === 'sheltering') {
      return { mode: 'resting', target: state.target, shelterKey: state.shelterKey, slot: state.slot }
    }
    if (state.mode === 'seekRest' && state.target) {
      const dist = arcDistance(fromDir, state.target)
      if (dist < 0.9 || clock - state.since > 16) {
        return { mode: 'resting', target: state.target, shelterKey: state.shelterKey, slot: state.slot }
      }
      return null
    }
    if (clock < state.delayUntil) return null
    const pick = assignShelter(walls, fromDir, claimed, state.shelterKey)
    if (!pick) {
      return { mode: 'resting', target: fromDir.clone(), shelterKey: null, slot: 0 }
    }
    return { mode: 'seekRest', target: pick.target, shelterKey: pick.key, slot: pick.slot }
  }

  return null
}

export function applyEnvTransition(state, change, clock) {
  if (!change) return
  state.mode = change.mode
  state.target = change.target
  state.shelterKey = change.shelterKey
  state.slot = change.slot
  state.since = clock
  state.arrived = false
  if (change.mode === 'explore') state.announced = null
}

export function envClip(state, walking) {
  if (state.wakeHold > 0) return walking ? 'Walking' : 'Idle'
  if (state.mode === 'resting') return state.personality.restClip
  if (state.mode === 'sheltering' || state.mode === 'exposed') {
    return walking ? 'Walking' : state.personality.shelterClip
  }
  if (state.mode === 'seekShelter' || state.mode === 'seekRest') return 'Walking'
  return null
}

export function shouldWander(state) {
  return state.mode === 'explore' && state.wakeHold <= 0
}

export function shouldSeek(state) {
  return (
    (state.mode === 'seekShelter' || state.mode === 'seekRest') &&
    state.target &&
    state.wakeHold <= 0
  )
}

export function arriveIfClose(state, dir, reach = 0.75) {
  if (!state.target) return false
  if (arcDistance(dir, state.target) <= reach) {
    state.arrived = true
    if (state.mode === 'seekShelter') state.mode = 'sheltering'
    if (state.mode === 'seekRest') state.mode = 'resting'
    return true
  }
  return false
}

/** Announcement key for cooldown so weather lines are not spammed. */
export function announceKey(env, mode) {
  return `${env.mode}:${env.weather}:${env.phase}:${mode}`
}

export { dayPhase, needsShelter }
