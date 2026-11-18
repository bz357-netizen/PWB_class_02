import { useSyncExternalStore } from 'react'

/**
 * Separate conversation history for each companion, so switching characters never mixes names or
 * lines. Lives for the browser session only; nothing is sent anywhere.
 */
const MAX_LINES = 60
const IDS = ['scout', 'nova', 'atlas', 'ember']

const state = {
  logs: Object.fromEntries(IDS.map((id) => [id, []])),
  visited: Object.fromEntries(IDS.map((id) => [id, false])),
}
const listeners = new Set()
let serial = 0

function emit() {
  for (const listener of listeners) listener()
}

export function subscribeChat(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function chatLog(id) {
  return state.logs[id] ?? EMPTY
}

const EMPTY = []

/** from: 'you' | 'walker' (the companion answering) | 'peer' | 'self' | 'think'. */
export function pushChat(id, entry) {
  if (!state.logs[id]) return
  serial += 1
  const next = [...state.logs[id], { id: serial, at: Date.now(), ...entry }]
  state.logs[id] = next.length > MAX_LINES ? next.slice(next.length - MAX_LINES) : next
  emit()
}

export function hasVisited(id) {
  return state.visited[id] === true
}

export function markVisited(id) {
  state.visited[id] = true
}

export function clearChat(id) {
  if (!state.logs[id]) return
  state.logs[id] = []
  emit()
}

export function useChatLog(id) {
  return useSyncExternalStore(
    subscribeChat,
    () => chatLog(id),
    () => EMPTY,
  )
}
