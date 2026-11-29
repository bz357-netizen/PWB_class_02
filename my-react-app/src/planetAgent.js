import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { buildCharacter } from './agentDesigns.js'
import { PLANET_RADIUS } from './planet.js'
import { capsuleRadius, createWalker, isWater } from './planetWalker.js'
import {
  NAMES,
  SELF_BASELINE,
  buildEncounter,
  createMemory,
  envReaction,
  pickSelfTalk,
  readTime,
  weatherReply,
} from './companionDialogue.js'
import { dayPhase, manhattanEnv } from './manhattanEnv.js'
import {
  announceKey,
  applyEnvTransition,
  arriveIfClose,
  createEnvState,
  envClip,
  envSpeedMul,
  nextEnvMode,
  shouldSeek,
  shouldWander,
} from './agentEnvBehavior.js'
import { SOCIETY, createSociety } from './agentSociety.js'

const MODEL_URL = `${import.meta.env.BASE_URL}models/RobotExpressive.glb`

export const AGENT_DESIGNS = [
  { id: 'scout', name: 'Scout', color: '#239bd0', role: 'The Playful Companion', description: 'Glossy blue shell, floppy ears, and luminous eyes.' },
  { id: 'nova', name: 'Lumi', color: '#8c65c3', role: 'The Dreamer', description: 'Long ears, a crystal heart, and a creative toolkit.' },
  { id: 'atlas', name: 'Otto', color: '#858c78', role: 'The Thinker', description: 'Twin cameras, exposed actuators, and rugged armor.' },
  { id: 'ember', name: 'Bao', color: '#aa3c60', role: 'The Gentle Soul', description: 'Warm eyes, a little muzzle, and a stitched berry scarf.' },
]
export const agentDesign = (id) => AGENT_DESIGNS.find(item => item.id === id) ?? AGENT_DESIGNS[0]

/**
 * How each companion carries itself while nobody is talking to it.
 * speed: walking pace multiplier. every: seconds between idle gestures.
 * pause: how long it stops to look around. chance: odds a gesture beats a pause.
 * Sociability fields feed the society layer (who starts chats, who joins, who lingers).
 */
export const AGENT_PERSONALITY = {
  scout: {
    speed: 1.15,
    emotes: ['Jump', 'Wave', 'ThumbsUp', 'Punch'],
    every: [4, 8],
    pause: [0.8, 1.6],
    chance: 0.8,
    ...SOCIETY.scout,
  },
  nova: {
    speed: 0.85,
    emotes: ['Yes', 'Wave', 'ThumbsUp'],
    every: [6, 11],
    pause: [2.5, 4.5],
    chance: 0.45,
    ...SOCIETY.nova,
  },
  atlas: {
    speed: 1,
    emotes: ['Yes', 'No'],
    every: [10, 18],
    pause: [1, 2],
    chance: 0.3,
    ...SOCIETY.atlas,
  },
  ember: {
    speed: 0.8,
    emotes: ['Wave', 'ThumbsUp'],
    every: [10, 16],
    pause: [2, 3.5],
    chance: 0.3,
    ...SOCIETY.ember,
  },
}

export const AGENT_MODES = [
  { id: 'walk', label: 'Walk', clip: 'Walking' },
  { id: 'run', label: 'Run', clip: 'Running' },
  { id: 'idle', label: 'Idle', clip: 'Idle' },
  { id: 'dance', label: 'Dance', clip: 'Dance' },
  { id: 'sit', label: 'Sit', clip: 'Sitting' },
]

export const FOLLOW_MODES = [
  { id: 'robot', label: 'Companion' },
  { id: 'free', label: 'Free' },
]

export const AGENT_EMOTES = ['Jump', 'Yes', 'No', 'Wave', 'Punch', 'ThumbsUp']

export const AGENT_EXPRESSIONS = [
  { key: 'planetAgentAngry', morph: 'Angry', label: 'Angry' },
  { key: 'planetAgentSurprised', morph: 'Surprised', label: 'Surprised' },
  { key: 'planetAgentSad', morph: 'Sad', label: 'Sad' },
]

/** Messenger-style clothing slots. Kept so older saved worlds still restore. */
export const LOOK_SLOTS = [
  { id: 'head', label: 'Head' },
  { id: 'body', label: 'Body' },
  { id: 'legs', label: 'Legs' },
  { id: 'feet', label: 'Feet' },
]

/** Toy palettes. Kept so older saved worlds still restore. */
export const LOOK_SWATCHES = [
  { id: 'factory', label: 'Factory', main: '#c26a0a', trim: '#5f5e55', ink: '#0c0c0c' },
  { id: 'cream', label: 'Cream', main: '#f3ead3', trim: '#7b8486', ink: '#1e2b2b' },
  { id: 'sun', label: 'Sun', main: '#e9b44c', trim: '#5f5e55', ink: '#1e2b2b' },
  { id: 'roof', label: 'Roof', main: '#e07a5f', trim: '#f7f3e8', ink: '#1e2b2b' },
  { id: 'teal', label: 'Teal', main: '#5b8e9d', trim: '#3a4646', ink: '#1e2b2b' },
  { id: 'leaf', label: 'Leaf', main: '#4f9158', trim: '#8a6a4f', ink: '#1e2b2b' },
  { id: 'ink', label: 'Ink', main: '#1e2b2b', trim: '#d9d3c3', ink: '#0c0c0c' },
  { id: 'paper', label: 'Paper', main: '#f7f3e8', trim: '#c47a1a', ink: '#1e2b2b' },
]

export function defaultAgentLook() {
  return { head: 0, body: 0, legs: 0, feet: 0 }
}

export function cycleAgentLook(look, slot, dir) {
  const n = LOOK_SWATCHES.length
  const next = { ...defaultAgentLook(), ...look }
  const now = ((next[slot] ?? 0) + dir) % n
  next[slot] = now < 0 ? now + n : now
  return next
}

export function createAgentParams() {
  return {
    planetAgent: true,
    planetAgentDesign: 'scout',
    planetAgentMode: 'walk',
    planetAgentAuto: true,
    planetFollow: 'free',
    planetAgentSize: 0.5,
    planetAgentSpeed: 1,
    planetAgentEmote: null,
    planetAgentAngry: 0,
    planetAgentSurprised: 0,
    planetAgentSad: 0,
    planetAgentLook: defaultAgentLook(),
    planetAgentChatter: true,
  }
}

const RUN_FACTOR = 2.6
const between = ([low, high]) => low + Math.random() * (high - low)
const ROAM_MODE = AGENT_MODES[0]

