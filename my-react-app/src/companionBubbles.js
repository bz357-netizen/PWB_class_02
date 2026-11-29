import * as THREE from 'three'
import { agentDesign } from './planetAgent.js'

/**
 * Pixel-style speech and thought bubbles for the companions.
 *
 * Bubbles are small DOM elements laid over the canvas (so Chinese text stays crisp), with
 * stepped pixel borders drawn in CSS. Each one follows its character's head every frame, hides
 * while the character is behind the planet or a building (or off screen), fades after enough
 * reading time, and never overlaps another bubble for long. There are no timers: lifetimes
 * are measured against the render loop's clock, so disposing the layer is all the cleanup needed.
 */
const MAX_VISIBLE = 3
const FADE = 0.45
const OCCLUSION_EVERY = 140 // ms between visibility rays per bubble
const GAP = 6

export function createBubbleLayer(mount) {
  const layer = document.createElement('div')
  layer.className = 'cmp-layer'
  mount.appendChild(layer)

  const items = []
  const ray = new THREE.Raycaster()
  const point = new THREE.Vector3()
  const camPos = new THREE.Vector3()
  const toPoint = new THREE.Vector3()
  const ndc = new THREE.Vector3()
  let muted = false
  let disposed = false

  const remove = (item) => {
    item.el.remove()
    const index = items.indexOf(item)
    if (index >= 0) items.splice(index, 1)
  }

  const retire = (item, now, delay = 0) => {
    item.end = Math.min(item.end, now + delay + FADE)
    item.fadeAt = Math.min(item.fadeAt, now + delay)
  }

  const build = (event, now) => {
    const design = agentDesign(event.id)
    const el = document.createElement('div')
    el.className = `cmp-bubble is-${event.kind === 'think' ? 'think' : 'say'} is-${event.id}`
    el.style.setProperty('--cmp-accent', design.color)
    const body = document.createElement('div')
    body.className = 'cmp-body'
    const name = document.createElement('span')
    name.className = 'cmp-name'
    name.textContent = design.name
    const text = document.createElement('span')
    text.className = 'cmp-text'
    text.textContent = event.text
    body.append(name, text)
    const shell = document.createElement('div')
    shell.className = 'cmp-shell'
    shell.append(body)
    el.append(shell)
    if (event.kind === 'think') {
      for (let i = 0; i < 3; i += 1) {
        const dot = document.createElement('i')
        dot.className = `cmp-dot cmp-dot-${i}`
        el.append(dot)
      }
    } else {
      const tail = document.createElement('i')
      tail.className = 'cmp-tail'
      el.append(tail)
    }
    layer.append(el)
    return {
      el,
      id: event.id,
      source: event.source,
      born: now,
      fadeAt: now + event.duration * 1000,
      end: now + event.duration * 1000 + FADE * 1000,
      width: el.offsetWidth,
      height: el.offsetHeight,
      gap: event.kind === 'think' ? 21 : 14,
      occluded: false,
      nextCheck: 0,
      x: 0,
      y: 0,
      shown: false,
    }
  }

  let meetingEl = null
  const setMeeting = (info) => {
    if (!info) {
      meetingEl?.remove()
      meetingEl = null
      return
    }
    if (!meetingEl) {
      meetingEl = document.createElement('div')
      meetingEl.className = 'cmp-meeting'
      layer.append(meetingEl)
    }
    const who = (info.members ?? []).map((id) => agentDesign(id).name).join(' · ')
    meetingEl.innerHTML = `<span class="cmp-meeting-label">${info.label ?? 'Meeting'}</span><span class="cmp-meeting-who">${who}</span>`
    meetingEl.classList.add('is-on')
  }

  /** Feed it the companion events from `createPlanetAgent().setListener`. */
  const handle = (event) => {
    if (disposed) return
    const now = performance.now()
    if (event.type === 'mute') {
      muted = true
      for (const item of items.slice()) if (item.source !== 'user') retire(item, now)
      return
    }
    if (event.type === 'unmute') {
      muted = false
      return
    }
    if (event.type === 'cancel') {
      for (const item of items) if (event.ids.includes(item.id) && item.source === event.source) retire(item, now)
      return
    }
    if (event.type === 'encounter') {
      if (event.phase === 'start' && event.meeting) {
        setMeeting({ label: event.meeting.label, members: event.members })
      } else if (event.phase === 'end') {
        setMeeting(null)
      }
      return
    }
    if (event.type !== 'line') return
    if (muted && event.source !== 'user') return
    // A character shows one bubble at a time: its new line replaces its old one.
    for (const item of items) if (item.id === event.id) retire(item, now)
    const live = items.filter((item) => now < item.fadeAt)
    while (live.length >= MAX_VISIBLE) retire(live.shift(), now)
    items.push(build(event, now))
  }

  /** Call right after `renderer.render`, so matrices and the camera are current. */
  const update = ({ camera, width, height, anchorOf, occluders = [], shown = true }) => {
    if (disposed) return
    const now = performance.now()
    camera.getWorldPosition(camPos)
    const placed = []

    for (const item of items.slice()) {
      if (now >= item.end) {
        remove(item)
        continue
      }
      const fading = now >= item.fadeAt
      let visible = shown
      if (visible) {
        anchorOf(item.id, point)
        ndc.copy(point).project(camera)
        const x = (ndc.x * 0.5 + 0.5) * width
        const y = (-ndc.y * 0.5 + 0.5) * height
        const margin = 12
        const inFront = ndc.z > -1 && ndc.z < 1
        const onScreen =
          inFront &&
          x > margin - item.width / 2 &&
          x < width - margin + item.width / 2 &&
          y > item.height + margin &&
          y < height + 40
        if (!onScreen) visible = false
        else {
          item.x = x
          item.y = y
          if (now >= item.nextCheck) {
            item.nextCheck = now + OCCLUSION_EVERY
            toPoint.copy(point).sub(camPos)
            const distance = toPoint.length()
            ray.set(camPos, toPoint.divideScalar(Math.max(distance, 1e-4)))
            ray.near = 0
            ray.far = Math.max(0, distance - 0.18)
            item.occluded = occluders.length > 0 && ray.intersectObjects(occluders, true).length > 0
          }
          if (item.occluded) visible = false
        }
      }

      if (visible && !fading) {
        // Keep neighbouring bubbles from sitting on top of each other.
        let top = item.y - item.height - item.gap
        const left = item.x - item.width / 2
        for (let pass = 0; pass < 4; pass += 1) {
          const clash = placed.find(
            (box) => left < box.right && left + item.width > box.left && top < box.bottom && top + item.height > box.top,
          )
          if (!clash) break
          top = clash.top - item.height - GAP
        }
        placed.push({ left, right: left + item.width, top, bottom: top + item.height })
        item.el.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`
        item.shown = true
      } else if (visible) {
        const top = item.y - item.height - item.gap
        item.el.style.transform = `translate3d(${Math.round(item.x - item.width / 2)}px, ${Math.round(top)}px, 0)`
      }
      item.el.classList.toggle('is-visible', visible && !fading)
    }
  }

  const dispose = () => {
    disposed = true
    setMeeting(null)
    for (const item of items) item.el.remove()
    items.length = 0
    layer.remove()
  }

  return { handle, update, dispose, count: () => items.length, root: layer }
}
