/**
 * World Inspector tools. Labels stay short; ids match PlanetCanvas debug flags.
 */

export const INSPECTOR_VIEW = [
  { id: 'grid', label: 'Grid' },
  { id: 'axes', label: 'Coordinates' },
  { id: 'wire', label: 'Wireframe' },
]

export const INSPECTOR_VISIBILITY = [
  { id: 'hideOcean', label: 'Ocean', hide: true },
  { id: 'hideTown', label: 'Buildings', hide: true },
  { id: 'hideAgent', label: 'Robots', hide: true },
]

export const INSPECTOR_MAPS = [
  { id: 'land', label: 'Land & Water' },
  { id: 'elev', label: 'Height' },
  { id: 'graph', label: 'Roads' },
]

/** @deprecated Prefer INSPECTOR_* lists. */
export const DEBUG_WORLD_VIEW = [
  { id: 'axes', label: 'Coordinates', see: 'XYZ guides' },
  { id: 'grid', label: 'Grid', see: 'Distance rings' },
  { id: 'wire', label: 'Wireframe', see: 'Ground mesh' },
]

/** @deprecated Prefer INSPECTOR_* lists. */
export const DEBUG_VISUAL = [
  { id: 'land', label: 'Land & Water', see: 'Dry, shore, water' },
  { id: 'elev', label: 'Height', see: 'Low to high' },
  { id: 'graph', label: 'Roads', see: 'Town roads' },
]

/** @deprecated Prefer INSPECTOR_* lists. */
export const DEBUG_INSPECT = [
  { id: 'sites', label: 'Buildings', see: 'Placed sites' },
  { id: 'refuse', label: 'Skipped Spots', see: 'Failed sites' },
  { id: 'agent', label: 'Robots', see: 'Robot facing' },
]

/** @deprecated */
export const DEBUG_LESSON = [DEBUG_VISUAL[0], DEBUG_VISUAL[1], DEBUG_VISUAL[2], DEBUG_INSPECT[1]]

/** @deprecated */
export const DEBUG_MORE = [...DEBUG_WORLD_VIEW, DEBUG_INSPECT[0], DEBUG_INSPECT[2]]

const ALL_SEE = [...DEBUG_WORLD_VIEW, ...DEBUG_VISUAL, ...DEBUG_INSPECT]

export const DEBUG_GROUPS = [
  { id: 'view', title: 'View', tools: INSPECTOR_VIEW },
  { id: 'maps', title: 'Maps', tools: INSPECTOR_MAPS },
]

export function debugNow(debug = {}) {
  const on = ALL_SEE.filter((tool) => debug[tool.id] === true)
  if (!on.length) return 'Turn on a view option.'
  if (on.length === 1) return on[0].see
  return `${on.length} view options are on.`
}

export function debugChallenges(params, stats) {
  const items = []
  const meshMs = stats?.ms
  const townMs = stats?.townMs
  const planted = stats?.houses ?? 0
  const refused = stats?.refused ?? 0
  const tried = stats?.tried ?? 0
  const wanted = Math.round(params.planetTowns ?? 9)
  const towns = stats?.towns ?? 0

  if (meshMs != null) {
    items.push({
      id: 'mesh',
      kind: meshMs > 45 ? 'perf' : 'ok',
      title: meshMs > 45 ? 'Ground is rebuilding slowly' : 'Ground rebuild speed looks fine',
      detail: `Last rebuild took ${meshMs} ms.`,
    })
  }

  if (townMs != null) {
    items.push({
      id: 'town',
      kind: townMs > 80 ? 'perf' : 'ok',
      title: townMs > 80 ? 'Town layout is rebuilding slowly' : 'Town layout speed looks fine',
      detail: `${townMs} ms · tried ${tried} houses · placed ${planted} · skipped ${refused}.`,
    })
  }

  if (refused > planted) {
    items.push({
      id: 'rule',
      kind: 'logic',
      title: 'Many house spots were skipped',
      detail: `Skipped ${refused}, placed ${planted}.`,
    })
  }

  if (towns < wanted) {
    items.push({
      id: 'islands',
      kind: 'logic',
      title: 'Some towns could not connect by road',
      detail: `${towns} of ${wanted} towns made it.`,
    })
  }

  if ((stats?.agent?.stuck ?? 0) >= 2) {
    items.push({
      id: 'jam',
      kind: 'logic',
      title: 'A robot looks stuck',
      detail: 'Turn on Agent Trails to see where it walked.',
    })
  }

  return items
}
