import * as THREE from 'three'
import { PLANET_RADIUS, seaRadius } from './planet.js'
import { groundRadius } from './planetWalker.js'

/**
 * Terrain rules for the three house models. Everything that decides what stands where lives in
 * this one table, in world units (the planet radius is 10, the default sea level is 0).
 *
 * Land, mountain and water are told apart by measuring the real ground mesh: height above the
 * sea, and how much the ground rises and falls across the building's footprint.
 */
export const HOUSE_RULES = {
  /** Scale range per model (uniform). The models are about 1.3 to 1.6 units wide at scale 1. */
  scale: {
    land: [0.92, 1.08],
    water: [0.9, 1.0],
    mountain: [0.95, 1.1],
  },
  /** How many of each to try for at the "Houses" slider's maximum. Scales with the slider. */
  count: { water: 9, mountain: 10 },
  land: {
    /** Every footprint sample stays at least this far above the sea. */
    minAboveSea: 0.12,
    /** Highest ground minus lowest ground across the footprint. Above it the cottage would sit on a slope. */
    maxRange: 0.2,
    /** The foundation sinks this far below the lowest ground. */
    sink: 0.03,
    /** Ground may poke this far above the body's bottom before the door counts as buried. */
    maxBurial: 0.04,
  },
  mountain: {
    /** Centre height above the sea, as a share of the relief setting, that counts as mountain. */
    minElevationPerRelief: 0.62,
    /** Floor so a very low relief setting does not turn every hill into a mountain. */
    minElevationFloor: 0.3,
    minAboveSea: 0.2,
    /** Steeper than this across the footprint is a cliff. The foundation steps cannot absorb it. */
    maxRange: 0.34,
    /** Flatter than this and the road decides which way the door faces. */
    fallingRange: 0.05,
    sink: 0.03,
    maxBurial: 0.04,
  },
  water: {
    /**
     * Every pile must stand at least this deep in the water. The upper limit is the pile length
     * itself: the deck must still clear the waves once the pile tips reach the seabed.
     */
    minSupportDepth: 0.07,
    /** The footprint may reach the beach, but only just. */
    shoreAllowance: 0.1,
    /** Deck underside clears the wave crest by at least this much. */
    deckClearance: 0.14,
    /** Piles end this far inside the seabed. */
    embed: 0.06,
    /** A water house needs dry land this close, so it reads as a shoreline building. */
    maxShoreDistance: 6,
    /** Highest ground under the deck must stay this far below its underside. */
    groundClearance: 0.1,
  },
  /** Gap kept between neighbouring buildings (footprint edge to edge). */
  spacing: 0.35,
  /**
   * Footprint edges stay at least `roadWidth / 2 + this` from a road centre line. The paving
   * reaches 0.14 beyond the asphalt, so this leaves about 0.1 of bare ground before the wall.
   */
  roadMargin: 0.24,
  /** Junction discs reach `roadWidth * this`. */
  junctionReach: 1.9,
}

/** Height above the sea that makes a spot mountain rather than ordinary land. */
export function mountainElevation(params) {
  const rule = HOUSE_RULES.mountain
  return Math.max(rule.minElevationFloor, rule.minElevationPerRelief * (params.planetRelief ?? 0.55))
}

export function heightAboveSea(dir, params, surface) {
  return groundRadius(dir, params, surface) - seaRadius(params)
}

const tmpSide = new THREE.Vector3()
const tmpProbe = new THREE.Vector3()
const tmpTan = new THREE.Vector3()

/** Unit direction `x, z` model units (already scaled) away from `dir`, along `side` and `forward`. */
function offsetDir(out, dir, side, forward, x, z, radius) {
  return out
    .copy(dir)
    .addScaledVector(side, x / radius)
    .addScaledVector(forward, z / radius)
    .normalize()
}

/**
 * Ground height along `dir` (the building's up axis) at a model-space point. Heights measured
 * this way compare directly with `origin + y * scale` for the building.
 */
function heightAt(dir, side, forward, x, z, scale, params, surface) {
  offsetDir(tmpProbe, dir, side, forward, x * scale, z * scale, PLANET_RADIUS)
  const g = groundRadius(tmpProbe, params, surface)
  return { h: g * tmpProbe.dot(dir), g }
}

/** Direction of steepest descent at `dir`, as a tangent unit vector. Also returns how steep it is. */
export function fallDirection(dir, params, surface, out, reach = 0.7) {
  tmpSide.set(0, 1, 0).cross(dir)
  if (tmpSide.lengthSq() < 1e-6) tmpSide.set(1, 0, 0)
  tmpSide.normalize()
  tmpTan.crossVectors(dir, tmpSide).normalize()
  const sample = (a, b) => {
    offsetDir(tmpProbe, dir, tmpSide, tmpTan, a, b, PLANET_RADIUS)
    return groundRadius(tmpProbe, params, surface) * tmpProbe.dot(dir)
  }
  const gx = (sample(reach, 0) - sample(-reach, 0)) / (2 * reach)
  const gz = (sample(0, reach) - sample(0, -reach)) / (2 * reach)
  out.set(0, 0, 0).addScaledVector(tmpSide, -gx).addScaledVector(tmpTan, -gz)
  const steepness = out.length()
  if (steepness < 1e-6) out.copy(tmpTan)
  else out.normalize()
  return steepness
}