// Social tuning. Distances are arc lengths on the planet surface, in world units.
const ENCOUNTER_RANGE = 2.1 // two companions this close may stop and chat
const GROUP_RANGE = 3.4 // a third companion this close may join
const STOP_DISTANCE = 1.2 // how near they stand while talking
const NUDGE_RANGE = 9 // if nobody has met for a while, a nearby pair is drawn together
const SESSION_LIMIT = 45 // hard cap on one conversation, seconds
const MAX_BUBBLES = 3 // lines (spoken or thought) alive at once, across the scene
const TURN_RATE = 5.5
const WALK_TURN_RATE = 2.6

const tmpA = new THREE.Vector3()
const tmpB = new THREE.Vector3()
const tmpC = new THREE.Vector3()
const arc = (a, b) => Math.acos(Math.min(1, Math.max(-1, a.dot(b)))) * PLANET_RADIUS

/** Turns the walker's heading toward a point on the sphere, at most `rate` rad/s. */
function turnToward(walker, target, dt, rate) {
  tmpA.copy(target).addScaledVector(walker.dir, -target.dot(walker.dir))
  if (tmpA.lengthSq() < 1e-8) return
  tmpA.normalize()
  tmpB.crossVectors(walker.forward, tmpA)
  const angle = Math.atan2(tmpB.dot(walker.dir), walker.forward.dot(tmpA))
  const turn = Math.max(-rate * dt, Math.min(rate * dt, angle))
  walker.forward.applyAxisAngle(walker.dir, turn)
  walker.forward.addScaledVector(walker.dir, -walker.forward.dot(walker.dir)).normalize()
}

/**
 * All four custom companions live on the planet at once. Each has its own body, walker,
 * mixer and personality, and each keeps roaming on its own. One of them is "focused" (the one
 * you picked or clicked): the camera, talk panel, mode, expression sliders, emotes and the
 * road driver follow that one. The other three never stop exploring.
 */
