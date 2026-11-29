/**
 * Personality-driven society for the four existing companions.
 * IDs stay scout / nova / atlas / ember (3D bodies unchanged).
 * Display names: Scout, Lumi, Otto, Bao.
 */

const STORAGE_KEY = 'pwb-agent-society-v1'
const IDS = ['scout', 'nova', 'atlas', 'ember']

const pairKey = (a, b) => (a < b ? `${a}+${b}` : `${b}+${a}`)

/** Display + social profiles mapped onto the four existing agents. */
export const SOCIETY = {
  scout: {
    name: 'Scout',
    archetype: 'The Playful Companion',
    traits: ['extroverted', 'optimistic', 'curious', 'energetic'],
    sociability: 0.92,
    initiate: 0.88,
    joinChance: 0.72,
    stayWithFriend: 0.4,
    speakWeight: 1.35,
    preferred: ['nova', 'ember', 'atlas'],
    close: ['nova', 'ember'],
  },
  nova: {
    name: 'Lumi',
    archetype: 'The Dreamer',
    traits: ['gentle', 'imaginative', 'sensitive', 'observant'],
    sociability: 0.72,
    initiate: 0.48,
    joinChance: 0.58,
    stayWithFriend: 0.82,
    speakWeight: 1,
    preferred: ['ember', 'scout'],
    close: ['ember'],
  },
  atlas: {
    name: 'Otto',
    archetype: 'The Thinker',
    traits: ['analytical', 'introverted', 'logical', 'thoughtful'],
    sociability: 0.38,
    initiate: 0.22,
    joinChance: 0.34,
    stayWithFriend: 0.45,
    speakWeight: 0.7,
    preferred: ['scout', 'nova'],
    close: [],
  },
  ember: {
    name: 'Bao',
    archetype: 'The Gentle Soul',
    traits: ['shy', 'warm', 'humorous', 'introverted'],
    sociability: 0.55,
    initiate: 0.28,
    joinChance: 0.42,
    stayWithFriend: 0.88,
    speakWeight: 0.85,
    preferred: ['nova'],
    close: ['nova'],
  },
}

/** Recurring social meetings. Members use existing agent ids. */
export const MEETINGS = [
  {
    id: 'morning_walk',
    label: 'Morning Walk',
    members: ['scout', 'nova', 'ember'],
    phases: ['morning'],
    period: [160, 280],
    skipChance: 0.18,
    lateChance: 0.28,
    place: 'lake',
    topic: 'morning_walk',
    activity: 'Walking, chatting, sharing discoveries',
  },
  {
    id: 'evening_talk',
    label: 'Evening Discussion',
    members: ['scout', 'atlas', 'nova'],
    phases: ['evening'],
    period: [200, 360],
    skipChance: 0.22,
    lateChance: 0.32,
    place: 'gather',
    topic: 'evening_talk',
    activity: 'Environment, discoveries, and ideas',
  },
  {
    id: 'quiet_time',
    label: 'Quiet Time',
    members: ['nova', 'ember'],
    phases: ['day', 'afternoon', 'evening'],
    period: [240, 420],
    skipChance: 0.12,
    lateChance: 0.2,
    place: 'quiet',
    topic: 'quiet_friends',
    activity: 'Sitting together, quiet conversation',
  },
]

function emptyBond() {
  return { warmth: 0.35, meets: 0, lastTopic: null, lastAt: 0, shared: [] }
}

function defaultGraph() {
  const bonds = {}
  for (let i = 0; i < IDS.length; i += 1) {
    for (let j = i + 1; j < IDS.length; j += 1) {
      const a = IDS[i]
      const b = IDS[j]
      const key = pairKey(a, b)
      const close =
        SOCIETY[a].close.includes(b) || SOCIETY[b].close.includes(a)
      bonds[key] = {
        ...emptyBond(),
        warmth: close ? 0.72 : 0.32,
      }
    }
  }
  // Lumi ↔ Bao start especially close.
  bonds[pairKey('nova', 'ember')].warmth = 0.84
  return {
    version: 1,
    bonds,
    meetings: Object.fromEntries(MEETINGS.map((m) => [m.id, { count: 0, lastAt: 0 }])),
    lastInteraction: Object.fromEntries(IDS.map((id) => [id, null])),
  }
}

