/**
 * Shared Manhattan time and weather for the whole planet scene.
 *
 * One clock and one weather source drive the sky and every robot. Robots never
 * fetch weather themselves. Live mode polls Open-Meteo for Manhattan; Manual
 * Preview uses the panel values and is labelled as a preview.
 *
 * If the network fails or the last sample is too old, status becomes
 * `unavailable` or `stale`. Callers must not invent live conditions in those
 * states, and dialogue must not claim confirmed live weather.
 */

export const MANHATTAN = {
  lat: 40.7831,
  lon: -73.9712,
  timezone: 'America/New_York',
  label: 'Manhattan, New York',
}

/** How long a live sample stays trustworthy without a refresh. */
const STALE_MS = 35 * 60 * 1000
const POLL_MS = 10 * 60 * 1000
const WINDY_MS = 10.5

/**
 * WMO weather codes → the project's weather ids. Snow is first-class so robots
 * and the sky can react without guessing from temperature alone.
 */
export function mapWeatherCode(code) {
  const c = Number(code)
  if (!Number.isFinite(c)) return 'clear'
  if (c === 0) return 'clear'
  if (c === 1 || c === 2) return 'clear'
  if (c === 3) return 'overcast'
  if (c === 45 || c === 48) return 'fog'
  if (c >= 71 && c <= 77) return 'snow'
  if (c === 85 || c === 86) return 'snow'
  if (c >= 95 && c <= 99) return 'storm'
  if (c >= 51 && c <= 67) return 'rain'
  if (c >= 80 && c <= 82) return 'rain'
  return 'overcast'
}

/** Daylight phase used by robots. Boundaries match the sky's feel. */
export function dayPhase(hour) {
  const h = ((Number(hour) % 24) + 24) % 24
  if (h >= 5 && h < 8) return 'morning'
  if (h >= 8 && h < 17) return 'day'
  if (h >= 17 && h < 20) return 'evening'
  return 'night'
}

export function needsShelter(weather) {
  return weather === 'rain' || weather === 'storm'
}

function manhattanHour(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: MANHATTAN.timezone,
    hour: 'numeric',
    minute: 'numeric',
    hourCycle: 'h23',
  }).formatToParts(date)
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? 12)
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? 0)
  return hour + minute / 60
}

