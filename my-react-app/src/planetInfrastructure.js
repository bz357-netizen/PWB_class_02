import * as THREE from 'three'
import { PLANET_RADIUS } from './planet.js'
import { VILLAGER_HEIGHT } from './planetVillagers.js'
import { isWater } from './planetWalker.js'

/**
 * Villager infrastructure requests (bridges + roads).
 *
 * Requests come from real movement trips — never invents villagers or houses.
 * Construction is never automatic: status stays Pending until the user approves.
 */

/** World units → metres using adult villager height as ~1.7 m. */
export const METERS_PER_UNIT = 1.7 / VILLAGER_HEIGHT

export const INFRA_STATUSES = ['Pending', 'Approved', 'In Progress', 'Completed']

/** Configurable initial thresholds (metres / ratios / trips per sim-day). */
export const DEFAULT_INFRA_THRESHOLDS = Object.freeze({
  /** Bridge: contiguous water width along the preferred crossing. */
  bridgeMinWaterM: 10,
  /** Bridge: land-only detour must be at least this × the direct (wet) route. */
  bridgeDetourRatio: 2,
  /** Bridge: distinct villager trips / sim-day through the same crossing. */
  bridgeMinTrips: 3,
  /** Skip a new bridge request if an existing bridge marker is within this. */
  bridgeNearM: 18,
  /** Road: walked / land path vs direct geodesic. */
  roadDetourRatio: 1.5,
  /** Road: trips / sim-day for the same corridor. */
  roadMinTrips: 5,
  /** Skip if an existing road already serves the corridor within this gap. */
  roadNearM: 10,
  /** Spatial merge radius for duplicate request keys. */
  duplicateNearM: 14,
})

export function infraThresholdsFrom(params) {
  const d = DEFAULT_INFRA_THRESHOLDS
  const num = (key, fallback) => {
    const v = params?.[key]
    return Number.isFinite(v) ? v : fallback
  }
  return {
    bridgeMinWaterM: num('infraBridgeMinWaterM', d.bridgeMinWaterM),
    bridgeDetourRatio: num('infraBridgeDetourRatio', d.bridgeDetourRatio),
    bridgeMinTrips: Math.max(1, Math.round(num('infraBridgeMinTrips', d.bridgeMinTrips))),
    bridgeNearM: num('infraBridgeNearM', d.bridgeNearM),
    roadDetourRatio: num('infraRoadDetourRatio', d.roadDetourRatio),
    roadMinTrips: Math.max(1, Math.round(num('infraRoadMinTrips', d.roadMinTrips))),
    roadNearM: num('infraRoadNearM', d.roadNearM),
    duplicateNearM: num('infraDuplicateNearM', d.duplicateNearM),
  }
}

const arcMeters = (a, b) =>
  Math.acos(Math.min(1, Math.max(-1, a.dot(b)))) * PLANET_RADIUS * METERS_PER_UNIT

const tmpA = new THREE.Vector3()
const tmpB = new THREE.Vector3()
const tmpC = new THREE.Vector3()

function sampleGeodesic(from, to, stepM = 2.5) {
  const dist = arcMeters(from, to)
  if (dist < 0.05) return [from.clone()]
  const steps = Math.max(2, Math.ceil(dist / stepM))
  const out = []
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    tmpA.copy(from).multiplyScalar(1 - t).addScaledVector(to, t).normalize()
    out.push(tmpA.clone())
  }
  return out
}

/** Longest contiguous water span along the geodesic, in metres. */
function waterWidthAlong(from, to, params, surface) {
  const samples = sampleGeodesic(from, to, 1.6)
  let best = 0
  let run = 0
  let runStart = null
  let bestMid = null
  for (let i = 0; i < samples.length; i++) {
    const wet = isWater(samples[i], params, surface, 0.02)
    if (wet) {
      if (runStart == null) runStart = i
      run += i === 0 ? 0 : arcMeters(samples[i - 1], samples[i])
      if (run > best) {
        best = run
        const mid = runStart + Math.floor((i - runStart) / 2)
        bestMid = samples[mid]
      }
    } else {
      run = 0
      runStart = null
    }
  }
  return { widthM: best, mid: bestMid }
}

