/**
 * Live bridge between PlanetCanvas villager simulation and the Villagers UI.
 * Publishes read-only snapshots of real sim entities — never invents villagers.
 */

const EMPTY = Object.freeze({
  ready: false,
  live: false,
  generation: 0,
  stats: {
    households: 0,
    occupiedHouseholds: 0,
    capacity: 0,
    villagers: 0,
    generation: 0,
  },
  villagers: [],
  households: [],
  updatedAt: 0,
})

let snapshot = EMPTY
const listeners = new Set()
/** @type {string | null} */
let locateVillagerId = null
/** @type {number | null} */
let locateHouseId = null

export function getVillagerSnapshot() {
  return snapshot
}

export function publishVillagerSnapshot(next) {
  if (!next || !Array.isArray(next.villagers)) {
    snapshot = EMPTY
  } else {
    snapshot = {
      ready: true,
      live: next.live !== false,
      generation: next.generation ?? next.stats?.generation ?? 0,
      stats: {
        households: next.stats?.households ?? 0,
        occupiedHouseholds: next.stats?.occupiedHouseholds ?? 0,
        capacity: next.stats?.capacity ?? 0,
        villagers: next.stats?.villagers ?? next.villagers.length,
        generation: next.stats?.generation ?? next.generation ?? 0,
      },
      villagers: next.villagers,
      households: Array.isArray(next.households) ? next.households : [],
      updatedAt: next.updatedAt ?? Date.now(),
    }
  }
  for (const listener of listeners) listener(snapshot)
}

/** Keep last snapshot but mark sim as offline (planet unmounted). */
export function markVillagersOffline() {
  if (!snapshot.ready) return
  snapshot = { ...snapshot, live: false, updatedAt: Date.now() }
  for (const listener of listeners) listener(snapshot)
}

export function subscribeVillagers(listener) {
  listeners.add(listener)
  listener(snapshot)
  return () => listeners.delete(listener)
}

export function requestLocateVillager(villagerId, houseId = null) {
  locateVillagerId = villagerId || null
  locateHouseId = houseId == null ? null : Number(houseId)
}

export function consumeLocateVillager() {
  if (!locateVillagerId && locateHouseId == null) return null
  const next = { villagerId: locateVillagerId, houseId: locateHouseId }
  locateVillagerId = null
  locateHouseId = null
  return next
}

export function peekLocateVillager() {
  if (!locateVillagerId && locateHouseId == null) return null
  return { villagerId: locateVillagerId, houseId: locateHouseId }
}
