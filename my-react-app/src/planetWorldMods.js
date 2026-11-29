import * as THREE from 'three'
import { PLANET_RADIUS } from './planet.js'
import { groundRadius, isWater } from './planetWalker.js'
import { heightAboveSea, mountainElevation } from './planetHouses.js'

/**
 * Durable world modifications driven by villager work.
 * Trees are removed via town instance APIs; minerals / farms / gatherables use
 * lightweight instanced proxies. Inventories update per action; resources regenerate
 * over sim time. Cleared on intentional town rebuild (seed / layout change).
 */

const MAX_MINERALS = 180
const MAX_GATHERABLES = 220
const MAX_FARMS = 160
const MAX_CROPS = 160

const TREE_REGEN = [95, 175]
const MINERAL_REGEN = [55, 110]
const GATHER_REGEN = [35, 75]
const FARM_GROW = [22, 40]
const FALLOW_TIME = [18, 32]
const ACTION_COOLDOWN = 2.4
const WORK_REACH = 1.15

const emptyInv = () => ({ wood: 0, stone: 0, ore: 0, crops: 0, forage: 0 })

function mulberry(seed) {
  let a = (seed >>> 0) || 1
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function randRange(rng, [lo, hi]) {
  return lo + rng() * (hi - lo)
}

function arc(a, b) {
  return Math.acos(Math.min(1, Math.max(-1, a.dot(b)))) * PLANET_RADIUS
}

function towardTangent(dir, to, out) {
  out.copy(to).addScaledVector(dir, -to.dot(dir))
  if (out.lengthSq() < 1e-10) out.set(0, 1, 0).cross(dir)
  return out.normalize()
}

function makeInstanceKind(geometry, material, capacity, root, owned) {
  const mesh = new THREE.InstancedMesh(geometry, material, capacity)
  mesh.count = 0
  mesh.frustumCulled = false
  mesh.castShadow = false
  mesh.receiveShadow = true
  root.add(mesh)
  owned.push(geometry, material)
  return { mesh, n: 0 }
}

/**
 * @param {{ gradientMap?: THREE.Texture }} [opts]
 */
export function createPlanetWorldMods(opts = {}) {
  const root = new THREE.Group()
  root.name = 'planet-world-mods'
  const owned = []
  let disposed = false
  let generation = 0

  const soilMat = new THREE.MeshToonMaterial({
    color: '#6b4a2e',
    gradientMap: opts.gradientMap ?? null,
  })
  const cropMat = new THREE.MeshToonMaterial({
    color: '#6faf4a',
    gradientMap: opts.gradientMap ?? null,
  })
  const mineralMat = new THREE.MeshToonMaterial({
    color: '#8a8f97',
    gradientMap: opts.gradientMap ?? null,
  })
  const oreMat = new THREE.MeshToonMaterial({
    color: '#c4a35a',
    gradientMap: opts.gradientMap ?? null,
  })
  const forageMat = new THREE.MeshToonMaterial({
    color: '#c45c7a',
    gradientMap: opts.gradientMap ?? null,
  })

  const soilGeo = new THREE.CylinderGeometry(0.28, 0.3, 0.045, 7).translate(0, 0.02, 0)
  const cropGeo = new THREE.ConeGeometry(0.07, 0.28, 5).translate(0, 0.16, 0)
  const mineralGeo = new THREE.DodecahedronGeometry(0.16, 0)
  const oreGeo = new THREE.OctahedronGeometry(0.11, 0)
  const forageGeo = new THREE.SphereGeometry(0.07, 5, 4)

  const soils = makeInstanceKind(soilGeo, soilMat, MAX_FARMS, root, owned)
  const crops = makeInstanceKind(cropGeo, cropMat, MAX_CROPS, root, owned)
  const minerals = makeInstanceKind(mineralGeo, mineralMat, MAX_MINERALS, root, owned)
  const ores = makeInstanceKind(oreGeo, oreMat, MAX_MINERALS, root, owned)
  const forages = makeInstanceKind(forageGeo, forageMat, MAX_GATHERABLES, root, owned)

  const matrix = new THREE.Matrix4()
  const basis = new THREE.Matrix4()
  const quat = new THREE.Quaternion()
  const scaleVec = new THREE.Vector3()
  const posVec = new THREE.Vector3()
  const sideVec = new THREE.Vector3()
  const forward = new THREE.Vector3()
  const spot = new THREE.Vector3()
  const tmp = new THREE.Vector3()
  const zeroScale = new THREE.Vector3(1e-4, 1e-4, 1e-4)

  /** @type {{ dir: THREE.Vector3, amount: number, max: number, regen: number, index: number, alive: boolean }[]} */
  const mineralSites = []
  /** @type {{ dir: THREE.Vector3, alive: boolean, regen: number, index: number }[]} */
  const gatherSites = []
  /** @type {{ dir: THREE.Vector3, stage: number, timer: number, houseId: number, index: number }[]} */
  const farmPlots = []
  /** @type {{ index: number, regen: number }[]} */
  const choppedTrees = []

  const inventories = new Map()
  const householdInv = new Map()
  const actionCool = new Map()
  let townRef = null
  let stats = {
    treesChopped: 0,
    mineralsMined: 0,
    farms: 0,
    gatherTaken: 0,
    wood: 0,
    stone: 0,
    ore: 0,
    crops: 0,
    forage: 0,
  }

  const writeProxy = (kind, index, dir, scale, radius, yLift = 0) => {
    towardTangent(dir, tmp.set(0, 1, 0), forward)
    sideVec.crossVectors(dir, forward).normalize()
    basis.makeBasis(sideVec, dir, forward)
    quat.setFromRotationMatrix(basis)
    posVec.copy(dir).multiplyScalar(radius + yLift)
    scaleVec.setScalar(scale)
    matrix.compose(posVec, quat, scaleVec)
    kind.mesh.setMatrixAt(index, matrix)
  }

  const hideProxy = (kind, index) => {
    matrix.compose(posVec.set(0, 0, 0), quat.identity(), zeroScale)
    kind.mesh.setMatrixAt(index, matrix)
  }

  const finishKind = (kind) => {
    kind.mesh.count = Math.max(kind.n, 0)
    kind.mesh.instanceMatrix.needsUpdate = true
  }

  const clearVisuals = () => {
    for (const kind of [soils, crops, minerals, ores, forages]) {
      kind.n = 0
      finishKind(kind)
    }
  }

  const invOf = (villagerId) => {
    if (!inventories.has(villagerId)) inventories.set(villagerId, emptyInv())
    return inventories.get(villagerId)
  }

  const houseInvOf = (houseId) => {
    if (!householdInv.has(houseId)) householdInv.set(houseId, emptyInv())
    return householdInv.get(houseId)
  }

  const addLoot = (villager, loot) => {
    if (!villager?.id || !loot) return
    const bag = invOf(villager.id)
    const house = houseInvOf(villager.homeHouseId)
    for (const [key, amount] of Object.entries(loot)) {
      if (!amount) continue
      bag[key] = (bag[key] ?? 0) + amount
      house[key] = (house[key] ?? 0) + amount
      if (key in stats) stats[key] += amount
    }
    villager.inventory = { ...bag }
  }

  const recomputeTotals = () => {
    const totals = emptyInv()
    for (const bag of inventories.values()) {
      for (const key of Object.keys(totals)) totals[key] += bag[key] ?? 0
    }
    Object.assign(stats, totals)
    stats.treesChopped = choppedTrees.length
    stats.farms = farmPlots.length
    stats.gatherTaken = gatherSites.filter((g) => !g.alive).length
    stats.mineralsMined = mineralSites.reduce((n, m) => n + (m.max - m.amount), 0)
  }

  const seedMinerals = (params, surface, rng) => {
    mineralSites.length = 0
    minerals.n = 0
    ores.n = 0
    const mountainMin = mountainElevation(params)
    const want = 40 + Math.round((params.planetRelief ?? 0.55) * 80)
    for (let tries = 0; tries < want * 18 && mineralSites.length < Math.min(MAX_MINERALS, want); tries++) {
      const y = rng() * 2 - 1
      const t = rng() * Math.PI * 2
      const s = Math.sqrt(1 - y * y)
      spot.set(s * Math.cos(t), y, s * Math.sin(t))
      if (isWater(spot, params, surface, 0.06)) continue
      const elev = heightAboveSea(spot, params, surface)
      if (elev < mountainMin * 0.72) continue
      if (mineralSites.some((m) => arc(m.dir, spot) < 0.85)) continue
      const amount = 2 + Math.floor(rng() * 4)
      const index = mineralSites.length
      const r = groundRadius(spot, params, surface)
      writeProxy(minerals, index, spot, 0.85 + rng() * 0.4, r)
      writeProxy(ores, index, spot, 0.7 + rng() * 0.35, r, 0.12)
      mineralSites.push({
        dir: spot.clone(),
        amount,
        max: amount,
        regen: 0,
        index,
        alive: true,
      })
      minerals.n = index + 1
      ores.n = index + 1
    }
    finishKind(minerals)
    finishKind(ores)
  }

  const seedGatherables = (params, surface, town, rng) => {
    gatherSites.length = 0
    forages.n = 0
    const candidates = []
    const trunks = town?.trunks ?? []
    for (const trunk of trunks) {
      if (!trunk?.dir || trunk.alive === false) continue
      candidates.push(trunk.dir)
    }
    for (const wall of town?.walls ?? []) {
      if (wall?.dir) candidates.push(wall.dir)
    }
    const want = Math.min(MAX_GATHERABLES, 60 + Math.round((params.planetTrees ?? 0.5) * 100))
    for (let i = 0; i < want; i++) {
      if (!candidates.length) break
      const base = candidates[Math.floor(rng() * candidates.length)]
      const angle = rng() * Math.PI * 2
      const reach = 0.45 + rng() * 1.1
      towardTangent(base, tmp.set(Math.cos(angle), 0, Math.sin(angle)).normalize(), forward)
      sideVec.crossVectors(base, forward).normalize()
      spot
        .copy(base)
        .multiplyScalar(Math.cos(reach / PLANET_RADIUS))
        .addScaledVector(
          sideVec.clone().multiplyScalar(Math.cos(angle)).addScaledVector(forward, Math.sin(angle)).normalize(),
          Math.sin(reach / PLANET_RADIUS),
        )
        .normalize()
      if (isWater(spot, params, surface, 0.05)) continue
      if (gatherSites.some((g) => arc(g.dir, spot) < 0.35)) continue
      const index = gatherSites.length
      const r = groundRadius(spot, params, surface)
      writeProxy(forages, index, spot, 0.9 + rng() * 0.35, r, 0.05)
      gatherSites.push({ dir: spot.clone(), alive: true, regen: 0, index })
      forages.n = index + 1
    }
    finishKind(forages)
  }

  const refreshFarmVisual = (plot, params, surface) => {
    const r = groundRadius(plot.dir, params, surface)
    const soilScale = plot.stage >= 0 ? 1 : 0.55
    writeProxy(soils, plot.index, plot.dir, soilScale, r)
    if (plot.stage >= 1) {
      const cropScale = plot.stage >= 2 ? 1.15 : 0.55 + plot.stage * 0.35
      writeProxy(crops, plot.index, plot.dir, cropScale, r, 0.02)
    } else {
      hideProxy(crops, plot.index)
    }
    soils.mesh.instanceMatrix.needsUpdate = true
    crops.mesh.instanceMatrix.needsUpdate = true
  }

  const refreshMineralVisual = (site, params, surface) => {
    const r = groundRadius(site.dir, params, surface)
    if (!site.alive || site.amount <= 0) {
      hideProxy(minerals, site.index)
      hideProxy(ores, site.index)
    } else {
      const t = site.amount / Math.max(1, site.max)
      writeProxy(minerals, site.index, site.dir, 0.55 + t * 0.7, r)
      writeProxy(ores, site.index, site.dir, 0.45 + t * 0.55, r, 0.1)
    }
    minerals.mesh.instanceMatrix.needsUpdate = true
    ores.mesh.instanceMatrix.needsUpdate = true
  }

  const refreshGatherVisual = (site, params, surface) => {
    if (!site.alive) {
      hideProxy(forages, site.index)
    } else {
      const r = groundRadius(site.dir, params, surface)
      writeProxy(forages, site.index, site.dir, 1, r, 0.05)
    }
    forages.mesh.instanceMatrix.needsUpdate = true
  }

  /** Full reset — call after town.build. Clears farm/mineral/gather mods tied to the old layout. */
  const reset = (town, params, surface) => {
    if (disposed) return
    generation += 1
    townRef = town
    mineralSites.length = 0
    gatherSites.length = 0
    farmPlots.length = 0
    choppedTrees.length = 0
    inventories.clear()
    householdInv.clear()
    actionCool.clear()
    stats = {
      treesChopped: 0,
      mineralsMined: 0,
      farms: 0,
      gatherTaken: 0,
      wood: 0,
      stone: 0,
      ore: 0,
      crops: 0,
      forage: 0,
    }
    clearVisuals()
    if (!town || !params || !surface) {
      root.visible = false
      return
    }
    const rng = mulberry(Math.round(params.planetTownSeed ?? 1) * 7919 + 41)
    seedMinerals(params, surface, rng)
    seedGatherables(params, surface, town, rng)
    soils.n = 0
    crops.n = 0
    finishKind(soils)
    finishKind(crops)
    root.visible = params.planetVillagers !== false && params.debug?.hideTown !== true
  }

  const nearestMineral = (dir, maxDist = WORK_REACH) => {
    let best = null
    let bestDist = maxDist
    for (const site of mineralSites) {
      if (!site.alive || site.amount <= 0) continue
      const d = arc(dir, site.dir)
      if (d < bestDist) {
        bestDist = d
        best = site
      }
    }
    return best
  }

  const nearestGather = (dir, maxDist = WORK_REACH) => {
    let best = null
    let bestDist = maxDist
    for (const site of gatherSites) {
      if (!site.alive) continue
      const d = arc(dir, site.dir)
      if (d < bestDist) {
        bestDist = d
        best = site
      }
    }
    return best
  }

  const nearestFarm = (dir, maxDist = WORK_REACH) => {
    let best = null
    let bestDist = maxDist
    for (const plot of farmPlots) {
      const d = arc(dir, plot.dir)
      if (d < bestDist) {
        bestDist = d
        best = plot
      }
    }
    return best
  }

  const canAct = (villagerId, now) => (actionCool.get(villagerId) ?? 0) <= now

  const markActed = (villagerId, now) => {
    actionCool.set(villagerId, now + ACTION_COOLDOWN)
  }

  const chopTree = (villager, town, now) => {
    const hit = town?.nearestTree?.(villager.walker.dir, WORK_REACH)
    if (!hit) return null
    if (!town.setTreeAlive(hit.index, false)) return null
    choppedTrees.push({ index: hit.index, regen: randRange(Math.random, TREE_REGEN) })
    const wood = 1 + Math.floor(Math.random() * 2)
    addLoot(villager, { wood })
    stats.treesChopped = choppedTrees.length
    markActed(villager.id, now)
    return { kind: 'chop', wood, index: hit.index }
  }

  const mineDeposit = (villager, params, surface, now) => {
    const site = nearestMineral(villager.walker.dir, WORK_REACH)
    if (!site) return null
    site.amount -= 1
    const stone = 1
    const ore = Math.random() < 0.45 ? 1 : 0
    addLoot(villager, { stone, ore })
    if (site.amount <= 0) site.alive = false
    if (site.regen <= 0) site.regen = randRange(Math.random, MINERAL_REGEN)
    refreshMineralVisual(site, params, surface)
    stats.mineralsMined += 1
    markActed(villager.id, now)
    return { kind: 'mine', stone, ore, remaining: site.amount }
  }

  const gatherFlora = (villager, params, surface, now) => {
    const site = nearestGather(villager.walker.dir, WORK_REACH)
    if (!site) return null
    site.alive = false
    site.regen = randRange(Math.random, GATHER_REGEN)
    addLoot(villager, { forage: 1 })
    refreshGatherVisual(site, params, surface)
    stats.gatherTaken += 1
    markActed(villager.id, now)
    return { kind: 'gather', forage: 1 }
  }

  const farmAt = (villager, params, surface, now) => {
    let plot = nearestFarm(villager.walker.dir, 0.55)
    if (plot) {
      if (plot.stage < 0) {
        plot.stage = 0
        plot.timer = randRange(Math.random, FARM_GROW)
        refreshFarmVisual(plot, params, surface)
        markActed(villager.id, now)
        return { kind: 'till', stage: 0 }
      }
      if (plot.stage >= 2) {
        addLoot(villager, { crops: 1 + Math.floor(Math.random() * 2) })
        plot.stage = -1
        plot.timer = randRange(Math.random, FALLOW_TIME)
        refreshFarmVisual(plot, params, surface)
        markActed(villager.id, now)
        return { kind: 'harvest', crops: villager.inventory?.crops }
      }
      // Tend / accelerate growth
      plot.timer = Math.max(0, plot.timer - 8)
      markActed(villager.id, now)
      return { kind: 'tend', stage: plot.stage }
    }

    if (farmPlots.length >= MAX_FARMS) return null
    if (isWater(villager.walker.dir, params, surface, 0.08)) return null
    const elev = heightAboveSea(villager.walker.dir, params, surface)
    if (elev < 0.15) return null
    if (elev > mountainElevation(params) * 1.05) return null
    if (farmPlots.some((p) => arc(p.dir, villager.walker.dir) < 0.42)) return null

    const index = farmPlots.length
    plot = {
      dir: villager.walker.dir.clone(),
      stage: 0,
      timer: randRange(Math.random, FARM_GROW),
      houseId: villager.homeHouseId,
      index,
    }
    farmPlots.push(plot)
    soils.n = Math.max(soils.n, index + 1)
    crops.n = Math.max(crops.n, index + 1)
    finishKind(soils)
    finishKind(crops)
    refreshFarmVisual(plot, params, surface)
    stats.farms = farmPlots.length
    markActed(villager.id, now)
    return { kind: 'plant', stage: 0 }
  }

  const occupationOf = (villager) => villager?.occupation || ''

  /**
   * Prefer a work target dir for the villager's current activity.
   * Returns a unit direction or null (caller falls back to wander).
   */
  const pickGoal = (villager, home, activity, town, params, surface, rng) => {
    const job = occupationOf(villager)
    const farmer = job === 'Farmer' || job === 'Gardener' || job === 'Miller' || job === 'Baker'
    const miner = job === 'Crafter' || job === 'Builder' || job === 'Keeper'
    const gatherer = job === 'Gatherer' || job === 'Fisher' || activity === 'collect'

    const tryPick = (chooser, chance) => {
      if (rng() > chance) return null
      return chooser()
    }

    if (activity === 'collect' || gatherer) {
      const g =
        tryPick(() => {
          const site = gatherSites.find((s) => s.alive && arc(home, s.dir) < 4.5)
          return site?.dir.clone() ?? null
        }, 0.55) ||
        tryPick(() => {
          const hit = town?.nearestTree?.(home, 4.2)
          return hit?.trunk?.dir?.clone?.() ?? null
        }, 0.7)
      if (g) return g
    }

    if (activity === 'work') {
      if (farmer) {
        const existing = farmPlots.find(
          (p) => p.houseId === villager.homeHouseId && (p.stage < 0 || p.stage >= 2 || p.stage === 0),
        )
        if (existing) return existing.dir.clone()
        // Arable patch near home
        const angle = rng() * Math.PI * 2
        const reach = 0.7 + rng() * 1.4
        towardTangent(home, tmp.set(1, 0, 0), forward)
        sideVec.crossVectors(home, forward).normalize()
        const heading = sideVec
          .clone()
          .multiplyScalar(Math.cos(angle))
          .addScaledVector(forward, Math.sin(angle))
          .normalize()
        return home
          .clone()
          .multiplyScalar(Math.cos(reach / PLANET_RADIUS))
          .addScaledVector(heading, Math.sin(reach / PLANET_RADIUS))
          .normalize()
      }
      if (miner) {
        let best = null
        let bestDist = 5.5
        for (const site of mineralSites) {
          if (!site.alive || site.amount <= 0) continue
          const d = arc(home, site.dir)
          if (d < bestDist) {
            bestDist = d
            best = site
          }
        }
        if (best) return best.dir.clone()
      }
      const tree = town?.nearestTree?.(home, 4.5)
      if (tree) return tree.trunk.dir.clone()
      const mineral = nearestMineral(home, 5)
      if (mineral) return mineral.dir.clone()
    }

    return null
  }

  /**
   * Apply a world effect at the villager's feet based on activity / local resources.
   */
  const performAction = (villager, activity, town, params, surface, simTime) => {
    if (disposed || !villager || villager.role === 'child') return null
    if (!canAct(villager.id, simTime)) return null
    const job = occupationOf(villager)
    const farmer = job === 'Farmer' || job === 'Gardener' || job === 'Miller' || job === 'Baker'
    const miner = job === 'Crafter' || job === 'Builder' || job === 'Keeper'

    if (activity === 'collect') {
      return gatherFlora(villager, params, surface, simTime) || chopTree(villager, town, simTime)
    }

    if (activity === 'work') {
      if (farmer) {
        return (
          farmAt(villager, params, surface, simTime) ||
          gatherFlora(villager, params, surface, simTime) ||
          chopTree(villager, town, simTime)
        )
      }
      if (miner) {
        return (
          mineDeposit(villager, params, surface, simTime) ||
          chopTree(villager, town, simTime) ||
          gatherFlora(villager, params, surface, simTime)
        )
      }
      return (
        chopTree(villager, town, simTime) ||
        mineDeposit(villager, params, surface, simTime) ||
        farmAt(villager, params, surface, simTime) ||
        gatherFlora(villager, params, surface, simTime)
      )
    }

    if (activity === 'explore') {
      // Light foraging while exploring.
      if (Math.random() < 0.35) return gatherFlora(villager, params, surface, simTime)
    }
    return null
  }

  let simTime = 0

  const update = (dt, params, surface, town) => {
    if (disposed) return
    const enabled = params?.planetVillagers !== false
    const hideTown = params?.debug?.hideTown === true
    root.visible = enabled && !hideTown
    if (!enabled || hideTown || !surface) return

    simTime += dt
    townRef = town ?? townRef

    // Tree regeneration
    for (let i = choppedTrees.length - 1; i >= 0; i--) {
      const entry = choppedTrees[i]
      entry.regen -= dt
      if (entry.regen > 0) continue
      if (townRef?.setTreeAlive?.(entry.index, true)) {
        choppedTrees.splice(i, 1)
      } else {
        choppedTrees.splice(i, 1)
      }
    }

    // Mineral regeneration (one unit at a time)
    for (const site of mineralSites) {
      if (site.amount >= site.max) continue
      site.regen -= dt
      if (site.regen > 0) continue
      site.amount = Math.min(site.max, site.amount + 1)
      site.alive = true
      site.regen = randRange(Math.random, MINERAL_REGEN)
      refreshMineralVisual(site, params, surface)
    }

    // Gatherable regeneration
    for (const site of gatherSites) {
      if (site.alive) continue
      site.regen -= dt
      if (site.regen > 0) continue
      site.alive = true
      site.regen = 0
      refreshGatherVisual(site, params, surface)
    }

    // Farm growth / fallow
    for (const plot of farmPlots) {
      plot.timer -= dt
      if (plot.timer > 0) continue
      if (plot.stage < 0) {
        // Fallow ends — soil ready, waiting for a farmer to till (stage stays -1 until farmed)
        // Soft-regrow tilled look at stage 0 after fallow so cultivated soil remains visible.
        plot.stage = 0
        plot.timer = randRange(Math.random, FARM_GROW)
        refreshFarmVisual(plot, params, surface)
      } else if (plot.stage < 2) {
        plot.stage += 1
        plot.timer = randRange(Math.random, FARM_GROW)
        refreshFarmVisual(plot, params, surface)
      } else {
        // Stay ripe until harvested
        plot.timer = 999
      }
    }

    recomputeTotals()
  }

  const getInventory = (villagerId) => {
    const bag = inventories.get(villagerId)
    return bag ? { ...bag } : emptyInv()
  }

  const getHouseholdInventory = (houseId) => {
    const bag = householdInv.get(houseId)
    return bag ? { ...bag } : emptyInv()
  }

  const getStats = () => ({ ...stats, generation, plots: farmPlots.length, minerals: mineralSites.length })

  const dispose = () => {
    disposed = true
    clearVisuals()
    for (const kind of [soils, crops, minerals, ores, forages]) {
      kind.mesh.dispose?.()
    }
    for (const item of owned) item.dispose?.()
    owned.length = 0
    inventories.clear()
    householdInv.clear()
    root.clear()
  }

  return {
    root,
    reset,
    update,
    performAction,
    pickGoal,
    getInventory,
    getHouseholdInventory,
    getStats,
    dispose,
    get simTime() {
      return simTime
    },
  }
}