/**
 * Coarse land-only path length (metres) around water.
 * Returns Infinity if no land path found within the search budget.
 */
function landDetourMeters(from, to, params, surface) {
  const direct = arcMeters(from, to)
  if (direct < 0.2) return direct
  if (!isWater(from, params, surface, 0.02) && waterWidthAlong(from, to, params, surface).widthM < 0.5) {
    return direct
  }

  const stepM = Math.max(3.5, Math.min(8, direct / 6))
  const step = stepM / (PLANET_RADIUS * METERS_PER_UNIT)
  const keyOf = (dir) => {
    const lon = Math.atan2(dir.z, dir.x)
    const lat = Math.asin(Math.max(-1, Math.min(1, dir.y)))
    const cell = step * 0.85
    return `${Math.round(lon / cell)}:${Math.round(lat / cell)}`
  }

  const startKey = keyOf(from)
  const goalKey = keyOf(to)
  const open = [{ dir: from.clone(), cost: 0, key: startKey }]
  const best = new Map([[startKey, 0]])
  const dirs = 8
  let visited = 0

  while (open.length && visited < 900) {
    open.sort((a, b) => a.cost + arcMeters(a.dir, to) - (b.cost + arcMeters(b.dir, to)))
    const cur = open.shift()
    visited += 1
    if (cur.key === goalKey || arcMeters(cur.dir, to) < stepM * 1.2) {
      return cur.cost + arcMeters(cur.dir, to)
    }
    tmpB.set(0, 1, 0).cross(cur.dir)
    if (tmpB.lengthSq() < 1e-8) tmpB.set(1, 0, 0)
    tmpB.normalize()
    tmpC.crossVectors(cur.dir, tmpB).normalize()
    for (let i = 0; i < dirs; i++) {
      const ang = (i / dirs) * Math.PI * 2
      const heading = tmpB
        .clone()
        .multiplyScalar(Math.cos(ang))
        .addScaledVector(tmpC, Math.sin(ang))
        .normalize()
      const next = cur.dir
        .clone()
        .multiplyScalar(Math.cos(step))
        .addScaledVector(heading, Math.sin(step))
        .normalize()
      if (isWater(next, params, surface, 0.015)) continue
      const k = keyOf(next)
      const cost = cur.cost + arcMeters(cur.dir, next)
      if (best.has(k) && best.get(k) <= cost + 1e-6) continue
      best.set(k, cost)
      open.push({ dir: next, cost, key: k })
    }
  }
  return Infinity
}

function nearestRoadGapM(dir, roadPoints) {
  if (!roadPoints?.length) return Infinity
  let best = Infinity
  const reach = Math.cos(2.2 / PLANET_RADIUS)
  for (const p of roadPoints) {
    if (dir.dot(p) < reach) continue
    const m = dir.angleTo(p) * PLANET_RADIUS * METERS_PER_UNIT
    if (m < best) best = m
  }
  return best
}

/** Fraction of geodesic samples that sit near an existing road. */
function roadCoverage(from, to, roadPoints, nearM) {
  if (!roadPoints?.length) return 0
  const samples = sampleGeodesic(from, to, 3.2)
  let hit = 0
  for (const s of samples) {
    if (nearestRoadGapM(s, roadPoints) <= nearM) hit += 1
  }
  return samples.length ? hit / samples.length : 0
}

function cellKey(dir, cellM = 12) {
  const cell = cellM / (PLANET_RADIUS * METERS_PER_UNIT)
  const lon = Math.atan2(dir.z, dir.x)
  const lat = Math.asin(Math.max(-1, Math.min(1, dir.y)))
  return `${Math.round(lon / cell)}:${Math.round(lat / cell)}`
}

function corridorKey(from, to, cellM = 14) {
  const a = cellKey(from, cellM)
  const b = cellKey(to, cellM)
  return a < b ? `${a}|${b}` : `${b}|${a}`
}