function createEnv() {
  const listeners = new Set()
  let mode = 'live'
  let status = 'loading'
  let weather = 'clear'
  let hour = manhattanHour()
  let windy = false
  let phase = dayPhase(hour)
  let updatedAt = 0
  let lastError = null
  let preview = { weather: 'clear', hour: 12, windy: false }
  let timer = null
  let inFlight = null
  let started = false

  const emit = () => {
    const snap = snapshot()
    for (const fn of listeners) fn(snap)
  }

  const applyLive = (sample) => {
    weather = sample.weather
    hour = sample.hour
    windy = sample.windy
    phase = dayPhase(hour)
    updatedAt = Date.now()
    status = 'ready'
    lastError = null
  }

  const applyPreview = () => {
    weather = preview.weather
    hour = preview.hour
    windy = preview.windy === true
    phase = dayPhase(hour)
    status = 'ready'
    updatedAt = Date.now()
  }

  const markStaleIfNeeded = () => {
    if (mode !== 'live') return
    if (status === 'loading' || status === 'unavailable') return
    if (updatedAt && Date.now() - updatedAt > STALE_MS) status = 'stale'
  }

  const snapshot = () => {
    markStaleIfNeeded()
    return {
      mode,
      status,
      weather,
      hour,
      windy,
      phase,
      updatedAt,
      lastError,
      label: MANHATTAN.label,
      /** True only when Live mode has a fresh confirmed sample. */
      liveConfirmed: mode === 'live' && status === 'ready',
      /** True when the panel is driving a labelled preview. */
      isPreview: mode === 'preview',
      /** True when robots must not announce live Manhattan weather as fact. */
      uncertain: mode === 'live' && (status === 'loading' || status === 'stale' || status === 'unavailable'),
    }
  }

  const fetchLive = async () => {
    if (mode !== 'live') return
    if (inFlight) return inFlight
    const url =
      `https://api.open-meteo.com/v1/forecast` +
      `?latitude=${MANHATTAN.lat}&longitude=${MANHATTAN.lon}` +
      `&current=weather_code,wind_speed_10m,precipitation,cloud_cover` +
      `&timezone=${encodeURIComponent(MANHATTAN.timezone)}`
    inFlight = fetch(url)
      .then(async (res) => {
        if (!res.ok) throw new Error(`Manhattan weather HTTP ${res.status}`)
        const data = await res.json()
        const current = data?.current
        if (!current) throw new Error('Manhattan weather missing current block')
        applyLive({
          weather: mapWeatherCode(current.weather_code),
          hour: manhattanHour(),
          windy: Number(current.wind_speed_10m) >= WINDY_MS,
        })
        emit()
      })
      .catch((error) => {
        lastError = String(error?.message ?? error)
        if (!updatedAt) {
          status = 'unavailable'
          // Keep a neutral clock from the timezone so the sky still turns, but
          // do not invent a weather condition as "live".
          hour = manhattanHour()
          phase = dayPhase(hour)
          weather = 'clear'
          windy = false
        } else {
          status = 'stale'
          hour = manhattanHour()
          phase = dayPhase(hour)
        }
        emit()
      })
      .finally(() => {
        inFlight = null
      })
    return inFlight
  }

  const tickClock = () => {
    if (mode !== 'live') return
    hour = manhattanHour()
    phase = dayPhase(hour)
    markStaleIfNeeded()
    emit()
  }

  const start = () => {
    if (started) return
    started = true
    if (mode === 'live') fetchLive()
    else applyPreview()
    timer = setInterval(() => {
      if (mode === 'live') {
        tickClock()
        fetchLive()
      }
    }, POLL_MS)
    // Keep the clock moving even between weather polls.
    const clock = setInterval(() => {
      if (!started) {
        clearInterval(clock)
        return
      }
      if (mode === 'live') tickClock()
    }, 30_000)
    start._clock = clock
  }

  const stop = () => {
    started = false
    if (timer) clearInterval(timer)
    timer = null
    if (start._clock) clearInterval(start._clock)
    start._clock = null
  }

  return {
    start,
    stop,
    snapshot,
    subscribe(fn) {
      listeners.add(fn)
      fn(snapshot())
      return () => listeners.delete(fn)
    },
    setMode(next) {
      const want = next === 'preview' ? 'preview' : 'live'
      if (want === mode) return snapshot()
      mode = want
      if (mode === 'preview') applyPreview()
      else {
        status = updatedAt ? 'stale' : 'loading'
        fetchLive()
      }
      emit()
      return snapshot()
    },
    /** Manual Preview values. Ignored while Live is selected. */
    setPreview(partial) {
      preview = {
        weather: partial.weather ?? preview.weather,
        hour: Number.isFinite(partial.hour) ? partial.hour : preview.hour,
        windy: partial.windy ?? preview.windy,
      }
      if (mode === 'preview') {
        applyPreview()
        emit()
      }
      return snapshot()
    },
    /**
     * Development-only override used by the browser verification harness.
     * Forces Manual Preview with the given conditions.
     */
    forcePreview(partial) {
      preview = {
        weather: partial.weather ?? 'clear',
        hour: Number.isFinite(partial.hour) ? partial.hour : 12,
        windy: partial.windy === true,
      }
      mode = 'preview'
      applyPreview()
      emit()
      return snapshot()
    },
    /** Return to Live Manhattan after a test override. */
    restoreLive() {
      return this.setMode('live')
    },
    refresh() {
      return mode === 'live' ? fetchLive() : Promise.resolve(snapshot())
    },
  }
}

/**
 * Process-wide singleton. Sky and robots both read this.
 * Stored on globalThis so Vite HMR cannot create a second copy that drifts from the UI.
 */
const globalKey = '__pwbManhattanEnv'
export const manhattanEnv =
  (typeof globalThis !== 'undefined' && globalThis[globalKey]) || createEnv()
if (typeof globalThis !== 'undefined') globalThis[globalKey] = manhattanEnv
