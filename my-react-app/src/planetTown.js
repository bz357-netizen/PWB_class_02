import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { PLANET_RADIUS, seaRadius } from './planet.js'
import { groundRadius, isWater, slideOnPlanet } from './planetWalker.js'
import { HOUSE_KINDS, loadHouseModels } from './houseModels.js'
import {
  HOUSE_RULES,
  fallDirection,
  fitHouse,
  heightAboveSea,
  mountainElevation,
  shoreDirection,
} from './planetHouses.js'

export const MAX_CARS = 12
export const MAX_ROAD_POINTS = 12

/** Unit directions. Empty means the seeded towns still place the roads. */
export function roadPointsFrom(value) {
  if (!Array.isArray(value)) return []
  const out = []
  for (const item of value) {
    const x = Number(item?.x)
    const y = Number(item?.y)
    const z = Number(item?.z)
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue
    const len = Math.hypot(x, y, z)
    if (len < 1e-6) continue
    out.push({ x: x / len, y: y / len, z: z / len })
    if (out.length >= MAX_ROAD_POINTS) break
  }
  return out
}

/** -1 bows left, 1 bows right, null keeps the seeded bend. */
export function roadBendFrom(value) {
  if (value == null || value === 'auto') return null
  const n = Number(value)
  if (!Number.isFinite(n)) return null
  return Math.max(-1, Math.min(1, n))
}

export function createTownParams() {
  return {
    planetRoads: true,
    planetTowns: 9,
    planetRoadWidth: 0.4,
    planetRoadBend: null,
    planetRoadPoints: [],
    planetHouses: 0.6,
    planetLamps: 0.6,
    planetTrees: 0.5,
    planetCars: 5,
    planetTownSeed: 1,
    seedLock: true,
    /** Household villagers live in existing houses only — never spawn without houses. */
    planetVillagers: true,
    /** Infrastructure request thresholds (metres / ratios / trips per sim-day). */
    infraBridgeMinWaterM: 10,
    infraBridgeDetourRatio: 2,
    infraBridgeMinTrips: 3,
    infraBridgeNearM: 18,
    infraRoadDetourRatio: 1.5,
    infraRoadMinTrips: 5,
    infraRoadNearM: 10,
    infraDuplicateNearM: 14,
  }
}

/** Everything that changes the layout. Cars only change how many drive. */
export function townFingerprint(params) {
  return [
    params.planetRoads !== false,
    params.planetTowns,
    params.planetRoadWidth,
    params.planetHouses,
    params.planetLamps,
    params.planetTrees,
    params.planetTownSeed,
    params.planetSeaLevel,
    params.planetOcean !== false,
    params.planetRelief,
    params.planetWaveHeight,
    roadBendFrom(params.planetRoadBend) ?? 'auto',
    roadPointsFrom(params.planetRoadPoints)
      .map((p) => `${p.x.toFixed(4)},${p.y.toFixed(4)},${p.z.toFixed(4)}`)
      .join(';'),
  ].join('|')
}

const MAP_W = 2048
const MAP_H = 1024
const PX_PER_UNIT = MAP_W / (Math.PI * 2 * PLANET_RADIUS)
const STEP = 0.15
const DASH = 0.32
const MAX_LAMPS = 500
const MAX_HOUSES = 200
const MAX_TREES = 700
const INK_WIDTH = 0.018

const ROOF_COLORS = ['#e07a5f', '#d9644a', '#5b8e9d', '#6d9f71', '#e9b44c', '#8c7aa9']
const WALL_COLORS = ['#f7f3e8', '#f3ead3', '#eef1ec', '#f6e5d6']
const LEAF_COLORS = ['#5e9e5a', '#4f8c50', '#79b46a', '#6aa863', '#3f7a4a']
const CAR_COLORS = ['#e8796b', '#f2cf55', '#6fb3d9', '#f7f3e8', '#8fc27a', '#c98bd0']