function loadGraph() {
  try {
    if (typeof localStorage === 'undefined') return defaultGraph()
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return defaultGraph()
    const parsed = JSON.parse(raw)
    const base = defaultGraph()
    if (!parsed?.bonds) return base
    for (const key of Object.keys(base.bonds)) {
      if (parsed.bonds[key]) base.bonds[key] = { ...base.bonds[key], ...parsed.bonds[key] }
    }
    if (parsed.meetings) {
      for (const id of Object.keys(base.meetings)) {
        if (parsed.meetings[id]) base.meetings[id] = { ...base.meetings[id], ...parsed.meetings[id] }
      }
    }
    if (parsed.lastInteraction) base.lastInteraction = { ...base.lastInteraction, ...parsed.lastInteraction }
    return base
  } catch {
    return defaultGraph()
  }
}

function saveGraph(graph) {
  try {
    if (typeof localStorage === 'undefined') return
    localStorage.setItem(STORAGE_KEY, JSON.stringify(graph))
  } catch {
    /* ignore quota / private mode */
  }
}

export function createSociety() {
  const graph = loadGraph()
  const meetingWait = Object.fromEntries(
    MEETINGS.map((m) => [m.id, m.period[0] + Math.random() * (m.period[1] - m.period[0])]),
  )
  let dirty = false
  let saveAt = 0

  const bond = (a, b) => {
    const key = pairKey(a, b)
    if (!graph.bonds[key]) graph.bonds[key] = emptyBond()
    return graph.bonds[key]
  }

  const warmth = (a, b) => bond(a, b).warmth

  const flush = (clock) => {
    if (!dirty || clock < saveAt) return
    dirty = false
    saveGraph(graph)
  }

  const markDirty = (clock) => {
    dirty = true
    saveAt = clock + 4
  }

  /**
   * After a finished encounter, grow warmth and remember the topic.
   * Interrupted chats still count lightly.
   */
  const recordEncounter = (memberIds, topic, clock, done) => {
    const ids = memberIds.slice()
    for (const id of ids) {
      graph.lastInteraction[id] = { with: ids.filter((x) => x !== id), topic, at: clock }
    }
    for (let i = 0; i < ids.length; i += 1) {
      for (let j = i + 1; j < ids.length; j += 1) {
        const edge = bond(ids[i], ids[j])
        edge.meets += 1
        edge.lastTopic = topic
        edge.lastAt = clock
        const gain = done ? 0.045 + Math.random() * 0.03 : 0.012
        edge.warmth = Math.min(1, edge.warmth + gain)
        if (topic && !edge.shared.includes(topic)) {
          edge.shared.push(topic)
          if (edge.shared.length > 8) edge.shared.shift()
        }
      }
    }
    markDirty(clock)
  }

  const recordMeeting = (meetingId, clock) => {
    const row = graph.meetings[meetingId] ?? { count: 0, lastAt: 0 }
    row.count += 1
    row.lastAt = clock
    graph.meetings[meetingId] = row
    markDirty(clock)
  }

  /** Weight for A choosing to approach B. */
  const approachWeight = (a, b) => {
    const sa = SOCIETY[a]
    const sb = SOCIETY[b]
    if (!sa || !sb) return 0
    const friend = sa.preferred.includes(b) ? 1.55 : 1
    const close = sa.close.includes(b) || sb.close.includes(a) ? 1.35 : 1
    const rel = 0.55 + warmth(a, b)
    return sa.initiate * sa.sociability * friend * close * rel * sb.sociability
  }

  /** Chance a third agent joins an open pair chat. */
  const willJoin = (joinerId, memberIds) => {
    const s = SOCIETY[joinerId]
    if (!s) return false
    const avgWarm =
      memberIds.reduce((sum, id) => sum + warmth(joinerId, id), 0) / Math.max(1, memberIds.length)
    const prefer = memberIds.some((id) => s.preferred.includes(id) || s.close.includes(id))
    const chance = s.joinChance * (0.55 + avgWarm) * (prefer ? 1.35 : 0.85) * s.sociability
    return Math.random() < Math.min(0.85, chance)
  }

  /** Should this personality stay with a friend after chatting instead of roaming off? */
  const lingerChance = (id, peerId) => {
    const s = SOCIETY[id]
    if (!s) return 0
    const boost = s.close.includes(peerId) || warmth(id, peerId) > 0.65 ? 1.25 : 1
    return Math.min(0.9, s.stayWithFriend * boost)
  }

  /**
   * Pick the best free pair to meet. Returns { a, b, score } or null.
   * `agents` is [{ id, free, dir }] with free boolean.
   */
  const pickPair = (agents) => {
    const ready = agents.filter((item) => item.free)
    if (ready.length < 2) return null
    let best = null
    for (let i = 0; i < ready.length; i += 1) {
      for (let j = i + 1; j < ready.length; j += 1) {
        const a = ready[i]
        const b = ready[j]
        const social = (approachWeight(a.id, b.id) + approachWeight(b.id, a.id)) * 0.5
        if (social < 0.12) continue
        const distBoost = 1 / (0.35 + (a.dist ?? 1))
        const score = social * distBoost * (0.85 + Math.random() * 0.3)
        if (!best || score > best.score) best = { a: a.id, b: b.id, score, dist: a.dist }
      }
    }
    return best
  }

  /** Advance recurring meeting clocks (call every frame). */
  const advanceMeetings = (dt) => {
    for (const meeting of MEETINGS) meetingWait[meeting.id] -= dt
  }

  /** If a meeting is due for this phase and enough members are free, return a plan. */
  const pollMeeting = (clock, phase, freeIds) => {
    flush(clock)
    const phaseKey = phase === 'afternoon' ? 'day' : phase
    for (const meeting of MEETINGS) {
      if (meetingWait[meeting.id] > 0) continue
      meetingWait[meeting.id] =
        meeting.period[0] + Math.random() * (meeting.period[1] - meeting.period[0])
      if (!meeting.phases.includes(phaseKey) && !(phaseKey === 'day' && meeting.phases.includes('afternoon'))) {
        continue
      }
      const present = []
      for (const id of meeting.members) {
        if (!freeIds.includes(id)) continue
        if (Math.random() < meeting.skipChance) continue
        present.push(id)
      }
      if (present.length < 2) continue
      // Sometimes start with two; late arrivals join later via normal social scan.
      let starters = present
      if (present.length > 2 && Math.random() < meeting.lateChance) {
        starters = present.slice(0, 2)
      }
      return { meeting, members: starters }
    }
    return null
  }

  const inspectFor = (id) => {
    const s = SOCIETY[id]
    if (!s) return null
    const friends = IDS.filter((other) => other !== id)
      .map((other) => ({
        id: other,
        name: SOCIETY[other].name,
        warmth: Math.round(warmth(id, other) * 100),
        meets: bond(id, other).meets,
        lastTopic: bond(id, other).lastTopic,
      }))
      .sort((a, b) => b.warmth - a.warmth)
    const last = graph.lastInteraction[id]
    return {
      name: s.name,
      archetype: s.archetype,
      traits: s.traits.join(', '),
      sociability: `${Math.round(s.sociability * 100)}%`,
      closest: friends[0] ? `${friends[0].name} (${friends[0].warmth}%)` : '—',
      friendships: friends.map((f) => `${f.name} ${f.warmth}%`).join(' · '),
      lastChat: last
        ? `${(last.with ?? []).map((x) => SOCIETY[x]?.name ?? x).join(', ')} · ${last.topic ?? 'chat'}`
        : 'none yet',
      meetings: MEETINGS.filter((m) => m.members.includes(id))
        .map((m) => `${m.label}×${graph.meetings[m.id]?.count ?? 0}`)
        .join(' · '),
    }
  }

  const snapshot = () => ({
    bonds: { ...graph.bonds },
    meetings: { ...graph.meetings },
    wait: { ...meetingWait },
  })

  return {
    SOCIETY,
    MEETINGS,
    warmth,
    approachWeight,
    willJoin,
    lingerChance,
    pickPair,
    advanceMeetings,
    pollMeeting,
    recordEncounter,
    recordMeeting,
    inspectFor,
    snapshot,
    flush,
  }
}

export function societyName(id) {
  return SOCIETY[id]?.name ?? id
}

export function societyArchetype(id) {
  return SOCIETY[id]?.archetype ?? ''
}