export function createPlanetAgent() {
  const root = new THREE.Group()
  root.visible = false

  const agents = AGENT_DESIGNS.map((entry, index) => ({
    id: entry.id,
    index,
    personality: AGENT_PERSONALITY[entry.id],
    group: new THREE.Group(),
    walker: createWalker(),
    model: null,
    mixer: null,
    face: null,
    design: null,
    height: 1,
    floor: 0,
    actions: {},
    active: null,
    baseClip: 'Walking',
    emoting: false,
    autoTimer: 4 + Math.random() * 6,
    autoPause: 0,
    appliedSize: -1,
    seated: false,
    walking: false,
    talking: false,
    heldFlip: null,
    feet: [],
    env: createEnvState(entry.id),
    // Social state. `social` is { phase: 'approach' | 'talk', look: Vector3 } while in an encounter.
    social: null,
    cooldown: 8 + Math.random() * 14,
    selfTimer: 6 + Math.random() * 12,
    eventCool: { car: 0, lost: 0 },
    eventTimer: 1,
    wasTalking: false,
    mood: { Angry: 0, Surprised: 0, Sad: 0 },
    moodTarget: { Angry: 0, Surprised: 0, Sad: 0 },
    moodHold: 0,
    movable: true,
  }))
  for (const agent of agents) {
    agent.group.name = `agent-${agent.id}`
    root.add(agent.group)
  }

  let template = null
  let disposed = false
  let focusId = agents[0].id
  let talkingFlag = false
  let lastEmoteId = null

  const byId = (id) => agents.find((agent) => agent.id === id) ?? agents[0]

  const fadeTo = (agent, name, duration = 0.35) => {
    const next = agent.actions[name]
    if (!next || next === agent.active) return
    const prev = agent.active
    agent.active = next
    if (prev) prev.fadeOut(duration)
    next.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).fadeIn(duration).play()
  }

  const playEmote = (agent, name) => {
    if (!agent.actions[name]) return
    agent.emoting = true
    if (agent.actions[name] === agent.active) agent.active.reset().play()
    else fadeTo(agent, name, 0.2)
  }

  new GLTFLoader().load(MODEL_URL, (gltf) => {
    if (disposed) {
      gltf.scene.traverse(o => { if(o.isMesh) { o.geometry.dispose(); [].concat(o.material).forEach(m => m.dispose()) } })
      return
    }
    template = gltf.scene
    for (const agent of agents) {
      const instance = clone(template)
      const custom = buildCharacter(instance, agent.index)
      instance.updateMatrixWorld(true)
      const bounds = new THREE.Box3()
      instance.traverse(o => { if (o.isMesh && o.visible) bounds.union(new THREE.Box3().setFromObject(o)) })
      const animation = new THREE.AnimationMixer(instance)
      const clips = {}
      for (const clip of gltf.animations) {
        const action = animation.clipAction(clip)
        clips[clip.name] = action
        if (AGENT_EMOTES.includes(clip.name) || ['Death', 'Sitting', 'Standing'].includes(clip.name)) {
          action.clampWhenFinished = true
          action.loop = THREE.LoopOnce
        }
      }
      animation.addEventListener('finished', event => {
        if (!agent.emoting || event.action !== agent.active) return
        agent.emoting = false
        fadeTo(agent, agent.baseClip, 0.25)
      })
      agent.model = instance
      agent.design = custom
      agent.mixer = animation
      agent.actions = clips
      agent.height = Math.max(.01, bounds.max.y - bounds.min.y)
      agent.floor = bounds.min.y
      agent.face = instance.getObjectByName('Head_4')
      instance.traverse(object => {
        if (object.isBone && /^Foot\.?[LR]$/.test(object.name)) agent.feet.push({ bone: object, position: object.position.clone(), quaternion: object.quaternion.clone() })
      })
      agent.group.add(instance)
      fadeTo(agent, agent.baseClip, 0)
    }
  }, undefined, error => console.error('Companion model failed to load', error))

  /** Puts the four companions beside neighbouring houses so they start near each other. */
  const seatAll = (allWalls) => {
    // Only houses whose doorstep can be walked to: a house out on the water has no such spot.
    const walls = allWalls?.filter((wall) => wall.reachable !== false)
    if (!walls?.length) return
    const anchor = walls[0].dir
    const nearest = walls
      .map((wall) => ({ wall, near: wall.dir.dot(anchor) }))
      .sort((a, b) => b.near - a.near)
      .map((item) => item.wall)
    agents.forEach((agent, index) => {
      const wall = nearest[Math.min(index * 2, nearest.length - 1)]
      const at = wall.entrance
        ? wall.entrance.clone()
        : wall.dir
            .clone()
            .addScaledVector(wall.forward, -(wall.halfZ + 0.55) / PLANET_RADIUS)
            .normalize()
      agent.walker.start(at, wall.forward)
      agent.seated = true
    })
  }

  const updateOne = (agent, dt, params, surface, ctx) => {
    const { walls, trunks, cars, mode, moving, auto, focused, drive, town, envSnap } = ctx
    const personality = agent.personality
    const envState = agent.env

    const size = params.planetAgentSize ?? 0.5
    if (size !== agent.appliedSize) {
      agent.appliedSize = size
      const scale = size / agent.height
      agent.model.scale.setScalar(scale)
      agent.model.position.y = -agent.floor * scale
    }

    // The road driver (`drive`: { mode, flip, goal, run }) only ever steers the focused companion.
    // Needs walker.stepAlong, which not every walker build provides yet.
    const controlled = focused && drive?.mode === 'walk' && typeof agent.walker.stepAlong === 'function'
    if (!controlled) agent.heldFlip = null

    const holding = agent.social?.phase === 'talk'
    const approaching = agent.social?.phase === 'approach'
    if (envState.wakeHold > 0) envState.wakeHold -= dt

    // Environment goals (shelter / rest) for everyone who is not road-driven.
    const seeking = !controlled && shouldSeek(envState)
    const roaming = !controlled && shouldWander(envState) && moving
    const parked =
      !controlled &&
      (envState.mode === 'sheltering' || envState.mode === 'resting' || envState.mode === 'exposed') &&
      envState.wakeHold <= 0

    if (!controlled && auto && roaming && !agent.emoting && !agent.talking && !agent.social) {
      if (agent.autoPause > 0) {
        agent.autoPause -= dt
        if (agent.autoPause <= 0) agent.autoTimer = between(personality.every)
      } else {
        agent.autoTimer -= dt
        if (agent.autoTimer <= 0) {
          if (Math.random() < personality.chance) {
            playEmote(agent, personality.emotes[Math.floor(Math.random() * personality.emotes.length)])
            agent.autoTimer = between(personality.every)
          } else {
            agent.autoPause = between(personality.pause)
          }
        }
      }
    }

    const guide = controlled ? town?.guide?.(agent.walker.dir, drive.goal, drive.flip === true) : null
    const atEnd = guide?.status === 'dead-end' || guide?.arrived === true
    const stepping = controlled && !agent.emoting && !agent.talking && !atEnd
    const wakingWalk = envState.wakeHold > 0 && agent.talking
    const walking =
      stepping ||
      seeking ||
      (!controlled && approaching && !agent.emoting && !agent.talking) ||
      (!controlled && roaming && !agent.emoting && agent.autoPause <= 0 && !agent.talking && !agent.social) ||
      wakingWalk
    agent.walking = walking && !parked
    const running = mode.id === 'run' || (controlled && drive?.run === true)
    const envWant = envClip(envState, agent.walking)
    const wantClip = envWant
      ? envWant
      : stepping
        ? running
          ? 'Running'
          : 'Walking'
        : walking
          ? mode.clip
          : moving
            ? 'Idle'
            : mode.clip
    // Never use Death / collapse as rest. Sitting and Idle are the only quiet poses.
    const safeClip = wantClip === 'Death' ? 'Idle' : wantClip
    if (safeClip !== agent.baseClip) {
      agent.baseClip = safeClip
      if (!agent.emoting) fadeTo(agent, agent.baseClip)
    }

    const envMul = envSpeedMul(envSnap, agent.id)
    const speed =
      (params.planetAgentSpeed ?? 1) * personality.speed * envMul * (running ? RUN_FACTOR : 1)
    const collision = {
      walls,
      trunks,
      cars,
      capsuleRadius: capsuleRadius(params.planetAgentSize),
      speed,
    }
    if (stepping) {
      if (guide?.heading) agent.walker.stepAlong(dt, speed * dt, guide.heading, params, collision)
      else {
        if (agent.heldFlip !== null && agent.heldFlip !== (drive.flip === true)) {
          agent.walker.forward.applyAxisAngle(agent.walker.dir, Math.PI)
          agent.walker.forward.addScaledVector(agent.walker.dir, -agent.walker.forward.dot(agent.walker.dir)).normalize()
        }
        agent.heldFlip = drive.flip === true
        agent.walker.stepAlong(dt, speed * dt, agent.walker.forward, params, collision)
      }
    } else if (seeking && envState.target) {
      turnToward(agent.walker, envState.target, dt, WALK_TURN_RATE)
      agent.walker.step(dt, speed * dt, params, 0.12, collision)
      arriveIfClose(envState, agent.walker.dir)
    } else if (walking && !parked) {
      if (approaching) turnToward(agent.walker, agent.social.look, dt, WALK_TURN_RATE)
      agent.walker.step(dt, speed * dt, params, approaching ? 0.15 : 1, collision)
    } else if (holding && agent.social.look) {
      turnToward(agent.walker, agent.social.look, dt, TURN_RATE)
    } else if (parked && envState.target) {
      turnToward(agent.walker, envState.target, dt, TURN_RATE * 0.6)
    }
    agent.walker.place(agent.group, dt, params, surface, collision)

    // Line-driven expressions ease in and out; the focused companion also honours the sliders.
    if (agent.moodHold > 0) agent.moodHold -= dt
    else for (const key of Object.keys(agent.moodTarget)) agent.moodTarget[key] = 0
    for (const key of Object.keys(agent.mood)) {
      agent.mood[key] = THREE.MathUtils.damp(agent.mood[key], agent.moodTarget[key], 6, dt)
    }
    if (agent.face?.morphTargetDictionary) {
      for (const expression of AGENT_EXPRESSIONS) {
        const index = agent.face.morphTargetDictionary[expression.morph]
        if (index === undefined) continue
        const slider = focused ? (params[expression.key] ?? 0) : 0
        agent.face.morphTargetInfluences[index] = Math.max(slider, agent.mood[expression.morph] ?? 0)
      }
    }

    agent.mixer.update(dt)
    agent.design?.update(agent.mixer.time)
    if (agent.talking) {
      for (const foot of agent.feet) {
        foot.bone.position.copy(foot.position)
        foot.bone.quaternion.copy(foot.quaternion)
      }
    }

    return {
      controlled,
      guide,
    }
  }

  // -------------------------------------------------------------------------------------------
  // Social layer: encounters, self-talk and event reactions. It is driven by the frame clock
  // (no timers), so nothing can outlive the scene and nothing keeps running while it is hidden.
  // -------------------------------------------------------------------------------------------
  const memory = createMemory()
  const society = createSociety()
  const world = { walls: [], cars: [], trunks: [] }
  const pairCooldown = new Map()
  const poked = {}
  const pending = []
  const bubbleEnds = []
  let listener = null
  let session = null
  let clock = 0
  // Short first wait so visitors see an encounter soon; later cooldowns stay longer.
  let sessionCooldown = between([6, 12])
  let nudgeTimer = between([14, 24])
  let scanTimer = 0
  let lastWeather = null
  let lastPhase = null
  let lastSelf = 0
  let ambient = true
  let weather = 'clear'
  let hour = 12
  let envSnap = manhattanEnv.snapshot()
  let claimedShelters = new Map()

  const emit = (event) => listener?.(event)
  const pairKey = (a, b) => (a < b ? `${a}+${b}` : `${b}+${a}`)

  /** Focal point for a recurring meeting: lake shore, tree shade, or group midpoint. */
  const meetingFocus = (place, members) => {
    const mid = new THREE.Vector3()
    for (const member of members) mid.add(member.walker.dir)
    if (members.length) mid.normalize()
    else mid.set(0, 1, 0)
    if (place === 'lake') {
      for (const wall of world.walls ?? []) {
        if (!wall?.dir) continue
        // Prefer dry doorsteps near water-marked houses if present; else stay near the group.
        if (wall.kind === 'water' || wall.terrain === 'water') continue
      }
      // Nudge toward the equator-ish horizon from the group so walks feel lakeside-ish.
      return mid.clone().add(new THREE.Vector3(0.15, -0.05, 0.1)).normalize()
    }
    if (place === 'quiet') {
      let best = null
      let bestDot = -1
      for (const trunk of world.trunks ?? []) {
        if (!trunk?.dir) continue
        const d = trunk.dir.dot(mid)
        if (d > bestDot) {
          bestDot = d
          best = trunk.dir
        }
      }
      return best ? best.clone() : mid
    }
    return mid
  }
  const liveBubbles = () => {
    for (let i = bubbleEnds.length - 1; i >= 0; i -= 1) if (bubbleEnds[i] <= clock) bubbleEnds.splice(i, 1)
    return bubbleEnds.length
  }

  const setMood = (agent, express, seconds) => {
    for (const key of Object.keys(agent.moodTarget)) agent.moodTarget[key] = express?.[key] ?? 0
    agent.moodHold = Math.min(seconds, 3.5)
  }

  /** Puts a line over a companion's head and plays its gesture and expression. Returns seconds. */
  const speak = (agent, line, source, peers = []) => {
    const duration = readTime(line.text)
    bubbleEnds.push(clock + duration)
    if (line.gesture && agent.model && !agent.emoting) playEmote(agent, line.gesture)
    if (line.express) setMood(agent, line.express, duration)
    emit({ type: 'line', id: agent.id, kind: line.kind ?? 'say', text: line.text, duration, source, peers })
    return duration
  }

  const free = (agent) => agent.model && agent.movable && !agent.talking && !agent.social
  const nearList = (list, dir, reach) => list?.some((item) => item.dir && item.dir.dot(dir) > Math.cos(reach / PLANET_RADIUS))
  const dialogueCtx = (members) => {
    const lost = {}
    const nearCar = {}
    for (const agent of members) {
      lost[agent.id] = (agent.walker.debugState?.().stuck ?? 0) >= 3
      nearCar[agent.id] = nearList(world.cars, agent.walker.dir, 2)
    }
    return {
      weather,
      hour,
      phase: envSnap.phase,
      windy: envSnap.windy,
      isPreview: envSnap.isPreview,
      uncertain: envSnap.uncertain,
      liveConfirmed: envSnap.liveConfirmed,
      poked,
      lost,
      nearCar,
    }
  }

  const voiceEnvLine = (agent, kind, peers = []) => {
    if (!ambient || !free(agent) || liveBubbles() >= MAX_BUBBLES) return false
    const key = announceKey(envSnap, `${kind}:${agent.env.mode}`)
    if (agent.env.announced === key && kind !== 'sharing') return false
    const text = envReaction(agent.id, dialogueCtx([agent]), kind, memory)
    if (!text) return false
    agent.env.announced = key
    const express =
      kind === 'weather' && weather === 'storm'
        ? { Surprised: 0.5 }
        : kind === 'wind'
          ? { Surprised: 0.3 }
          : null
    const gesture = kind === 'wind' ? 'No' : kind === 'arrived' ? 'Yes' : kind === 'morning' || kind === 'phase' ? 'Wave' : null
    speak(agent, { text, express, gesture }, 'event', peers)
    lastSelf = clock
    return true
  }

  const faceAway = (agent, otherDir) => {
    const walker = agent.walker
    tmpC.copy(otherDir).addScaledVector(walker.dir, -otherDir.dot(walker.dir))
    if (tmpC.lengthSq() < 1e-8) return
    walker.forward.copy(tmpC).normalize().negate().applyAxisAngle(walker.dir, between([-0.7, 0.7]))
  }

  const endSession = (reason) => {
    const current = session
    if (!current) return
    session = null
    const done = reason === 'done'
    const ids = current.members.map((member) => member.id)
    society.recordEncounter(ids, current.plan?.topic ?? current.meeting?.topic ?? null, clock, done)
    if (done && current.meeting) society.recordMeeting(current.meeting.id, clock)
    for (const member of current.members) {
      member.social = null
      const peer = current.members.find((other) => other !== member)
      const linger = done && peer && Math.random() < society.lingerChance(member.id, peer.id)
      // Introverts / close friends often pause together before roaming again.
      member.cooldown = done
        ? linger
          ? between([8, 16])
          : between([28, 54]) * (1.15 - (SOCIETY[member.id]?.sociability ?? 0.5) * 0.35)
        : between([10, 20])
      member.autoPause = linger ? between([2.5, 5.5]) : 0
      member.autoTimer = between(member.personality.every)
      member.moodHold = 0
      if (done && peer && !linger) faceAway(member, peer.walker.dir)
    }
    for (let i = 0; i < current.members.length; i += 1) {
      for (let j = i + 1; j < current.members.length; j += 1) {
        const key = pairKey(current.members[i].id, current.members[j].id)
        const warm = society.warmth(current.members[i].id, current.members[j].id)
        pairCooldown.set(
          key,
          done ? between([55, 110]) * (1.25 - warm * 0.45) : between([22, 40]),
        )
      }
    }
    sessionCooldown = done ? between([10, 20]) : between([6, 10])
    nudgeTimer = between([40, 75])
    if (!done) emit({ type: 'cancel', ids, source: 'encounter' })
    emit({
      type: 'encounter',
      phase: 'end',
      members: ids,
      reason,
      meeting: current.meeting?.id ?? null,
      topic: current.plan?.topic ?? null,
    })
    society.flush(clock)
  }

  const startSession = (members, options = {}) => {
    const ids = members.map((member) => member.id)
    const forceTopic = options.topic ?? null
    const plan = buildEncounter(ids, dialogueCtx(members), memory, forceTopic)
    if (!plan.lines.length) return false
    const focus = options.focus ?? null
    let longest = 0
    for (const member of members) {
      let target = null
      let best = Infinity
      for (const other of members) {
        if (other === member) continue
        const d = arc(member.walker.dir, other.walker.dir)
        if (d < best) {
          best = d
          target = other
        }
      }
      longest = Math.max(longest, best)
      // Small ring around a shared meeting focus so they do not stack.
      let lookDir = target.walker.dir
      if (focus) {
        const tangent = tmpC.crossVectors(focus, new THREE.Vector3(0, 1, 0))
        if (tangent.lengthSq() < 1e-8) tmpC.crossVectors(focus, new THREE.Vector3(1, 0, 0))
        tangent.normalize()
        lookDir = focus
          .clone()
          .addScaledVector(tangent, (member.index - 1.5) * 0.12)
          .normalize()
      }
      member.social = {
        phase: 'approach',
        target,
        look: new THREE.Vector3().copy(lookDir),
        stop: STOP_DISTANCE + Math.random() * 0.28 + (focus ? 0.15 : 0),
        meeting: options.meeting?.id ?? null,
      }
    }
    session = {
      members,
      ids,
      plan,
      meeting: options.meeting ?? null,
      focus,
      phase: 'gather',
      t: 0,
      limit: Math.min(26, 5 + longest * 1.4),
      index: -1,
      wait: 0.5,
      speaker: null,
    }
    emit({
      type: 'encounter',
      phase: 'start',
      members: ids,
      topic: plan.topic,
      meeting: options.meeting
        ? { id: options.meeting.id, label: options.meeting.label, activity: options.meeting.activity }
        : null,
    })
    return true
  }

  const separate = (members) => {
    for (let i = 0; i < members.length; i += 1) {
      for (let j = i + 1; j < members.length; j += 1) {
        const a = members[i].walker
        const b = members[j].walker
        const d = arc(a.dir, b.dir)
        if (d >= 0.7) continue
        tmpC.copy(a.dir).addScaledVector(b.dir, -a.dir.dot(b.dir))
        if (tmpC.lengthSq() < 1e-8) tmpC.set(0, 1, 0).cross(a.dir)
        tmpC.normalize()
        const push = ((0.7 - d) * 0.08) / PLANET_RADIUS
        a.dir.addScaledVector(tmpC, push).normalize()
        b.dir.addScaledVector(tmpC, -push).normalize()
        a.forward.addScaledVector(a.dir, -a.forward.dot(a.dir)).normalize()
        b.forward.addScaledVector(b.dir, -b.forward.dot(b.dir)).normalize()
      }
    }
  }

  const stepSession = (dt) => {
    const s = session
    s.t += dt
    // The user always wins: if anyone is being talked to (or taken over by the road driver),
    // the whole chat is dropped and everybody goes back to exploring.
    if (s.members.some((member) => member.talking || !member.movable)) return endSession('interrupted')
    if (s.t > SESSION_LIMIT + s.limit) return endSession('timeout')

    if (s.phase === 'gather') {
      let ready = true
      for (const member of s.members) {
        const social = member.social
        if (social.phase === 'approach') {
          if (arc(member.walker.dir, social.target.walker.dir) <= social.stop) {
            social.phase = 'talk'
            social.look = new THREE.Vector3().copy(social.target.walker.dir)
          } else ready = false
        } else social.look.copy(social.target.walker.dir)
      }
      if (ready) {
        s.phase = 'talk'
        s.wait = 0.45
      } else if (s.t > s.limit) {
        const close = s.members.every((member) => arc(member.walker.dir, member.social.target.walker.dir) < 2.9)
        if (!close) return endSession('gather-timeout')
        for (const member of s.members) {
          member.social.phase = 'talk'
          member.social.look = new THREE.Vector3().copy(member.social.target.walker.dir)
        }
        s.phase = 'talk'
        s.wait = 0.45
      }
      return
    }

    separate(s.members)
    for (const member of s.members) {
      const social = member.social
      const focus = s.speaker && s.speaker !== member ? s.speaker : social.target
      social.look.copy(focus.walker.dir)
    }
    s.wait -= dt
    if (s.wait > 0) return
    s.index += 1
    if (s.index >= s.plan.lines.length) return endSession('done')
    const line = s.plan.lines[s.index]
    const speaker = s.members.find((member) => member.id === line.who)
    if (!speaker) return
    s.speaker = speaker
    const seconds = speak(speaker, line, 'encounter', s.ids.filter((id) => id !== speaker.id))
    s.wait = seconds * 0.86 + 0.45
  }

  const scan = () => {
    const ready = agents.filter((agent) => free(agent) && agent.cooldown <= 0)
    if (ready.length < 2) return

    // Recurring society meetings (morning walk / evening talk / quiet time).
    const due = society.pollMeeting(clock, envSnap.phase, ready.map((agent) => agent.id))
    if (due) {
      const members = due.members.map((id) => byId(id)).filter((agent) => free(agent))
      if (members.length >= 2) {
        const focus = meetingFocus(due.meeting.place, members)
        if (startSession(members, { meeting: due.meeting, topic: due.meeting.topic, focus })) return
      }
    }

    const scored = []
    for (let i = 0; i < ready.length; i += 1) {
      for (let j = i + 1; j < ready.length; j += 1) {
        if ((pairCooldown.get(pairKey(ready[i].id, ready[j].id)) ?? 0) > 0) continue
        const d = arc(ready[i].walker.dir, ready[j].walker.dir)
        const weight =
          (society.approachWeight(ready[i].id, ready[j].id) +
            society.approachWeight(ready[j].id, ready[i].id)) *
          0.5
        scored.push({ a: ready[i], b: ready[j], d, weight })
      }
    }
    if (!scored.length) return
    scored.sort((p, q) => {
      const ps = p.weight / (0.4 + p.d)
      const qs = q.weight / (0.4 + q.d)
      return qs - ps || p.d - q.d
    })
    const best = scored[0]
    const meetChance = Math.min(0.92, 0.35 + best.weight * 0.55)
    const met = best.d < ENCOUNTER_RANGE && Math.random() < meetChance
    const nudged = nudgeTimer <= 0 && best.d < NUDGE_RANGE && best.weight > 0.2
    if (!met && !nudged) return

    // Prefer scripted friendships when the pair matches.
    let topic = null
    const ids = [best.a.id, best.b.id]
    if (ids.includes('scout') && ids.includes('atlas') && Math.random() < 0.55) topic = 'scout_otto'
    else if (ids.includes('nova') && ids.includes('ember') && Math.random() < 0.62) topic = 'quiet_friends'
    else if (ids.includes('nova') && ids.includes('atlas') && Math.random() < 0.5) topic = 'env_talk'

    const members = [best.a, best.b]
    const third = ready.find(
      (other) =>
        !members.includes(other) &&
        (arc(other.walker.dir, best.a.walker.dir) < GROUP_RANGE ||
          arc(other.walker.dir, best.b.walker.dir) < GROUP_RANGE) &&
        (pairCooldown.get(pairKey(other.id, best.a.id)) ?? 0) <= 0 &&
        (pairCooldown.get(pairKey(other.id, best.b.id)) ?? 0) <= 0 &&
        society.willJoin(other.id, ids),
    )
    if (third) {
      members.push(third)
      if (!topic && members.some((m) => m.id === 'nova') && members.some((m) => m.id === 'atlas')) topic = 'g_env'
    }
    startSession(members, { topic })
  }

  const selfTags = (agent, params, surface) => {
    const tags = { ...SELF_BASELINE[agent.id] }
    const dir = agent.walker.dir
    if (envSnap.phase === 'night') tags.night = 1.6
    if (envSnap.phase === 'morning') tags.idle = (tags.idle ?? 1) + 0.4
    if (isWater(dir, params, surface, 0)) tags.water = 4
    else {
      const ang = 1.3 / PLANET_RADIUS
      tmpC.copy(dir).multiplyScalar(Math.cos(ang)).addScaledVector(agent.walker.forward, Math.sin(ang)).normalize()
      if (isWater(tmpC, params, surface, 0)) tags.shore = 3
    }
    if (nearList(world.walls, dir, 1.7)) tags.house = 2.5
    if (nearList(world.cars, dir, 2)) tags.car = 5
    if ((agent.walker.debugState?.().stuck ?? 0) >= 3) tags.lost = 5
    if ((poked[agent.id] ?? 0) > 0) tags.human = 6
    // Only tag live weather when it is confirmed, or when Manual Preview is intentional.
    if (!envSnap.uncertain && weather !== 'clear') tags[`weather:${weather}`] = 2.2
    return tags
  }

  const selfTalk = (agent, tags, only) => {
    const pick = pickSelfTalk(agent.id, tags, memory, only)
    if (!pick) return false
    lastSelf = clock
    speak(agent, { text: pick.text, kind: pick.kind, express: pick.tag === 'tired' ? { Sad: 0.35 } : null }, 'self')
    return true
  }

  const socialStep = (dt, params, surface) => {
    clock += dt
    sessionCooldown -= dt
    nudgeTimer -= dt

    const wantAmbient = params.planetAgentChatter !== false
    if (wantAmbient !== ambient) {
      ambient = wantAmbient
      if (!ambient) {
        if (session) endSession('muted')
        pending.length = 0
      }
      emit({ type: ambient ? 'unmute' : 'mute' })
    }

    for (const [key, left] of pairCooldown) {
      if (left - dt <= 0) pairCooldown.delete(key)
      else pairCooldown.set(key, left - dt)
    }
    for (const agent of agents) {
      agent.cooldown -= dt
      agent.eventCool.car -= dt
      agent.eventCool.lost -= dt
      if (poked[agent.id] > 0) poked[agent.id] -= dt
      // Right after the user stops talking to one, it has something to say about it.
      if (agent.wasTalking && !agent.talking) {
        agent.selfTimer = between([5, 10])
        agent.cooldown = Math.max(agent.cooldown, 8)
      }
      agent.wasTalking = agent.talking
    }
    for (let i = pending.length - 1; i >= 0; i -= 1) {
      if (pending[i].at > clock) continue
      const [job] = pending.splice(i, 1)
      if (ambient) job.run()
    }

    if (!ambient) return

    // Meaningful weather / phase changes only ??never every poll tick.
    if (lastWeather !== null && weather !== lastWeather) {
      const speakers = agents.filter((agent) => free(agent)).sort(() => Math.random() - 0.5)
      if (speakers[0]) {
        const first = speakers[0]
        const kind = envSnap.uncertain ? 'weather' : envSnap.isPreview ? 'preview' : 'weather'
        pending.push({
          at: clock + between([1.2, 3.8]) + first.index * 0.7,
          run: () => voiceEnvLine(first, kind),
        })
        const second = speakers[1]
        if (second && Math.random() < 0.55 && !envSnap.uncertain) {
          pending.push({
            at: clock + between([5.5, 9]) + second.index * 0.4,
            run: () => {
              if (!free(second) || liveBubbles() >= MAX_BUBBLES) return
              const text = weatherReply(second.id, memory)
              if (text) speak(second, { text }, 'event', [first.id])
            },
          })
        }
      }
    }
    if (lastPhase !== null && lastPhase !== envSnap.phase) {
      for (const agent of agents) {
        if (envSnap.phase === 'night') {
          agent.env.delayUntil = clock + between(agent.env.personality.restDelay)
        } else if (envSnap.phase === 'morning') {
          agent.env.delayUntil = clock + between(agent.env.personality.wakeDelay)
        }
        pending.push({
          at: clock + between([2, 6]) + agent.index * 1.1,
          run: () => voiceEnvLine(agent, 'phase'),
        })
      }
    }
    if (lastWeather !== null && weather !== lastWeather) {
      // A real weather change clears seek delays so robots can react without waiting out an old timer.
      for (const agent of agents) {
        agent.env.delayUntil = Math.min(agent.env.delayUntil, clock + between([0.4, 1.8]) + agent.index * 0.55)
        agent.env.announced = null
      }
    }
    lastWeather = weather
    lastPhase = envSnap.phase

    // Assign shelter / rest goals with staggered delays. Rebuild claimed slots each pass.
    claimedShelters = new Map()
    for (const agent of agents) {
      if (agent.env.shelterKey && (agent.env.mode === 'sheltering' || agent.env.mode === 'resting' || agent.env.mode === 'seekShelter' || agent.env.mode === 'seekRest')) {
        claimedShelters.set(agent.env.shelterKey, (claimedShelters.get(agent.env.shelterKey) ?? 0) + 1)
      }
    }
    for (const agent of agents) {
      const talking = agent.talking
      const change = nextEnvMode(agent.env, envSnap, world.walls, agent.walker.dir, claimedShelters, clock, talking)
      if (change) {
        const before = agent.env.mode
        applyEnvTransition(agent.env, change, clock)
        if (change.mode === 'seekShelter' && before !== 'seekShelter') {
          pending.push({
            at: clock + between([0.4, 1.8]) + agent.index * 0.55,
            run: () => voiceEnvLine(agent, 'seeking'),
          })
        }
        if (change.mode === 'exposed' && before !== 'exposed') {
          pending.push({
            at: clock + between([0.6, 2]) + agent.index * 0.4,
            run: () => voiceEnvLine(agent, 'exposed'),
          })
        }
        if (change.mode === 'explore' && (before === 'resting' || before === 'sheltering')) {
          pending.push({
            at: clock + between([0.5, 2.5]) + agent.index * 0.7,
            run: () => voiceEnvLine(agent, 'phase'),
          })
        }
      }
      if (agent.env.arrived && (agent.env.mode === 'sheltering' || agent.env.mode === 'resting')) {
        if (agent.env.announced !== announceKey(envSnap, `arrived:${agent.env.mode}`)) {
          pending.push({
            at: clock + between([0.2, 1.4]) + agent.index * 0.5,
            run: () => voiceEnvLine(agent, agent.env.mode === 'resting' ? 'phase' : 'arrived'),
          })
        }
      }
      // Occasional snow / wind reactions while outdoors.
      if (free(agent) && agent.env.mode === 'explore') {
        agent.env.reactAt -= dt
        if (agent.env.reactAt <= 0) {
          agent.env.reactAt = between([10, 22]) + agent.index * 2
          if (envSnap.weather === 'snow' && Math.random() < agent.env.personality.snowChance) {
            pending.push({ at: clock + between([0.2, 1.5]), run: () => voiceEnvLine(agent, 'snow') })
          } else if (envSnap.windy && Math.random() < agent.env.personality.windChance) {
            pending.push({
              at: clock + between([0.2, 1.2]),
              run: () => {
                if (voiceEnvLine(agent, 'wind') && agent.model && !agent.emoting) playEmote(agent, 'No')
              },
            })
          }
        }
      }
    }

    // Short porch chat when two shelter under the same roof.
    if (!session && sessionCooldown <= 0) {
      for (let i = 0; i < agents.length; i += 1) {
        for (let j = i + 1; j < agents.length; j += 1) {
          const a = agents[i]
          const b = agents[j]
          if (a.env.mode !== 'sheltering' || b.env.mode !== 'sheltering') continue
          if (!a.env.shelterKey || a.env.shelterKey !== b.env.shelterKey) continue
          const key = pairKey(a.id, b.id)
          if (pairCooldown.has(key) || !free(a) || !free(b)) continue
          if (Math.random() > 0.08) continue
          pairCooldown.set(key, between([50, 90]))
          pending.push({
            at: clock + between([0.5, 2]),
            run: () => {
              if (!free(a) || liveBubbles() >= MAX_BUBBLES) return
              const raw = envReaction(a.id, dialogueCtx([a, b]), 'sharing', memory)
              const text = raw ? raw.replace('{peer}', NAMES[b.id] ?? 'friend') : null
              if (text) speak(a, { text }, 'event', [b.id])
            },
          })
        }
      }
    }

    society.advanceMeetings(dt)

    if (session) stepSession(dt)
    else if (sessionCooldown <= 0) {
      scanTimer -= dt
      if (scanTimer <= 0) {
        scanTimer = 0.3
        scan()
      }
    }

    for (const agent of agents) {
      if (!free(agent)) continue
      agent.eventTimer -= dt
      if (agent.eventTimer <= 0) {
        agent.eventTimer = 0.7
        if (liveBubbles() < 2 && clock - lastSelf >= 10) {
          if (agent.eventCool.car <= 0 && nearList(world.cars, agent.walker.dir, 1.6) && Math.random() < 0.2) {
            agent.eventCool.car = between([70, 120])
            if (selfTalk(agent, { car: 1 })) continue
          }
          if (agent.eventCool.lost <= 0 && (agent.walker.debugState?.().stuck ?? 0) >= 4 && Math.random() < 0.5) {
            agent.eventCool.lost = between([70, 120])
            if (selfTalk(agent, { lost: 1 })) continue
          }
        }
      }
      agent.selfTimer -= dt
      if (agent.selfTimer > 0) continue
      agent.selfTimer = 1.2
      if (liveBubbles() >= 2 || clock - lastSelf < 10) continue
      if (selfTalk(agent, selfTags(agent, params, surface))) agent.selfTimer = between([28, 55])
    }
  }

  /**
   * Call once per frame with the ground surface sampler.
   * `drive` is the road bar: `{ mode, flip, goal, run }`. `mode: 'walk'` makes the focused
   * companion follow the road. Returns the focused companion's road status.
   */
  const update = (dt, params, surface, town, drive) => {
    try {
      return updateInner(dt, params, surface, town, drive)
    } catch (error) {
      console.error('[companions] update failed', error)
      if (typeof window !== 'undefined') window.__agentUpdateError = String(error?.stack ?? error)
      return { controlled: false, visible: root.visible, status: 'error' }
    }
  }

  const updateInner = (dt, params, surface, town, drive) => {
    focusId = agentDesign(params.planetAgentDesign).id
    const ready = agents.every((agent) => agent.model)
    root.visible = params.planetAgent !== false && ready
    if (!ready || params.planetAgent === false) {
      if (session) endSession('hidden')
      pending.length = 0
      for (const agent of agents) {
        agent.walking = false
        agent.heldFlip = null
        agent.social = null
      }
      return { controlled: false, visible: false, status: 'prompt' }
    }
    const hideTown = params.debug?.hideTown === true
    const walls = hideTown ? [] : town?.walls
    const trunks = hideTown ? [] : town?.trunks
    const cars = hideTown ? [] : town?.cars

    const emote = params.planetAgentEmote
    if (emote && emote.id !== lastEmoteId) {
      lastEmoteId = emote.id
      playEmote(byId(focusId), emote.name)
    }

    const focusedMode = AGENT_MODES.find((item) => item.id === params.planetAgentMode) ?? AGENT_MODES[0]

    if (!agents[0].seated && walls?.length) seatAll(walls)

    // Shared Manhattan snapshot is the source of truth. Params are mirrored for the sky and may
    // lag one frame behind a preview override, so robots never prefer stale React state.
    envSnap = manhattanEnv.snapshot()
    weather = envSnap.weather ?? params.weather ?? 'clear'
    hour = envSnap.hour ?? params.timeOfDay ?? 12
    envSnap = {
      ...envSnap,
      weather,
      hour,
      phase: dayPhase(hour),
      windy: envSnap.windy === true || weather === 'storm',
    }
    world.walls = walls
    world.cars = cars
    world.trunks = trunks
    const focusedMoves = focusedMode.id === 'walk' || focusedMode.id === 'run'
    for (const agent of agents) {
      const focused = agent.id === focusId
      agent.talking = talkingFlag && focused
      if (agent.talking && (agent.env.mode === 'resting' || agent.env.mode === 'sheltering')) {
        agent.env.wakeHold = Math.max(agent.env.wakeHold, 5)
      }
      // The road driver or a non-walking Mode takes the focused companion out of the social loop.
      agent.movable = !focused || (focusedMoves && drive?.mode !== 'walk')
    }
    socialStep(dt, params, surface)

    let report = { controlled: false, guide: null }
    for (const agent of agents) {
      const focused = agent.id === focusId
      agent.talking = talkingFlag && focused
      // Only the focused companion obeys the Mode / Wander controls. The others keep roaming.
      const mode = focused ? focusedMode : ROAM_MODE
      const envParked =
        agent.env.mode === 'sheltering' || agent.env.mode === 'resting' || agent.env.mode === 'exposed'
      const result = updateOne(agent, dt, params, surface, {
        walls,
        trunks,
        cars,
        mode,
        moving: (mode.id === 'walk' || mode.id === 'run') && !(envParked && agent.env.wakeHold <= 0 && !agent.talking),
        auto: focused ? params.planetAgentAuto !== false : true,
        focused,
        drive: focused ? drive : null,
        town,
        envSnap,
      })
      if (focused) report = result
    }

    const lead = byId(focusId)
    return {
      controlled: report.controlled,
      visible: root.visible,
      status: report.controlled ? (report.guide?.status ?? 'no-roads') : 'prompt',
      heading: report.guide?.heading ?? lead.walker.forward,
      dir: lead.walker.dir,
      arrived: report.guide?.arrived === true,
    }
  }

  const dispose = () => {
    disposed = true
    listener = null
    session = null
    pending.length = 0
    bubbleEnds.length = 0
    pairCooldown.clear()
    for (const agent of agents) agent.social = null
    const geometries = new Set(), materials = new Set()
    const collect = object => { if(object.isMesh) { geometries.add(object.geometry); [].concat(object.material).forEach(m => materials.add(m)) } }
    template?.traverse(collect)
    for (const agent of agents) {
      if (!agent.model) continue
      agent.mixer.stopAllAction()
      agent.mixer.uncacheRoot(agent.model)
      agent.model.traverse(collect)
    }
    geometries.forEach(g => g.dispose())
    materials.forEach(m => m.dispose())
    root.clear()
  }

  const idOf = (object) => {
    let node = object
    while (node) {
      const found = agents.find((agent) => agent.group === node)
      if (found) return found.id
      node = node.parent
    }
    return null
  }

  /** Raycast the companions and return the id of the one under the pointer, or null. */
  const idAt = (raycaster, occluders = []) => {
    if (!root.visible) return null
    const hit = raycaster.intersectObjects([root, ...occluders], true).find(hit => {
      for(let node=hit.object;node;node=node.parent) if(!node.visible) return false
      return true
    })
    return hit ? idOf(hit.object) : null
  }

  return {
    root,
    update,
    idAt,
    idOf,
    focusId: () => focusId,
    groupOf: (id) => byId(id ?? focusId).group,
    focusObject: () => byId(focusId).group,
    setTalking: (value) => {
      talkingFlag = value === true
      if (talkingFlag) {
        const agent = byId(focusId)
        if (agent?.env) agent.env.wakeHold = Math.max(agent.env.wakeHold, 6)
      }
    },
    /** Receives { type: 'line' | 'cancel' | 'encounter' | 'mute' | 'unmute', ... } events. */
    setListener: (fn) => {
      listener = typeof fn === 'function' ? fn : null
    },
    /** A line the user's conversation partner says. Shown as a bubble above that companion. */
    say: (id, text, kind = 'say') => {
      const agent = byId(id)
      if (!text || !agent.model) return 0
      return speak(agent, { text, kind }, 'user')
    },
    /** Eases a facial expression ({ Angry, Surprised, Sad } weights) for a moment. */
    express: (id, map, seconds = 2.5) => {
      const agent = byId(id)
      if (map) setMood(agent, map, seconds)
    },
    /** The user clicked this companion: the others may gossip about the mischievous human. */
    notifyHuman: (id) => {
      if (AGENT_DESIGNS.some((entry) => entry.id === id)) poked[id] = 180
    },
    /** World-space point just above a companion's head, for bubbles. */
    anchorOf: (id, out) => {
      const agent = byId(id)
      const size = agent.appliedSize > 0 ? agent.appliedSize : 0.5
      return agent.group.localToWorld(out.set(0, size * 1.2, 0))
    },
    isShown: () => root.visible,
    socialState: () => ({
      session: session
        ? {
            members: session.ids,
            phase: session.phase,
            topic: session.plan.topic,
            meeting: session.meeting?.id ?? null,
            meetingLabel: session.meeting?.label ?? null,
            line: session.index,
            lines: session.plan.lines.length,
          }
        : null,
      sessionCooldown: Math.round(sessionCooldown),
      society: society.snapshot(),
      agents: agents.map((agent) => ({
        id: agent.id,
        name: AGENT_DESIGNS.find((d) => d.id === agent.id)?.name ?? agent.id,
        social: agent.social?.phase ?? null,
        cooldown: Math.round(agent.cooldown),
        talking: agent.talking,
        walking: agent.walking,
        env: agent.env.mode,
        shelter: agent.env.shelterKey,
        dir: agent.walker.dir.toArray().map((v) => +v.toFixed(3)),
      })),
      manhattan: {
        mode: envSnap.mode,
        status: envSnap.status,
        weather,
        hour: +hour.toFixed(2),
        phase: envSnap.phase,
        windy: envSnap.windy,
        uncertain: envSnap.uncertain,
        isPreview: envSnap.isPreview,
      },
    }),
    societyInspect: (id) => society.inspectFor(id ?? focusId),
    dispose,
    getCollision: (id) => {
      const agent = byId(id ?? focusId)
      const size = agent.appliedSize > 0 ? agent.appliedSize : 0.5
      const debug = agent.walker.debugState?.() ?? {}
      return {
        id: agent.id,
        dir: agent.walker.dir,
        forward: agent.walker.forward,
        radius: capsuleRadius(size),
        size,
        moving: agent.walking,
        stuck: debug.stuck ?? 0,
        steerHold: debug.steerHold ?? 0,
      }
    },
    reset: () => {
      if (session) endSession('reset')
      for (const agent of agents) {
        agent.seated = false
        agent.heldFlip = null
        agent.walker.reset()
      }
    },
  }
}