function mulberry(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function randomDir(rng, out = new THREE.Vector3()) {
  const y = rng() * 2 - 1
  const t = rng() * Math.PI * 2
  const s = Math.sqrt(1 - y * y)
  return out.set(s * Math.cos(t), y, s * Math.sin(t))
}

/** Tangent at `dir` pointing toward `to`. */
function towardTangent(dir, to, out) {
  out.copy(to).addScaledVector(dir, -to.dot(dir))
  if (out.lengthSq() < 1e-10) out.set(0, 1, 0).cross(dir)
  return out.normalize()
}

export const SHORE_CLEAR = 0.12
/** Local Y of the taller canopy blob (icosahedron 0.32 at y 1.45). */
export const TREE_CANOPY_TOP = 1.77
export const TREE_SCALE_MAX = 1.25
const TREE_SINK = 0.03
const HOUSE_HALF_X = 0.525
const HOUSE_HALF_Z = 0.475
const placeOffset = new THREE.Vector3()

/**
 * Stand-in used only while the GLB houses load, or if the land cottage fails to load. It matches
 * the plain box houses this town drew before, so nothing is ever left without a house. Once the
 * real models are in, no old house is drawn.
 */
const LEGACY_FOOT = { x0: -HOUSE_HALF_X, x1: HOUSE_HALF_X, z0: -HOUSE_HALF_Z, z1: HOUSE_HALF_Z }
const LEGACY_MODEL = {
  kind: 'land',
  legacy: true,
  foot: LEGACY_FOOT,
  collision: LEGACY_FOOT,
  contacts: [{ ...LEGACY_FOOT, y: 0 }],
  bodyBottom: 0.15,
  height: 1.45,
}

function gapToBox(dir, box) {
  if (!box?.dir || dir.dot(box.dir) < Math.cos(2.6 / PLANET_RADIUS)) return Infinity
  placeOffset.copy(dir).addScaledVector(box.dir, -dir.dot(box.dir))
  const x = placeOffset.dot(box.side) * PLANET_RADIUS
  const z = placeOffset.dot(box.forward) * PLANET_RADIUS
  const dx = Math.max(0, Math.abs(x) - (box.halfX ?? 0))
  const dz = Math.max(0, Math.abs(z) - (box.halfZ ?? 0))
  return Math.hypot(dx, dz)
}

function aboveShore(dir, params, surface, extra = 0) {
  return groundRadius(dir, params, surface) >= seaRadius(params) + SHORE_CLEAR + extra
}

/**
 * An oriented box on the tangent plane around a model-space rectangle. `dir` is the building
 * origin, `forward` its entrance heading. The box centre is the rectangle's centre, which for
 * the GLB houses is not the origin.
 */
function boxAround(dir, forward, rect, scale, pad) {
  const side = new THREE.Vector3().crossVectors(dir, forward).normalize()
  const cx = ((rect.x0 + rect.x1) / 2) * scale
  const cz = ((rect.z0 + rect.z1) / 2) * scale
  const center = dir
    .clone()
    .addScaledVector(side, cx / PLANET_RADIUS)
    .addScaledVector(forward, cz / PLANET_RADIUS)
    .normalize()
  const fwd = forward.clone().addScaledVector(center, -forward.dot(center)).normalize()
  const sd = new THREE.Vector3().crossVectors(center, fwd).normalize()
  return {
    dir: center,
    forward: fwd,
    side: sd,
    halfX: ((rect.x1 - rect.x0) / 2) * scale + pad,
    halfZ: ((rect.z1 - rect.z0) / 2) * scale + pad,
  }
}

const gapOffset = new THREE.Vector3()

/** Largest separating-axis distance between two oriented boxes. Negative means they overlap. */
function boxGap(a, b) {
  if (a.dir.dot(b.dir) < Math.cos(8 / PLANET_RADIUS)) return Infinity
  gapOffset.copy(b.dir).addScaledVector(a.dir, -b.dir.dot(a.dir))
  const cx = gapOffset.dot(a.side) * PLANET_RADIUS
  const cz = gapOffset.dot(a.forward) * PLANET_RADIUS
  const bsx = b.side.dot(a.side)
  const bsz = b.side.dot(a.forward)
  const bfx = b.forward.dot(a.side)
  const bfz = b.forward.dot(a.forward)
  let best = -Infinity
  const test = (ax, az) => {
    const len = Math.hypot(ax, az) || 1
    const ux = ax / len
    const uz = az / len
    const ra = a.halfX * Math.abs(ux) + a.halfZ * Math.abs(uz)
    const rb = b.halfX * Math.abs(ux * bsx + uz * bsz) + b.halfZ * Math.abs(ux * bfx + uz * bfz)
    best = Math.max(best, Math.abs(cx * ux + cz * uz) - ra - rb)
  }
  test(1, 0)
  test(0, 1)
  test(bsx, bsz)
  test(bfx, bfz)
  return best
}

function vertexColored(geometry, color) {
  const c = new THREE.Color(color)
  const count = geometry.attributes.position.count
  const colors = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    colors[i * 3] = c.r
    colors[i * 3 + 1] = c.g
    colors[i * 3 + 2] = c.b
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return geometry
}

function makeGeometries() {
  const lamp = mergeGeometries([
    vertexColored(new THREE.CylinderGeometry(0.04, 0.055, 1.15, 6).translate(0, 0.575, 0), '#3a4646'),
    vertexColored(new THREE.BoxGeometry(0.22, 0.045, 0.055).translate(0, 1.14, 0.08), '#3a4646'),
    vertexColored(new THREE.SphereGeometry(0.1, 8, 6).translate(0, 1.08, 0.18), '#ffe9a8'),
  ])
  const walls = new THREE.BoxGeometry(1.05, 0.88, 0.95).translate(0, 0.44, 0)
  const roof = new THREE.ConeGeometry(0.86, 0.58, 4).rotateY(Math.PI / 4).scale(1, 1, 0.95).translate(0, 1.16, 0)
  const door = mergeGeometries([
    vertexColored(new THREE.BoxGeometry(0.22, 0.42, 0.05).translate(0, 0.21, 0.49), '#3f5f66'),
    vertexColored(new THREE.BoxGeometry(0.2, 0.18, 0.05).translate(-0.32, 0.52, 0.49), '#9fd0dc'),
    vertexColored(new THREE.BoxGeometry(0.2, 0.18, 0.05).translate(0.32, 0.52, 0.49), '#9fd0dc'),
  ])
  const trunk = new THREE.CylinderGeometry(0.055, 0.09, 0.7, 5).translate(0, 0.35, 0)
  const canopy = mergeGeometries([
    new THREE.IcosahedronGeometry(0.48, 0).translate(0, 1.15, 0),
    new THREE.IcosahedronGeometry(0.32, 0).translate(0.18, 1.45, 0.06),
  ])
  const car = mergeGeometries([
    vertexColored(new THREE.BoxGeometry(0.26, 0.11, 0.5).translate(0, 0.1, 0), '#ffffff'),
    vertexColored(new THREE.BoxGeometry(0.22, 0.1, 0.24).translate(0, 0.2, -0.03), '#dfeef2'),
    vertexColored(new THREE.BoxGeometry(0.28, 0.055, 0.09).translate(0, 0.055, 0.16), '#2d3838'),
    vertexColored(new THREE.BoxGeometry(0.28, 0.055, 0.09).translate(0, 0.055, -0.16), '#2d3838'),
  ])
  return { lamp, walls, roof, door, trunk, canopy, car }
}

/**
 * Roads, houses, street lamps, trees, and little cars. The look starts from
 * Messenger (messenger.abeto.co): toon ink, roads as a texture, a walker on a
 * ball. The transformation is the class noise stack — houses and trees may only
 * stand on dry land. Trunks and cars are solid to the walker. Roads are an
 * equirectangular mask the ground shader reads, so they hug the land.
 */
export function createPlanetTown({ gradientMap, makeInk }) {
  const root = new THREE.Group()
  const owned = []
  const geometries = makeGeometries()

  const canvases = ['asphalt', 'dash', 'paving'].map(() => {
    const canvas = document.createElement('canvas')
    canvas.width = MAP_W
    canvas.height = MAP_H
    return canvas
  })
  const mapCanvas = document.createElement('canvas')
  mapCanvas.width = MAP_W
  mapCanvas.height = MAP_H
  const mapCtx = mapCanvas.getContext('2d')
  const roadTexture = new THREE.CanvasTexture(mapCanvas)
  roadTexture.generateMipmaps = false
  roadTexture.minFilter = THREE.LinearFilter
  roadTexture.magFilter = THREE.LinearFilter

  const makeKind = (geometry, capacity, { vertexColors = false, emissive = null } = {}) => {
    const material = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap, vertexColors })
    if (emissive) {
      material.emissive.set(emissive)
      material.emissiveIntensity = 0.35
    }
    const mesh = new THREE.InstancedMesh(geometry, material, capacity)
    const inkMaterial = makeInk()
    inkMaterial.userData.thickness.value = INK_WIDTH
    const ink = new THREE.InstancedMesh(geometry, inkMaterial, capacity)
    ink.instanceMatrix = mesh.instanceMatrix
    mesh.count = 0
    ink.count = 0
    mesh.frustumCulled = false
    ink.frustumCulled = false
    root.add(mesh, ink)
    owned.push(material, inkMaterial)
    return { mesh, ink, n: 0 }
  }

  const kinds = {
    lamps: makeKind(geometries.lamp, MAX_LAMPS, { vertexColors: true, emissive: '#3a2a00' }),
    walls: makeKind(geometries.walls, MAX_HOUSES),
    roofs: makeKind(geometries.roof, MAX_HOUSES),
    doors: makeKind(geometries.door, MAX_HOUSES, { vertexColors: true }),
    trunks: makeKind(geometries.trunk, MAX_TREES),
    canopies: makeKind(geometries.canopy, MAX_TREES),
    cars: makeKind(geometries.car, MAX_CARS, { vertexColors: true }),
  }
  kinds.trunks.mesh.material.color.set('#8a6a4f')

  // --- GLB houses --------------------------------------------------------------------------
  // Each GLB is loaded once (module-level cache in houseModels.js). Every mesh part of a model
  // becomes one InstancedMesh that shares the model's own geometry and materials, so any number
  // of houses costs a few draw calls and no extra GPU memory. This town only owns the ink
  // material, the instanced meshes and the invisible pick proxies; the shared geometry and
  // materials belong to the cache and are never disposed here.
  const houseInk = makeInk()
  houseInk.userData.thickness.value = INK_WIDTH
  owned.push(houseInk)
  const proxyMaterial = new THREE.MeshBasicMaterial({ visible: false })
  owned.push(proxyMaterial)
  const ownedGeometries = []
  const modelKinds = {}
  let houseModels = {}
  let modelStatus = 'loading'
  let modelFailed = []
  let disposed = false
  let housesVisible = true
  const legacyIds = []
  let onModelsReady = () => {}

  const attachModels = ({ models, failed }) => {
    if (disposed) return
    for (const kind of HOUSE_KINDS) {
      const model = models[kind]
      if (!model) continue
      const parts = model.parts.map((part) => {
        const mesh = new THREE.InstancedMesh(part.geometry, part.material, MAX_HOUSES)
        const ink = new THREE.InstancedMesh(part.geometry, houseInk, MAX_HOUSES)
        ink.instanceMatrix = mesh.instanceMatrix
        for (const m of [mesh, ink]) {
          m.count = 0
          m.frustumCulled = false
          root.add(m)
        }
        mesh.visible = housesVisible
        ink.visible = housesVisible
        return { mesh, ink, matrix: part.matrix }
      })
      const size = model.bounds.getSize(new THREE.Vector3())
      const center = model.bounds.getCenter(new THREE.Vector3())
      const proxyGeometry = new THREE.BoxGeometry(size.x, size.y, size.z)
      proxyGeometry.translate(center.x, center.y, center.z)
      const proxy = new THREE.InstancedMesh(proxyGeometry, proxyMaterial, MAX_HOUSES)
      proxy.count = 0
      proxy.visible = false
      proxy.frustumCulled = false
      root.add(proxy)
      ownedGeometries.push(proxyGeometry)
      modelKinds[kind] = { model, parts, proxy, ids: [], n: 0 }
    }
    houseModels = models
    modelFailed = failed
    const loaded = Object.keys(models).length
    modelStatus = loaded === 0 ? 'failed' : failed.length ? 'partial' : 'ready'
    onModelsReady(modelStatus)
  }
  loadHouseModels()
    .then(attachModels)
    .catch((error) => {
      console.error('[houses] model loading crashed', error)
      modelFailed = HOUSE_KINDS.map((kind) => ({ kind, url: '', error }))
      modelStatus = 'failed'
      onModelsReady(modelStatus)
    })

  const modelMatrix = new THREE.Matrix4()
  const partMatrix = new THREE.Matrix4()
  const writeModel = (entry, dir, forward, scale, radius) => {
    sideVec.crossVectors(dir, forward).normalize()
    basis.makeBasis(sideVec, dir, forward)
    quat.setFromRotationMatrix(basis)
    posVec.copy(dir).multiplyScalar(radius)
    scaleVec.setScalar(scale)
    modelMatrix.compose(posVec, quat, scaleVec)
    const index = entry.n++
    for (const part of entry.parts) {
      partMatrix.multiplyMatrices(modelMatrix, part.matrix)
      part.mesh.setMatrixAt(index, partMatrix)
    }
    entry.proxy.setMatrixAt(index, modelMatrix)
    return index
  }

  const finishModel = (entry) => {
    for (const part of entry.parts) {
      part.mesh.count = entry.n
      part.ink.count = entry.n
      part.mesh.instanceMatrix.needsUpdate = true
    }
    entry.proxy.count = entry.n
    entry.proxy.instanceMatrix.needsUpdate = true
  }

  const matrix = new THREE.Matrix4()
  const basis = new THREE.Matrix4()
  const quat = new THREE.Quaternion()
  const scaleVec = new THREE.Vector3()
  const posVec = new THREE.Vector3()
  const sideVec = new THREE.Vector3()
  const color = new THREE.Color()

  const writeInstance = (kind, index, dir, forward, scale, radius) => {
    sideVec.crossVectors(dir, forward)
    basis.makeBasis(sideVec, dir, forward)
    quat.setFromRotationMatrix(basis)
    posVec.copy(dir).multiplyScalar(radius)
    scaleVec.setScalar(scale)
    matrix.compose(posVec, quat, scaleVec)
    kind.mesh.setMatrixAt(index, matrix)
  }

  const push = (kind, dir, forward, scale, radius, tint) => {
    if (kind.n >= kind.mesh.instanceMatrix.count) return -1
    const index = kind.n++
    writeInstance(kind, index, dir, forward, scale, radius)
    if (tint) kind.mesh.setColorAt(index, color.set(tint))
    return index
  }

  const finish = (kind) => {
    kind.mesh.count = kind.n
    kind.ink.count = kind.n
    kind.mesh.instanceMatrix.needsUpdate = true
    if (kind.mesh.instanceColor) kind.mesh.instanceColor.needsUpdate = true
  }

  let edges = []
  let adjacency = []
  let roadPoints = []
  const cars = []
  const walls = []
  const trunks = []
  const sites = { houses: [], trees: [], lamps: [], refused: [] }
  const counts = {
    towns: 0,
    roads: 0,
    houses: 0,
    landHouses: 0,
    waterHouses: 0,
    mountainHouses: 0,
    modelStatus: 'loading',
    modelMissing: [],
    lamps: 0,
    trees: 0,
    tried: 0,
    refused: 0,
    unusedTowns: 0,
  }
  const network = { lines: new Float32Array(0), nodes: new Float32Array(0), unused: new Float32Array(0) }

  const paintMask = (nodes, width) => {
    const [asphalt, dash, paving] = canvases.map((canvas) => {
      const ctx = canvas.getContext('2d')
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, MAP_W, MAP_H)
      ctx.strokeStyle = '#fff'
      ctx.fillStyle = '#fff'
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      return ctx
    })

    const toPx = (d) => {
      const lon = Math.atan2(d.z, d.x)
      const lat = Math.asin(Math.max(-1, Math.min(1, d.y)))
      return [(lon / (Math.PI * 2) + 0.5) * MAP_W, (0.5 - lat / Math.PI) * MAP_H, lat]
    }

    const segment = (ctx, a, b, units) => {
      const [ax, ay, lat] = toPx(a)
      let [bx, by] = toPx(b)
      if (bx - ax > MAP_W / 2) bx -= MAP_W
      else if (ax - bx > MAP_W / 2) bx += MAP_W
      const sx = 1 / Math.max(0.06, Math.cos(lat))
      ctx.lineWidth = units * PX_PER_UNIT
      for (const shift of [-MAP_W, 0, MAP_W]) {
        const cx = (ax + bx) / 2 + shift
        if (cx < -MAP_W * 0.1 || cx > MAP_W * 1.1) continue
        const cy = (ay + by) / 2
        ctx.setTransform(sx, 0, 0, 1, cx, cy)
        ctx.beginPath()
        ctx.moveTo((ax + shift - cx) / sx, ay - cy)
        ctx.lineTo((bx + shift - cx) / sx, by - cy)
        ctx.stroke()
      }
    }

    const disc = (ctx, d, units) => {
      const [x, y, lat] = toPx(d)
      const sx = 1 / Math.max(0.06, Math.cos(lat))
      for (const shift of [-MAP_W, 0, MAP_W]) {
        ctx.setTransform(sx, 0, 0, 1, x + shift, y)
        ctx.beginPath()
        ctx.arc(0, 0, units * PX_PER_UNIT, 0, Math.PI * 2)
        ctx.fill()
      }
    }

    for (const edge of edges) {
      const pts = edge.pts
      let travelled = 0
      for (let k = 1; k < pts.length; k++) {
        segment(paving, pts[k - 1], pts[k], width + 0.28)
        segment(asphalt, pts[k - 1], pts[k], width)
        const mid = travelled + STEP / 2
        if (Math.floor(mid / DASH) % 2 === 0) segment(dash, pts[k - 1], pts[k], Math.max(0.035, width * 0.08))
        travelled += pts[k - 1].distanceTo(pts[k]) * PLANET_RADIUS
      }
    }
    for (const node of nodes) {
      if (!node.used) continue
      disc(paving, node.dir, width * 1.9)
      disc(asphalt, node.dir, width * 1.25)
    }

    const [a, d, p] = canvases.map((canvas) =>
      canvas.getContext('2d').getImageData(0, 0, MAP_W, MAP_H).data,
    )
    const out = mapCtx.createImageData(MAP_W, MAP_H)
    const data = out.data
    for (let i = 0; i < data.length; i += 4) {
      data[i] = a[i + 3]
      data[i + 1] = d[i + 3]
      data[i + 2] = p[i + 3]
      data[i + 3] = 255
    }
    mapCtx.putImageData(out, 0, 0)
    roadTexture.needsUpdate = true
  }

  const clearMask = () => {
    mapCtx.fillStyle = '#000'
    mapCtx.fillRect(0, 0, MAP_W, MAP_H)
    roadTexture.needsUpdate = true
  }
  clearMask()

  /** Pins the user dropped, and a direction arrow for each road that got painted. */
  const roadLayout = { points: [], arrows: [], missed: 0 }

  /** Lays out the whole town for the current terrain. `surface` gives ground radius along a direction. */
  const build = (params, surface) => {
    for (const kind of Object.values(kinds)) kind.n = 0
    for (const entry of Object.values(modelKinds)) {
      entry.n = 0
      entry.ids.length = 0
    }
    legacyIds.length = 0
    edges = []
    adjacency = []
    roadPoints = []
    cars.length = 0
    walls.length = 0
    trunks.length = 0
    sites.houses.length = 0
    sites.trees.length = 0
    sites.lamps.length = 0
    sites.refused.length = 0
    counts.towns = 0
    counts.roads = 0
    counts.houses = 0
    counts.landHouses = 0
    counts.waterHouses = 0
    counts.mountainHouses = 0
    counts.modelStatus = modelStatus
    counts.modelMissing = modelFailed.map((item) => item.kind)
    counts.lamps = 0
    counts.trees = 0
    counts.tried = 0
    counts.refused = 0
    counts.unusedTowns = 0
    network.lines = new Float32Array(0)
    network.nodes = new Float32Array(0)
    network.unused = new Float32Array(0)

    roadLayout.points = []
    roadLayout.arrows = []
    roadLayout.missed = 0

    if (params.planetRoads === false) {
      clearMask()
      for (const kind of Object.values(kinds)) finish(kind)
      for (const entry of Object.values(modelKinds)) finishModel(entry)
      return
    }

    const rng = mulberry(Math.round(params.planetTownSeed ?? 1) * 9973 + 17)
    const width = params.planetRoadWidth ?? 0.4
    const wanted = Math.round(params.planetTowns ?? 9)
    const minGap = 3.2 / PLANET_RADIUS

    const nodes = []
    const probe = new THREE.Vector3()
    for (let tries = 0; tries < 3000 && nodes.length < wanted; tries++) {
      randomDir(rng, probe)
      if (!aboveShore(probe, params, surface)) continue
      if (nodes.some((node) => node.dir.angleTo(probe) < minGap)) continue
      nodes.push({ dir: probe.clone(), used: false })
    }

    const parent = nodes.map((_, i) => i)
    const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])))

    const buildPath = (a, b) => {
      const angle = a.angleTo(b)
      if (angle < 0.04) return null
      const perp = new THREE.Vector3().crossVectors(a, b)
      if (perp.lengthSq() < 1e-10) return null
      perp.normalize()
      const desired = Number.isFinite(roadBendFrom(params.planetRoadBend))
        ? roadBendFrom(params.planetRoadBend) * 0.55 * angle
        : (rng() - 0.5) * 0.5 * angle
      const attempt = (bend) => {
        const ctrl = a.clone().add(b).normalize().addScaledVector(perp, bend).normalize()
        const samples = Math.max(2, Math.ceil((angle * PLANET_RADIUS) / STEP))
        const pts = []
        for (let s = 0; s <= samples; s++) {
          const t = s / samples
          const p = new THREE.Vector3()
            .addScaledVector(a, (1 - t) * (1 - t))
            .addScaledVector(ctrl, 2 * (1 - t) * t)
            .addScaledVector(b, t * t)
            .normalize()
          if (isWater(p, params, surface)) return null
          pts.push(p)
        }
        const after = new THREE.Vector3()
          .addScaledVector(a, 0.42 * 0.42)
          .addScaledVector(ctrl, 2 * 0.58 * 0.42)
          .addScaledVector(b, 0.58 * 0.58)
          .normalize()
        const heading = new THREE.Vector3()
        towardTangent(ctrl, after, heading)
        return { pts, ctrl, heading }
      }
      return attempt(desired) || (desired !== 0 ? attempt(desired * 0.45) || attempt(0) : null)
    }

    const candidates = []
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const angle = nodes[i].dir.angleTo(nodes[j].dir)
        if (angle < 1.0) candidates.push({ i, j, angle })
      }
    }
    candidates.sort((x, y) => x.angle - y.angle)

    const addEdge = (i, j, built) => {
      const pts = built.pts
      const cum = [0]
      for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + pts[k - 1].distanceTo(pts[k]) * PLANET_RADIUS)
      const radii = pts.map((p) => groundRadius(p, params, surface))
      edges.push({ a: i, b: j, pts, cum, radii, total: cum[cum.length - 1] })
      nodes[i].used = true
      nodes[j].used = true
      if (roadLayout.arrows.length < 24) {
        roadLayout.arrows.push({ at: built.ctrl.clone(), heading: built.heading.clone() })
      }
    }

    const extra = []
    for (const c of candidates) {
      const joined = find(c.i) === find(c.j)
      if (joined && (c.angle > 0.6 || rng() > 0.2)) continue
      const built = buildPath(nodes[c.i].dir, nodes[c.j].dir)
      if (!built) continue
      if (joined) extra.push([c.i, c.j, built])
      else {
        parent[find(c.i)] = find(c.j)
        addEdge(c.i, c.j, built)
      }
    }
    for (const [i, j, built] of extra) addEdge(i, j, built)

    const authored = []
    for (const point of roadPointsFrom(params.planetRoadPoints)) {
      const dir = new THREE.Vector3(point.x, point.y, point.z)
      roadLayout.points.push(dir.clone())
      if (!aboveShore(dir, params, surface)) {
        roadLayout.missed += 1
        authored.push(null)
        continue
      }
      if (authored.some((have) => have && have.angleTo(dir) < 0.05)) continue
      authored.push(dir)
    }
    const nodeFor = (dir) => {
      const found = nodes.findIndex((node) => node.dir.angleTo(dir) < 0.02)
      if (found >= 0) return found
      nodes.push({ dir: dir.clone(), used: false })
      return nodes.length - 1
    }
    for (let i = 1; i < authored.length; i++) {
      const from = authored[i - 1]
      const to = authored[i]
      if (!from || !to) continue
      const built = buildPath(from, to)
      if (!built) {
        roadLayout.missed += 1
        continue
      }
      addEdge(nodeFor(from), nodeFor(to), built)
    }

    adjacency = nodes.map(() => [])
    edges.forEach((edge, index) => {
      adjacency[edge.a].push(index)
      adjacency[edge.b].push(index)
    })

    paintMask(nodes, width)

    roadPoints = edges.flatMap((edge) => edge.pts)
    for (const node of nodes) if (node.used) roadPoints.push(node.dir)
    const clearOfRoads = (dir, gap) => {
      const limit = Math.cos(gap / PLANET_RADIUS)
      for (const p of roadPoints) if (p.dot(dir) > limit) return false
      return true
    }
    const nearestRoad = (dir) => {
      let best = null
      let bestDot = -2
      for (const p of roadPoints) {
        const d = p.dot(dir)
        if (d > bestDot) {
          bestDot = d
          best = p
        }
      }
      return best
    }

    const forward = new THREE.Vector3()
    const right = new THREE.Vector3()
    const spot = new THREE.Vector3()

    const lampGap = THREE.MathUtils.lerp(5, 1.5, params.planetLamps ?? 0.6)
    if ((params.planetLamps ?? 0.6) > 0) {
      for (const edge of edges) {
        let side = rng() < 0.5 ? 1 : -1
        for (let s = lampGap * 0.5; s < edge.total - 0.6; s += lampGap) {
          const k = edge.cum.findIndex((c) => c >= s)
          if (k <= 0) continue
          const p = edge.pts[k]
          towardTangent(p, edge.pts[Math.min(k + 1, edge.pts.length - 1)], forward)
          right.crossVectors(forward, p)
          spot.copy(p).addScaledVector(right, (side * (width / 2 + 0.16)) / PLANET_RADIUS).normalize()
          side = -side
          if (!aboveShore(spot, params, surface, -0.06)) continue
          towardTangent(spot, p, forward)
          const lampR = groundRadius(spot, params, surface) - 0.02
          push(kinds.lamps, spot, forward, 1, lampR)
          sites.lamps.push(spot.clone().multiplyScalar(lampR))
        }
      }
    }

    // --- Houses -----------------------------------------------------------------------------
    // Every kind of house goes through the same `place` pipeline: pick the model from the
    // terrain, fit it to the ground, then reject it if it crowds a neighbour or a road. Land and
    // mountain candidates come from the road network (so doors face roads). Extra mountain and
    // water candidates are scattered from their own seeded streams so the old land-only
    // candidate list does not limit them, and so one stream never shifts another.
    const seed = Math.round(params.planetTownSeed ?? 1)
    const mountainRng = mulberry(seed * 6151 + 977)
    const waterRng = mulberry(seed * 4409 + 131)
    const footprints = []
    const houseAmount = params.planetHouses ?? 0.6
    const roadEdge = width / 2 + HOUSE_RULES.roadMargin
    const junctionEdge = width * HOUSE_RULES.junctionReach + 0.1
    const junctions = nodes.filter((node) => node.used).map((node) => node.dir)
    const mountainMin = mountainElevation(params)
    const modelFor = (kind) => (kind === 'land' ? houseModels.land ?? LEGACY_MODEL : houseModels[kind] ?? null)
    const kindCount = { land: 0, water: 0, mountain: 0 }
    const entranceProbe = new THREE.Vector3()

    const markRefuse = (dir, reason) => {
      counts.refused += 1
      if (sites.refused.length >= 280) return
      const r = groundRadius(dir, params, surface)
      sites.refused.push({ x: dir.x * r, y: dir.y * r, z: dir.z * r, reason })
    }

    /** Fits, vets and commits one house. Returns a refusal reason, or null once it is placed. */
    const place = (kind, dir, heading, rand) => {
      const model = modelFor(kind)
      if (!model) return 'missing'
      const [lo, hi] = HOUSE_RULES.scale[kind]
      const scale = THREE.MathUtils.lerp(lo, hi, rand())
      const fit = fitHouse(model, kind, dir, heading, scale, params, surface)
      if (!fit.ok) return fit.reason

      const footprint = boxAround(dir, heading, model.foot, scale, 0)
      for (const other of footprints) {
        if (boxGap(footprint, other) < HOUSE_RULES.spacing) return 'crowd'
      }
      for (const p of roadPoints) {
        if (gapToBox(p, footprint) < roadEdge) return 'road'
      }
      for (const j of junctions) {
        if (gapToBox(j, footprint) < junctionEdge) return 'road'
      }

      // The door stands in front of the body. Only a dry, walkable doorstep counts as reachable.
      const collision = boxAround(dir, heading, model.collision, scale, 0.04)
      const doorZ = model.collision.z1 * scale + 0.45
      entranceProbe
        .copy(dir)
        .addScaledVector(heading, doorZ / PLANET_RADIUS)
        .normalize()
      const doorGround = groundRadius(entranceProbe, params, surface)
      const reachable = kind !== 'water' && doorGround >= seaRadius(params) + SHORE_CLEAR * 0.5

      const globalIndex = walls.length
      let entry = null
      if (!model.legacy) {
        entry = modelKinds[kind]
        if (!entry || entry.n >= MAX_HOUSES) return 'full'
        writeModel(entry, dir, heading, scale, fit.radius)
        entry.ids.push(globalIndex)
      } else {
        if (kinds.walls.n >= MAX_HOUSES) return 'full'
        const wall = WALL_COLORS[Math.floor(rand() * WALL_COLORS.length)]
        const roofColor = ROOF_COLORS[Math.floor(rand() * ROOF_COLORS.length)]
        push(kinds.walls, dir, heading, scale, fit.radius, wall)
        push(kinds.roofs, dir, heading, scale, fit.radius, roofColor)
        push(kinds.doors, dir, heading, scale, fit.radius)
        legacyIds.push(globalIndex)
      }

      footprints.push(footprint)
      kindCount[kind] += 1
      sites.houses.push(dir.clone().multiplyScalar(fit.radius))
      walls.push({
        ...collision,
        kind,
        model: model.legacy ? 'legacy' : kind,
        reachable,
        /**
         * Covered shelter for rain and night rest. Only dry, walkable doorsteps count —
         * water houses are never shelters for ground robots.
         */
        shelter: reachable === true && kind !== 'water',
        /** The doorstep: where a walker enters, and where a resting or sheltering spot may be. */
        entrance: reachable ? entranceProbe.clone() : null,
        dirOrigin: dir.clone(),
        headingOrigin: heading.clone(),
        originRadius: fit.radius,
        underside: fit.underside ?? null,
        scale,
      })
      return null
    }

    const tryHouse = (dir) => {
      counts.tried += 1
      const road = nearestRoad(dir)
      if (!road || road.angleTo(dir) * PLANET_RADIUS > width / 2 + 2.8) {
        markRefuse(dir, 'far')
        return
      }
      // Terrain decides the building: high ground that is not just a bump is a mountain.
      const elevation = heightAboveSea(dir, params, surface)
      let kind = 'land'
      if (elevation >= mountainMin && houseModels.mountain) kind = 'mountain'
      towardTangent(dir, road, forward)
      const reason = place(kind, dir, forward, rng)
      if (reason) markRefuse(dir, reason)
    }

    if (houseAmount > 0) {
      for (const node of nodes) {
        if (!node.used) continue
        const count = Math.round(THREE.MathUtils.lerp(1, 7, houseAmount))
        for (let h = 0; h < count * 8 && footprints.length < MAX_HOUSES; h++) {
          const angle = rng() * Math.PI * 2
          const dist = (width + 1.2 + rng() * 2.2) / PLANET_RADIUS
          towardTangent(node.dir, randomDir(rng, spot), forward).applyAxisAngle(node.dir, angle)
          tryHouse(spot.copy(node.dir).multiplyScalar(Math.cos(dist)).addScaledVector(forward, Math.sin(dist)).normalize())
        }
      }
      for (const edge of edges) {
        for (let k = 4; k < edge.pts.length - 4; k += 6) {
          if (rng() > houseAmount * 0.45) continue
          const p = edge.pts[k]
          towardTangent(p, edge.pts[k + 1], forward)
          right.crossVectors(forward, p)
          const side = rng() < 0.5 ? 1 : -1
          tryHouse(spot.copy(p).addScaledVector(right, (side * (width / 2 + 0.95)) / PLANET_RADIUS).normalize())
        }
      }

      // Extra mountain cabins on high, stable ground that no road candidate reached. Doors
      // face the nearest road when one is close, otherwise downhill.
      if (houseModels.mountain) {
        const want = Math.max(1, Math.round(HOUSE_RULES.count.mountain * houseAmount))
        for (let tries = 0; tries < 2400 && kindCount.mountain < want && footprints.length < MAX_HOUSES; tries++) {
          randomDir(mountainRng, spot)
          if (heightAboveSea(spot, params, surface) < mountainMin) continue
          const road = nearestRoad(spot)
          if (road && road.angleTo(spot) * PLANET_RADIUS < 4) towardTangent(spot, road, forward)
          else fallDirection(spot, params, surface, forward)
          place('mountain', spot, forward, mountainRng)
        }
      }

      // Stilt houses in shallow water near a shore. The door faces the shore.
      if (houseModels.water) {
        const want = Math.max(1, Math.round(HOUSE_RULES.count.water * houseAmount))
        const sea = seaRadius(params)
        for (let tries = 0; tries < 3600 && kindCount.water < want && footprints.length < MAX_HOUSES; tries++) {
          randomDir(waterRng, spot)
          if (groundRadius(spot, params, surface) > sea - HOUSE_RULES.water.minSupportDepth) continue
          if (shoreDirection(spot, params, surface, forward, HOUSE_RULES.water.maxShoreDistance) === Infinity) continue
          place('water', spot, forward, waterRng)
        }
      }
    }

    const treeCount = Math.round((params.planetTrees ?? 0.5) * MAX_TREES)
    for (let t = 0, tries = 0; t < treeCount && tries < treeCount * 14; tries++) {
      randomDir(rng, spot)
      if (!aboveShore(spot, params, surface)) continue
      if (!clearOfRoads(spot, width / 2 + 0.45)) continue
      if (footprints.some((f) => gapToBox(spot, f) < 0.55)) continue
      towardTangent(spot, randomDir(rng, posVec), forward)
      const scale = 0.85 + rng() * 0.4
      const r = groundRadius(spot, params, surface) - TREE_SINK
      if (push(kinds.trunks, spot, forward, scale, r) < 0) break
      push(kinds.canopies, spot, forward, scale, r, LEAF_COLORS[Math.floor(rng() * LEAF_COLORS.length)])
      sites.trees.push(spot.clone().multiplyScalar(r))
      trunks.push({
        dir: spot.clone(),
        forward: forward.clone(),
        scale,
        groundRadius: r,
        radius: 0.11 * scale,
        collisionRadius: 0.11 * scale,
        alive: true,
        index: trunks.length,
      })
      t++
    }

    counts.towns = nodes.filter((node) => node.used).length
    counts.roads = edges.length
    counts.houses = walls.length
    counts.placeholderHouses = kinds.walls.n
    counts.landHouses = kindCount.land
    counts.waterHouses = kindCount.water
    counts.mountainHouses = kindCount.mountain
    counts.lamps = kinds.lamps.n
    counts.trees = kinds.trunks.n
    counts.unusedTowns = nodes.filter((node) => !node.used).length

    const lift = (dir) => {
      const r = groundRadius(dir, params, surface) + 0.06
      return [dir.x * r, dir.y * r, dir.z * r]
    }
    const segs = []
    for (const edge of edges) {
      for (let k = 1; k < edge.pts.length; k++) segs.push(...lift(edge.pts[k - 1]), ...lift(edge.pts[k]))
    }
    network.lines = new Float32Array(segs)
    network.nodes = new Float32Array(nodes.filter((node) => node.used).flatMap((node) => lift(node.dir)))
    network.unused = new Float32Array(nodes.filter((node) => !node.used).flatMap((node) => lift(node.dir)))

    for (const kind of Object.values(kinds)) if (kind !== kinds.cars) finish(kind)
    for (const entry of Object.values(modelKinds)) finishModel(entry)
  }

  const carDir = new THREE.Vector3()
  const carForward = new THREE.Vector3()
  const carRight = new THREE.Vector3()

  const spawnCar = (index) => {
    const edge = Math.floor(Math.random() * edges.length)
    const sign = Math.random() < 0.5 ? 1 : -1
    cars[index] = {
      edge,
      sign,
      s: Math.random() * edges[edge].total,
      speed: 1.2 + Math.random() * 0.8,
      color: CAR_COLORS[index % CAR_COLORS.length],
      dir: new THREE.Vector3(0, 1, 0),
      forward: new THREE.Vector3(0, 0, 1),
      side: new THREE.Vector3(),
      slide: new THREE.Vector3(),
      stun: 0,
      offRoad: false,
      halfX: 0.16,
      halfZ: 0.28,
    }
    kinds.cars.mesh.setColorAt(index, color.set(cars[index].color))
    kinds.cars.mesh.instanceColor.needsUpdate = true
  }

  const snapToRoad = (car) => {
    if (!edges.length) return
    let bestDot = -2
    let bestEdge = car.edge
    let bestS = car.s
    for (let e = 0; e < edges.length; e++) {
      const pts = edges[e].pts
      const step = Math.max(1, Math.floor(pts.length / 18))
      for (let k = 0; k < pts.length; k += step) {
        const d = car.dir.dot(pts[k])
        if (d > bestDot) {
          bestDot = d
          bestEdge = e
          bestS = edges[e].cum[k]
        }
      }
    }
    car.edge = bestEdge
    car.s = bestS
    car.offRoad = false
    car.slide.set(0, 0, 0)
  }

  const writeCar = (index, params, surface) => {
    const car = cars[index]
    if (!car?.dir) return
    writeInstance(
      kinds.cars,
      index,
      car.dir,
      car.forward,
      1,
      groundRadius(car.dir, params, surface),
    )
  }

  /** Drives the cars. Call every frame after `build`. */
  const update = (dt, params, surface) => {
    root.visible = params.planetRoads !== false && params.debug?.hideTown !== true
    const kind = kinds.cars
    const count = edges.length ? Math.min(MAX_CARS, Math.round(params.planetCars ?? 5)) : 0
    const width = params.planetRoadWidth ?? 0.4
    for (let i = 0; i < count; i++) {
      if (!cars[i]) spawnCar(i)
      const car = cars[i]
      if (car.stun > 0) car.stun -= dt

      const sliding = slideOnPlanet(car, dt, params, surface)
      if (sliding) {
        writeCar(i, params, surface)
        continue
      }

      if (car.stun > 0) {
        writeCar(i, params, surface)
        continue
      }

      if (car.offRoad) snapToRoad(car)

      let edge = edges[car.edge]
      if (!edge) {
        spawnCar(i)
        continue
      }
      car.s += car.speed * dt * car.sign
      if (car.s > edge.total || car.s < 0) {
        const node = car.s > edge.total ? edge.b : edge.a
        const options = adjacency[node].filter((e) => e !== car.edge)
        const next = options.length ? options[Math.floor(Math.random() * options.length)] : car.edge
        car.edge = next
        edge = edges[next]
        car.sign = edge.a === node ? 1 : -1
        car.s = car.sign > 0 ? 0 : edge.total
      }

      const s = THREE.MathUtils.clamp(car.s, 0, edge.total)
      let k = 1
      while (k < edge.cum.length - 1 && edge.cum[k] < s) k++
      const t = (s - edge.cum[k - 1]) / Math.max(1e-6, edge.cum[k] - edge.cum[k - 1])
      carDir.copy(edge.pts[k - 1]).lerp(edge.pts[k], t).normalize()
      towardTangent(carDir, car.sign > 0 ? edge.pts[k] : edge.pts[k - 1], carForward)
      carRight.crossVectors(carForward, carDir)
      car.dir.copy(carDir).addScaledVector(carRight, (width * 0.24) / PLANET_RADIUS).normalize()
      car.forward.copy(carForward)
      writeCar(i, params, surface)
    }
    if (cars.length > count) cars.length = count

    kind.n = count
    finish(kind)
  }

  const syncCars = (params, surface) => {
    const count = kinds.cars.n
    for (let i = 0; i < count; i++) writeCar(i, params, surface)
    finish(kinds.cars)
  }

  /** Where the walker is standing: water, shore, house, road, car, forest, jammed, or land. */
  const placeAt = (dir, extras = {}) => {
    if (!dir) return 'land'
    const delta = extras.delta ?? 0
    const stuck = extras.stuck ?? 0
    const radius = extras.radius ?? 0.1
    if (delta < 0) return 'water'
    if (extras.hideTown === true) return delta < SHORE_CLEAR + 0.32 ? 'shore' : 'land'

    let houseGap = Infinity
    for (const wall of walls) {
      const gap = gapToBox(dir, wall)
      if (gap < houseGap) houseGap = gap
    }
    const nearHouse = houseGap < 0.55 + radius

    let treeNear = 0
    let treeGap = Infinity
    const treeReach = Math.cos(1.2 / PLANET_RADIUS)
    for (const trunk of trunks) {
      if (!trunk || trunk.alive === false || !(trunk.radius > 0)) continue
      if (dir.dot(trunk.dir) < treeReach) continue
      const gap = Math.max(0, dir.angleTo(trunk.dir) * PLANET_RADIUS - (trunk.radius ?? 0))
      if (gap < treeGap) treeGap = gap
      if (gap < 0.9) treeNear += 1
    }
    const inTrees = treeNear >= 3 || treeGap < 0.22 + radius

    let carGap = Infinity
    for (const car of cars) {
      const gap = gapToBox(dir, car)
      if (gap < carGap) carGap = gap
    }
    const nearCar = carGap < 0.5 + radius

    let roadGap = Infinity
    const roadReach = Math.cos(1.15 / PLANET_RADIUS)
    for (const point of roadPoints) {
      if (dir.dot(point) < roadReach) continue
      const gap = dir.angleTo(point) * PLANET_RADIUS
      if (gap < roadGap) roadGap = gap
    }
    const nearRoad = roadGap < 0.55

    if (stuck >= 2 && nearHouse && treeNear >= 1) return 'jammed'
    if (stuck >= 2 && inTrees) return 'forest'
    if (nearCar) return 'car'
    if (nearHouse) return 'house'
    if (delta < SHORE_CLEAR + 0.32) return 'shore'
    if (nearRoad) return 'road'
    return 'land'
  }

  const dispose = () => {
    disposed = true
    for (const material of owned) material.dispose()
    for (const geometry of Object.values(geometries)) geometry.dispose()
    for (const geometry of ownedGeometries) geometry.dispose()
    for (const kind of Object.values(kinds)) {
      kind.mesh.dispose()
      kind.ink.dispose()
    }
    // Only the instance buffers are ours. The GLB geometry and materials are shared through the
    // module cache with every other town, so they stay alive.
    for (const entry of Object.values(modelKinds)) {
      for (const part of entry.parts) {
        part.mesh.dispose()
        part.ink.dispose()
      }
      entry.proxy.dispose()
    }
    roadTexture.dispose()
  }

  const inspectMeshes = () =>
    [
      ...Object.values(modelKinds).map((entry) => entry.proxy),
      kinds.walls.mesh,
      kinds.walls.ink,
      kinds.roofs.mesh,
      kinds.roofs.ink,
      kinds.doors.mesh,
      kinds.doors.ink,
      kinds.trunks.mesh,
      kinds.trunks.ink,
      kinds.canopies.mesh,
      kinds.canopies.ink,
      kinds.lamps.mesh,
      kinds.lamps.ink,
      kinds.cars.mesh,
      kinds.cars.ink,
    ].filter(Boolean)

  const identifyPick = (object, instanceId) => {
    const index = instanceId ?? 0
    for (const entry of Object.values(modelKinds)) {
      if (object === entry.proxy) {
        return { type: 'house', index: entry.ids[index] ?? index, instance: index, mesh: entry.proxy }
      }
    }
    if (
      object === kinds.walls.mesh ||
      object === kinds.walls.ink ||
      object === kinds.roofs.mesh ||
      object === kinds.roofs.ink ||
      object === kinds.doors.mesh ||
      object === kinds.doors.ink
    ) {
      return { type: 'house', index: legacyIds[index] ?? index, instance: index, mesh: kinds.walls.mesh }
    }
    if (
      object === kinds.trunks.mesh ||
      object === kinds.trunks.ink ||
      object === kinds.canopies.mesh ||
      object === kinds.canopies.ink
    ) {
      return { type: 'tree', index, mesh: kinds.trunks.mesh }
    }
    if (object === kinds.lamps.mesh || object === kinds.lamps.ink) {
      return { type: 'lamp', index, mesh: kinds.lamps.mesh }
    }
    if (object === kinds.cars.mesh || object === kinds.cars.ink) {
      return { type: 'car', index, mesh: kinds.cars.mesh }
    }
    return null
  }

  const showKind = (kind, on) => {
    if (!kind?.mesh) return
    kind.mesh.visible = on
    if (kind.ink) kind.ink.visible = on
  }

  const showModels = (on) => {
    housesVisible = on
    for (const entry of Object.values(modelKinds)) {
      for (const part of entry.parts) {
        part.mesh.visible = on
        part.ink.visible = on
      }
    }
  }

  const setProcess = (mask) => {
    if (!mask) {
      showModels(true)
      showKind(kinds.walls, true)
      showKind(kinds.roofs, true)
      showKind(kinds.doors, true)
      showKind(kinds.trunks, true)
      showKind(kinds.canopies, true)
      showKind(kinds.lamps, true)
      showKind(kinds.cars, true)
      root.visible = true
      return
    }
    showModels(mask.houses === true)
    showKind(kinds.walls, mask.houses === true)
    showKind(kinds.roofs, mask.houses === true)
    showKind(kinds.doors, mask.houses === true)
    showKind(kinds.trunks, mask.trees === true)
    showKind(kinds.canopies, mask.trees === true)
    showKind(kinds.lamps, mask.lamps === true)
    showKind(kinds.cars, mask.cars === true)
    root.visible = Boolean(mask.houses || mask.trees || mask.lamps || mask.cars)
  }

  const zeroScale = new THREE.Vector3(1e-4, 1e-4, 1e-4)

  /** Hide or restore a town tree instance. Chopped trees leave collision and draw disabled until restored. */
  const setTreeAlive = (index, alive) => {
    const trunk = trunks[index]
    if (!trunk?.dir) return false
    const was = trunk.alive !== false
    const next = alive !== false
    if (was === next) return false
    trunk.alive = next
    trunk.radius = next ? trunk.collisionRadius ?? trunk.radius : 0
    const scale = next ? trunk.scale ?? 1 : 0
    const ground = trunk.groundRadius ?? PLANET_RADIUS
    const forward = trunk.forward ?? new THREE.Vector3(0, 0, 1)
    if (next) {
      writeInstance(kinds.trunks, index, trunk.dir, forward, scale, ground)
      writeInstance(kinds.canopies, index, trunk.dir, forward, scale, ground)
    } else {
      sideVec.crossVectors(trunk.dir, forward)
      if (sideVec.lengthSq() < 1e-10) sideVec.set(1, 0, 0)
      basis.makeBasis(sideVec.normalize(), trunk.dir, forward)
      quat.setFromRotationMatrix(basis)
      posVec.copy(trunk.dir).multiplyScalar(ground)
      matrix.compose(posVec, quat, zeroScale)
      kinds.trunks.mesh.setMatrixAt(index, matrix)
      kinds.canopies.mesh.setMatrixAt(index, matrix)
    }
    kinds.trunks.mesh.instanceMatrix.needsUpdate = true
    kinds.canopies.mesh.instanceMatrix.needsUpdate = true
    return true
  }

  const isTreeAlive = (index) => {
    const trunk = trunks[index]
    return Boolean(trunk && trunk.alive !== false && trunk.radius > 0)
  }

  /** Nearest living tree within `maxDist` world units; returns `{ index, dist, trunk }` or null. */
  const nearestTree = (dir, maxDist = 1.4) => {
    if (!dir || !trunks.length) return null
    const reach = Math.cos(maxDist / PLANET_RADIUS)
    let best = null
    let bestDist = maxDist
    for (let i = 0; i < trunks.length; i++) {
      const trunk = trunks[i]
      if (!trunk || trunk.alive === false || !(trunk.radius > 0)) continue
      if (dir.dot(trunk.dir) < reach) continue
      const dist = dir.angleTo(trunk.dir) * PLANET_RADIUS
      if (dist < bestDist) {
        bestDist = dist
        best = { index: i, dist, trunk }
      }
    }
    return best
  }

  return {
    root,
    roadTexture,
    walls,
    trunks,
    cars,
    sites,
    counts,
    build,
    update,
    syncCars,
    placeAt,
    inspectMeshes,
    identifyPick,
    setProcess,
    setTreeAlive,
    isTreeAlive,
    nearestTree,
    /** Unit-sphere samples along painted roads (for infrastructure / navigation checks). */
    getRoadPoints: () => roadPoints,
    /** 'loading' | 'ready' | 'partial' | 'failed' for the GLB houses. */
    modelStatus: () => modelStatus,
    /** Models that did not load: `{ kind, url, error }`. */
    modelFailures: () => modelFailed,
    /** Called once the GLB houses finish loading, so the owner can rebuild the town. */
    onModelsReady: (callback) => {
      onModelsReady = callback
      if (modelStatus !== 'loading') callback(modelStatus)
    },
    network,
    roadLayout,
    dispose,
  }
}