function purposeKind(purpose) {
  if (purpose === 'work') return 'workplace'
  if (purpose === 'collect') return 'resource'
  if (purpose === 'home' || purpose === 'return') return 'house'
  return purpose || 'explore'
}

function priorityBoost(fromKind, toKind) {
  const set = new Set([fromKind, toKind])
  if (set.has('house') && set.has('workplace')) return 3
  if (set.has('house') && set.has('resource')) return 3
  if (set.has('workplace') && set.has('resource')) return 2
  if (set.has('house')) return 1
  return 0
}

function formatLocation(dir) {
  if (!dir) return '—'
  const lon = (Math.atan2(dir.z, dir.x) * 180) / Math.PI
  const lat = (Math.asin(Math.max(-1, Math.min(1, dir.y))) * 180) / Math.PI
  const ns = lat >= 0 ? 'N' : 'S'
  const ew = lon >= 0 ? 'E' : 'W'
  return `${Math.abs(lat).toFixed(1)}°${ns}, ${Math.abs(lon).toFixed(1)}°${ew}`
}

/**
 * Create the infrastructure request engine.
 * Call `attachTown(town)` after rebuild; `recordTrip` from villager movement; `update` each frame.
 */
export function createPlanetInfrastructure() {
  /** @type {Map<string, object>} */
  const requests = new Map()
  /** Trip aggregates keyed by candidate id before/while a request exists. */
  const buckets = new Map()
  let dayIndex = 0
  let lastPhase = null
  let disposed = false
  let roadPoints = []
  /** Completed / in-progress bridge midpoints (no mesh — markers only). */
  const bridgeMarkers = []
  let generation = 0

  const reset = () => {
    requests.clear()
    buckets.clear()
    bridgeMarkers.length = 0
    dayIndex = 0
    lastPhase = null
    generation += 1
  }

  const attachTown = (town) => {
    roadPoints = town?.roadPoints ? [...town.roadPoints] : []
    // Keep approved+ markers across light rebuilds; wipe open requests on new town gen.
    for (const [id, req] of [...requests.entries()]) {
      if (req.status === 'Pending') requests.delete(id)
    }
    buckets.clear()
  }

  const getBucket = (key, seed) => {
    let b = buckets.get(key)
    if (!b) {
      b = {
        key,
        type: seed.type,
        mid: seed.mid?.clone?.() ?? seed.mid ?? null,
        from: seed.from?.clone?.() ?? seed.from,
        to: seed.to?.clone?.() ?? seed.to,
        waterWidthM: seed.waterWidthM ?? 0,
        directM: seed.directM ?? 0,
        detourM: seed.detourM ?? 0,
        detourRatio: seed.detourRatio ?? 1,
        dayTrips: new Map(), // dayIndex → Set(villagerId)
        supporters: new Map(), // villagerId → { id, name, houseId, trips }
        fromKind: seed.fromKind,
        toKind: seed.toKind,
        priority: seed.priority ?? 0,
        reason: seed.reason ?? '',
        firstRequester: null,
      }
      buckets.set(key, b)
    }
    return b
  }

  const addSupport = (bucket, trip) => {
    let set = bucket.dayTrips.get(dayIndex)
    if (!set) {
      set = new Set()
      bucket.dayTrips.set(dayIndex, set)
    }
    set.add(trip.villagerId)
    // Keep a short rolling window of recent days.
    for (const d of [...bucket.dayTrips.keys()]) {
      if (d < dayIndex - 2) bucket.dayTrips.delete(d)
    }
    const prev = bucket.supporters.get(trip.villagerId)
    if (prev) {
      prev.trips += 1
      prev.name = trip.name || prev.name
    } else {
      bucket.supporters.set(trip.villagerId, {
        id: trip.villagerId,
        name: trip.name || trip.villagerId,
        houseId: trip.houseId,
        trips: 1,
      })
    }
    if (!bucket.firstRequester) {
      bucket.firstRequester = {
        id: trip.villagerId,
        name: trip.name || trip.villagerId,
        houseId: trip.houseId,
      }
    }
  }

  const tripsToday = (bucket) => bucket.dayTrips.get(dayIndex)?.size ?? 0

  const findNearbyRequest = (type, mid, nearM) => {
    if (!mid) return null
    for (const req of requests.values()) {
      if (req.type !== type || !req.mid) continue
      if (arcMeters(req.mid, mid) <= nearM) return req
    }
    return null
  }

  const hasNearbyBridge = (mid, nearM) => {
    if (!mid) return false
    for (const m of bridgeMarkers) {
      if (arcMeters(m, mid) <= nearM) return true
    }
    // Approved / in-progress / completed bridge requests count as existing bridges.
    for (const req of requests.values()) {
      if (req.type !== 'bridge') continue
      if (req.status === 'Pending') continue
      if (req.mid && arcMeters(req.mid, mid) <= nearM) return true
    }
    return false
  }

  const ensureRequest = (bucket, type) => {
    const existing = findNearbyRequest(type, bucket.mid || bucket.from, DEFAULT_INFRA_THRESHOLDS.duplicateNearM)
    if (existing) {
      // Merge supporters into the existing request.
      for (const s of bucket.supporters.values()) {
        const hit = existing.supporters.find((x) => x.id === s.id)
        if (hit) hit.trips += s.trips
        else existing.supporters.push({ ...s })
      }
      existing.tripsToday = Math.max(existing.tripsToday ?? 0, tripsToday(bucket))
      existing.supportCount = existing.supporters.length
      return existing
    }
    const id = `${type}-${bucket.key}-${generation}`
    if (requests.has(id)) return requests.get(id)
    const req = {
      id,
      type,
      status: 'Pending',
      title: type === 'bridge' ? 'Build a Bridge' : 'Build a New Road',
      reason: bucket.reason,
      locationLabel: formatLocation(bucket.mid || bucket.from),
      mid: bucket.mid?.clone?.() ?? bucket.mid ?? bucket.from?.clone?.() ?? null,
      from: bucket.from?.clone?.() ?? null,
      to: bucket.to?.clone?.() ?? null,
      waterWidthM: bucket.waterWidthM,
      directM: bucket.directM,
      detourM: bucket.detourM,
      detourRatio: bucket.detourRatio,
      fromKind: bucket.fromKind,
      toKind: bucket.toKind,
      priority: bucket.priority,
      requester: bucket.firstRequester,
      supporters: [...bucket.supporters.values()].map((s) => ({ ...s })),
      supportCount: bucket.supporters.size,
      tripsToday: tripsToday(bucket),
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }
    requests.set(id, req)
    return req
  }

  const refreshRequestFromBucket = (bucket, type, thresholds) => {
    const req = ensureRequest(bucket, type)
    if (!req || req.status !== 'Pending') {
      // Still allow support on non-pending requests.
      if (req && req.status !== 'Completed') {
        for (const s of bucket.supporters.values()) {
          const hit = req.supporters.find((x) => x.id === s.id)
          if (hit) hit.trips = Math.max(hit.trips, s.trips)
          else req.supporters.push({ ...s })
        }
        req.supportCount = req.supporters.length
        req.tripsToday = tripsToday(bucket)
        req.updatedAt = Date.now()
      }
      return req
    }
    req.reason = bucket.reason
    req.waterWidthM = bucket.waterWidthM
    req.directM = bucket.directM
    req.detourM = bucket.detourM
    req.detourRatio = bucket.detourRatio
    req.priority = Math.max(req.priority ?? 0, bucket.priority)
    req.supporters = [...bucket.supporters.values()].map((s) => ({ ...s }))
    req.supportCount = req.supporters.length
    req.tripsToday = tripsToday(bucket)
    req.requester = req.requester || bucket.firstRequester
    req.updatedAt = Date.now()
    // Threshold gate: only keep Pending visible once trip threshold is met.
    req.meetsThreshold =
      type === 'bridge'
        ? req.tripsToday >= thresholds.bridgeMinTrips
        : req.tripsToday >= thresholds.roadMinTrips
    return req
  }

  /**
   * Record a completed villager movement segment.
   * @param {{ villagerId: string, name?: string, houseId?: number, purpose?: string, from: THREE.Vector3, to: THREE.Vector3, fromKind?: string, toKind?: string }} trip
   */
  const recordTrip = (trip, params, surface) => {
    if (disposed || !trip?.from || !trip?.to || !trip.villagerId) return
    if (!params || params.planetVillagers === false) return

    const thresholds = infraThresholdsFrom(params)
    const from = trip.from.clone().normalize()
    const to = trip.to.clone().normalize()
    const directM = arcMeters(from, to)
    if (directM < 2) return

    const fromKind = trip.fromKind || purposeKind(trip.purpose === 'return' ? 'house' : trip.purpose)
    const toKind = trip.toKind || purposeKind(trip.purpose === 'return' ? 'house' : trip.purpose)
    const priority = priorityBoost(fromKind, toKind)

    const wet = waterWidthAlong(from, to, params, surface)
    const detourM = landDetourMeters(from, to, params, surface)
    const detourRatio = Number.isFinite(detourM) && directM > 0 ? detourM / directM : Infinity

    // —— Bridge candidate ——
    if (
      wet.widthM >= thresholds.bridgeMinWaterM &&
      detourRatio >= thresholds.bridgeDetourRatio &&
      wet.mid
    ) {
      if (!hasNearbyBridge(wet.mid, thresholds.bridgeNearM)) {
        // Skip if an existing road already covers most of this crossing.
        const crossCover = roadCoverage(from, to, roadPoints, thresholds.roadNearM * 0.85)
        if (crossCover < 0.35) {
          const key = `bridge:${cellKey(wet.mid, thresholds.duplicateNearM)}`
          const reason = `Water is ${wet.widthM.toFixed(0)} m wide here, and the land detour is ${detourRatio.toFixed(1)}× the direct crossing (${detourM === Infinity ? 'blocked' : `${detourM.toFixed(0)} m`} vs ${directM.toFixed(0)} m).`
          const bucket = getBucket(key, {
            type: 'bridge',
            mid: wet.mid,
            from,
            to,
            waterWidthM: wet.widthM,
            directM,
            detourM: Number.isFinite(detourM) ? detourM : directM * detourRatio,
            detourRatio: Number.isFinite(detourRatio) ? detourRatio : 99,
            fromKind,
            toKind,
            priority,
            reason,
          })
          bucket.waterWidthM = Math.max(bucket.waterWidthM, wet.widthM)
          bucket.detourRatio = Math.max(bucket.detourRatio, Number.isFinite(detourRatio) ? detourRatio : 99)
          bucket.directM = directM
          bucket.detourM = Number.isFinite(detourM) ? detourM : bucket.detourM
          bucket.priority = Math.max(bucket.priority, priority)
          bucket.reason = reason
          bucket.mid = wet.mid.clone()
          addSupport(bucket, trip)
          if (tripsToday(bucket) >= thresholds.bridgeMinTrips) {
            refreshRequestFromBucket(bucket, 'bridge', thresholds)
          }
        }
      }
    }

    // —— Road candidate ——
    // Prefer house ↔ workplace / resource corridors; require land detour vs direct.
    const landDirectOk = wet.widthM < thresholds.bridgeMinWaterM * 0.45
    if (landDirectOk && priority >= 1) {
      const usefulDetour = Number.isFinite(detourRatio) ? detourRatio : 1
      // If geodesic is fine but villagers still need a road (off-road walking),
      // estimate inconvenience as max(land path, home–goal) vs a road-hugging ideal.
      // Without a full road graph path, treat missing road coverage as a detour factor.
      const coverage = roadCoverage(from, to, roadPoints, thresholds.roadNearM)
      const inconvenience =
        coverage < 0.5
          ? Math.max(usefulDetour, 1 / Math.max(0.25, coverage + 0.05))
          : usefulDetour

      if (inconvenience >= thresholds.roadDetourRatio) {
        // Skip if corridor already well served by roads.
        if (coverage < 0.55) {
          const key = `road:${corridorKey(from, to, thresholds.duplicateNearM)}`
          const reason = `Route between ${fromKind} and ${toKind} is inconvenient (${inconvenience.toFixed(1)}× direct ${directM.toFixed(0)} m; road coverage ${(coverage * 100).toFixed(0)}%).`
          const mid = from.clone().add(to).normalize()
          const bucket = getBucket(key, {
            type: 'road',
            mid,
            from,
            to,
            waterWidthM: wet.widthM,
            directM,
            detourM: Number.isFinite(detourM) ? detourM : directM * inconvenience,
            detourRatio: inconvenience,
            fromKind,
            toKind,
            priority,
            reason,
          })
          bucket.detourRatio = Math.max(bucket.detourRatio, inconvenience)
          bucket.priority = Math.max(bucket.priority, priority)
          bucket.reason = reason
          bucket.from = from.clone()
          bucket.to = to.clone()
          bucket.mid = mid
          addSupport(bucket, trip)
          if (tripsToday(bucket) >= thresholds.roadMinTrips) {
            refreshRequestFromBucket(bucket, 'road', thresholds)
          }
        }
      }
    }
  }

  const setStatus = (id, status) => {
    const req = requests.get(id)
    if (!req) return false
    if (!INFRA_STATUSES.includes(status)) return false
    // No automatic construction — Completed only marks approval workflow done.
    req.status = status
    req.updatedAt = Date.now()
    if (req.type === 'bridge' && (status === 'Approved' || status === 'In Progress' || status === 'Completed')) {
      if (req.mid && !bridgeMarkers.some((m) => arcMeters(m, req.mid) < 4)) {
        bridgeMarkers.push(req.mid.clone())
      }
    }
    return true
  }

  const update = (dt, params, phase) => {
    if (disposed) return
    if (phase && phase !== lastPhase) {
      if (lastPhase === 'night' && phase === 'morning') dayIndex += 1
      lastPhase = phase
    }
    // Soft decay: nothing else needed; trip windows are day-keyed.
    void dt
    void params
  }

  const getSnapshot = () => {
    const list = [...requests.values()]
      .filter((r) => r.status !== 'Pending' || r.meetsThreshold !== false)
      .sort((a, b) => {
        const order = { Pending: 0, Approved: 1, 'In Progress': 2, Completed: 3 }
        const os = (order[a.status] ?? 9) - (order[b.status] ?? 9)
        if (os !== 0) return os
        return (b.priority ?? 0) - (a.priority ?? 0) || (b.supportCount ?? 0) - (a.supportCount ?? 0)
      })
      .map((r) => ({
        id: r.id,
        type: r.type,
        title: r.title,
        status: r.status,
        reason: r.reason,
        locationLabel: r.locationLabel,
        waterWidthM: r.waterWidthM,
        directM: r.directM,
        detourM: r.detourM,
        detourRatio: r.detourRatio,
        fromKind: r.fromKind,
        toKind: r.toKind,
        priority: r.priority,
        requester: r.requester ? { ...r.requester } : null,
        supporters: r.supporters.map((s) => ({ ...s })),
        supportCount: r.supportCount,
        tripsToday: r.tripsToday,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
        mid: r.mid
          ? { x: r.mid.x, y: r.mid.y, z: r.mid.z }
          : null,
      }))
    return {
      ready: true,
      live: !disposed,
      generation,
      dayIndex,
      counts: {
        total: list.length,
        pending: list.filter((r) => r.status === 'Pending').length,
        approved: list.filter((r) => r.status === 'Approved').length,
        inProgress: list.filter((r) => r.status === 'In Progress').length,
        completed: list.filter((r) => r.status === 'Completed').length,
        bridges: list.filter((r) => r.type === 'bridge').length,
        roads: list.filter((r) => r.type === 'road').length,
      },
      thresholds: DEFAULT_INFRA_THRESHOLDS,
      requests: list,
      updatedAt: Date.now(),
    }
  }

  const dispose = () => {
    disposed = true
    reset()
  }

  return {
    reset,
    attachTown,
    recordTrip,
    setStatus,
    update,
    getSnapshot,
    dispose,
  }
}