/**
 * Looks outward from a water site for the nearest dry ground. Returns the distance and writes
 * the direction (a tangent unit vector) into `out`, or returns Infinity if none is near.
 */
export function shoreDirection(dir, params, surface, out, maxDistance) {
  const sea = seaRadius(params)
  tmpSide.set(0, 1, 0).cross(dir)
  if (tmpSide.lengthSq() < 1e-6) tmpSide.set(1, 0, 0)
  tmpSide.normalize()
  tmpTan.crossVectors(dir, tmpSide).normalize()
  let best = Infinity
  const steps = 16
  const heading = new THREE.Vector3()
  for (let i = 0; i < steps; i++) {
    const angle = (i / steps) * Math.PI * 2
    heading.copy(tmpSide).multiplyScalar(Math.cos(angle)).addScaledVector(tmpTan, Math.sin(angle))
    for (let d = 0.8; d <= maxDistance; d += 0.8) {
      if (d >= best) break
      offsetDir(tmpProbe, dir, heading, heading, d, 0, PLANET_RADIUS)
      if (groundRadius(tmpProbe, params, surface) >= sea + 0.04) {
        best = d
        out.copy(heading)
        break
      }
    }
  }
  return best
}

const GRID = 5

/**
 * Fits one house to the ground. `dir` is the unit direction of the building origin, `forward` a
 * tangent unit vector (where the entrance faces), `scale` the uniform scale.
 *
 * The building always stands upright along `dir`. The height of the origin is chosen so that
 * every ground-touching part (foundation, stair, pile) reaches the ground, and the footprint is
 * rejected if the ground would bury the entrance, cliff away, or put a deck in the waves.
 *
 * Returns `{ ok, reason, radius }`. `radius` is the origin's distance from the planet centre.
 */
export function fitHouse(model, kind, dir, forward, scale, params, surface) {
  const sea = seaRadius(params)
  const side = tmpSide.crossVectors(dir, forward).normalize().clone()
  const foot = model.foot

  // Terrain across the whole footprint, not just the centre.
  let hMin = Infinity
  let hMax = -Infinity
  let gMin = Infinity
  let gMax = -Infinity
  for (let i = 0; i < GRID; i++) {
    for (let j = 0; j < GRID; j++) {
      const x = THREE.MathUtils.lerp(foot.x0, foot.x1, i / (GRID - 1))
      const z = THREE.MathUtils.lerp(foot.z0, foot.z1, j / (GRID - 1))
      const { h, g } = heightAt(dir, side, forward, x, z, scale, params, surface)
      hMin = Math.min(hMin, h)
      hMax = Math.max(hMax, h)
      gMin = Math.min(gMin, g)
      gMax = Math.max(gMax, g)
    }
  }
  const range = hMax - hMin

  if (kind === 'water') {
    const rule = HOUSE_RULES.water
    let lowest = Infinity
    let shallowest = Infinity
    let tipBound = Infinity
    for (const contact of model.contacts) {
      for (const fx of [0, 0.5, 1]) {
        for (const fz of [0, 0.5, 1]) {
          const x = THREE.MathUtils.lerp(contact.x0, contact.x1, fx)
          const z = THREE.MathUtils.lerp(contact.z0, contact.z1, fz)
          const { h, g } = heightAt(dir, side, forward, x, z, scale, params, surface)
          lowest = Math.min(lowest, g)
          shallowest = Math.min(shallowest, sea - g)
          tipBound = Math.min(tipBound, h - contact.y * scale)
        }
      }
    }
    if (shallowest < rule.minSupportDepth) return { ok: false, reason: 'shore' }
    if (gMax > sea + rule.shoreAllowance) return { ok: false, reason: 'shore' }

    const origin = tipBound - rule.embed
    const underside = origin + model.bodyBottom * scale
    const crest = sea + (params.planetWaveHeight ?? 0.03)
    if (underside < crest + rule.deckClearance) return { ok: false, reason: 'deep' }
    if (underside < hMax + rule.groundClearance) return { ok: false, reason: 'deep' }
    return { ok: true, radius: origin, range, depth: sea - lowest, underside }
  }

  const rule = kind === 'mountain' ? HOUSE_RULES.mountain : HOUSE_RULES.land
  if (gMin < sea + rule.minAboveSea) return { ok: false, reason: 'water' }
  if (range > rule.maxRange) return { ok: false, reason: kind === 'mountain' ? 'cliff' : 'slope' }

  let tipBound = Infinity
  for (const contact of model.contacts) {
    for (const fx of [0, 0.5, 1]) {
      for (const fz of [0, 0.5, 1]) {
        const x = THREE.MathUtils.lerp(contact.x0, contact.x1, fx)
        const z = THREE.MathUtils.lerp(contact.z0, contact.z1, fz)
        const { h } = heightAt(dir, side, forward, x, z, scale, params, surface)
        tipBound = Math.min(tipBound, h - contact.y * scale)
      }
    }
  }
  const origin = tipBound - rule.sink
  if (hMax > origin + model.bodyBottom * scale + rule.maxBurial) {
    return { ok: false, reason: kind === 'mountain' ? 'cliff' : 'slope' }
  }
  return { ok: true, radius: origin, range }
}
