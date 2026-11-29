/**
 * Live bridge between PlanetCanvas infrastructure engine and Controls UI.
 * Status changes are queued here and applied in the sim — never auto-builds.
 */

import { DEFAULT_INFRA_THRESHOLDS } from './planetInfrastructure.js'

const EMPTY = Object.freeze({
  ready: false,
  live: false,
  generation: 0,
  dayIndex: 0,
  counts: {
    total: 0,
    pending: 0,
    approved: 0,
    inProgress: 0,
    completed: 0,
    bridges: 0,
    roads: 0,
  },
  thresholds: DEFAULT_INFRA_THRESHOLDS,
  requests: [],
  updatedAt: 0,
})

let snapshot = EMPTY
const listeners = new Set()
/** @type {{ id: string, status: string }[]} */
const statusQueue = []
/** @type {{ x: number, y: number, z: number } | null} */
let locateMid = null

export function getInfrastructureSnapshot() {
  return snapshot
}

export function publishInfrastructureSnapshot(next) {
  if (!next || !Array.isArray(next.requests)) {
    snapshot = EMPTY
  } else {
    snapshot = {
      ready: true,
      live: next.live !== false,
      generation: next.generation ?? 0,
      dayIndex: next.dayIndex ?? 0,
      counts: { ...EMPTY.counts, ...(next.counts ?? {}) },
      thresholds: next.thresholds ?? DEFAULT_INFRA_THRESHOLDS,
      requests: next.requests,
      updatedAt: next.updatedAt ?? Date.now(),
    }
  }
  for (const listener of listeners) listener(snapshot)
}

export function markInfrastructureOffline() {
  if (!snapshot.ready) return
  snapshot = { ...snapshot, live: false, updatedAt: Date.now() }
  for (const listener of listeners) listener(snapshot)
}

export function subscribeInfrastructure(listener) {
  listeners.add(listener)
  listener(snapshot)
  return () => listeners.delete(listener)
}

/** Queue a manual status change. Construction never starts from this alone. */
export function requestInfraStatus(id, status) {
  if (!id || !status) return
  statusQueue.push({ id, status })
}

export function consumeInfraStatusActions() {
  if (!statusQueue.length) return []
  const batch = statusQueue.splice(0, statusQueue.length)
  return batch
}

export function requestLocateInfra(mid) {
  if (!mid || !Number.isFinite(mid.x)) {
    locateMid = null
    return
  }
  locateMid = { x: mid.x, y: mid.y, z: mid.z }
}

export function consumeLocateInfra() {
  if (!locateMid) return null
  const next = locateMid
  locateMid = null
  return next
}

export function peekLocateInfra() {
  return locateMid
}
