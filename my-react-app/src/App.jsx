import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import NoiseMap2D from './NoiseMap2D.jsx'
import DensitySlice from './DensitySlice.jsx'
import AccountMenu from './AccountMenu.jsx'
import SignInScreen from './SignInScreen.jsx'
import { useAuth } from './useAuth.js'
import {
  MAX_NOISE_LAYERS,
  createNoiseLayer,
} from './noise.js'
import { getParamHelp } from './paramHelp.js'
import ParamTooltip from './ParamTooltip.jsx'
import { WEATHER_OPS } from './daylight.js'
import { EVENT_SIMS, formatEventTime } from './eventSim.js'
import { CLIMATES, COUNTRIES } from './livingSim.js'
import {
  CSG_OPS,
  DENSITY_SHAPES,
  MAX_CSG_SOLIDS,
  createDefaultSolids,
  createSolid,
  getCsgOp,
  getDensityShape,
} from './density.js'
import { MESH_MODES, getMeshMode } from './meshing.js'
import { SHADER_STRATEGIES, getShaderStrategy } from './shaders.js'
import { SCATTER_LAYERS, createScatterParams, describeScatter } from './scatter.js'
import { BREAK_BUILDINGS } from './deconstruct.js'
import {
  MAX_COLOR_STOPS,
  OCEAN_RESOLUTIONS,
  PLANET_DETAILS,
  createColorStops,
  createDebugParams,
  createOceanParams,
  normalizeStopName,
  rampCss,
  suggestStopName,
} from './planet.js'
import {
  INSPECTOR_MAPS,
  INSPECTOR_VIEW,
  INSPECTOR_VISIBILITY,
} from './debugLayers.js'
import {
  AGENT_EMOTES,
  AGENT_EXPRESSIONS,
  AGENT_MODES,
  FOLLOW_MODES,
  createAgentParams,
} from './planetAgent.js'
import { MAX_CARS, createTownParams } from './planetTown.js'
import { DEFAULT_INFRA_THRESHOLDS } from './planetInfrastructure.js'
import {
  requestInfraStatus,
  requestLocateInfra,
  subscribeInfrastructure,
} from './infrastructureBridge.js'
import AgentLook from './AgentLook.jsx'
import AgentTalk from './AgentTalk.jsx'
import UfoTalk from './UfoTalk.jsx'
import InspectPanel from './InspectPanel.jsx'
import ProcessFilm from './ProcessFilm.jsx'
import TerrainNoisePanel from './TerrainNoisePanel.jsx'
import { createProcessParams, formatProcessTime } from './worldProcess.js'
import './App.css'

const GalaxyCanvas = lazy(() => import('./GalaxyCanvas.jsx'))
const VoxelCanvas = lazy(() => import('./VoxelCanvas.jsx'))
const CsgCanvas = lazy(() => import('./CsgCanvas.jsx'))
const ShaderCanvas = lazy(() => import('./ShaderCanvas.jsx'))
const DeconstructCanvas = lazy(() => import('./DeconstructCanvas.jsx'))
const PlanetCanvas = lazy(() => import('./PlanetCanvas.jsx'))
const RobotsShowcase = lazy(() => import('./RobotsShowcase.jsx'))
const VillagersShowcase = lazy(() => import('./VillagersShowcase.jsx'))

const PLANE_RESOLUTIONS = [95, 300, 500, 1000]
const VOXEL_RESOLUTIONS = [24, 32, 48, 64]
const CSG_RESOLUTIONS = [16, 24, 32, 40]

const VIEWS = [
  { id: 'planet', label: 'Planet' },
  { id: 'field', label: 'Field' },
  { id: 'shaders', label: 'Shaders' },
  { id: 'voxel', label: 'Voxel' },
  { id: 'csg', label: 'CSG' },
  { id: 'break', label: 'Break' },
  { id: 'robots', label: 'Robots' },
  { id: 'villagers', label: 'Villagers' },
]

function viewFromHash(hash = '') {
  const id = String(hash).replace(/^#/, '').split(/[/?]/)[0]
  return VIEWS.some((item) => item.id === id) ? id : 'planet'
}

function shaderFromSearch() {
  if (typeof window === 'undefined') return 'elevation'
  const id = new URLSearchParams(window.location.search).get('shader')
  return SHADER_STRATEGIES.some((item) => item.id === id) ? id : 'elevation'
}

const initialParams = {
  resolution: 300,
  voxelCells: 48,
  csgCells: 28,
  meshMode: 'marching',
  csgSolids: createDefaultSolids(),
  showMesh: true,
  shaderStrategy: shaderFromSearch(),
  shaderBand: 0.45,
  shaderFlow: 6,
  shaderWater: 0.15,
  shaderErode: 0.42,
  treeCover: 0.64,
  scatter: createScatterParams(),
  vectorCount: 140,
  particleCount: 28,
  trailLength: 8,
  fieldResolution: 18,
  timeOfDay: 12,
  weather: 'clear',
  simEvent: 'none',
  simPlaying: false,
  simTime: 0,
  climate: 'temperate',
  country: 'japan',
  breakWind: 0.22,
  breakMasonry: 0.62,
  breakWood: 0.48,
  breakGravity: 1,
  breakBuilding: 'residential',
  breakEpoch: 0,
  breakPulse: null,
  planetMapping: 'noise3d',
  planetMesh: 'uv',
  planetDetail: 64,
  planetRelief: 0.55,
  ...createOceanParams(),
  ...createAgentParams(),
  ...createTownParams(),
  ...createProcessParams(),
  planetSpin: 0.2,
  planetStepped: true,
  planetStops: createColorStops(),
  debug: createDebugParams(),
  layers: [
    createNoiseLayer({
      name: 'Base',
      frequency: 0.06,
      amplitude: 2.2,
      octaves: 3,
      mix: 1,
      blend: 'add',
    }),
    createNoiseLayer({
      name: 'Detail',
      equation: 'value-fbm',
      frequency: 0.14,
      amplitude: 0.55,
      octaves: 3,
      persistence: 0.32,
      mix: 0.45,
      blend: 'add',
      offsetX: 8,
      offsetZ: -4,
    }),
    createNoiseLayer({
      name: 'Ridges',
      equation: 'ridged-fbm',
      frequency: 0.11,
      amplitude: 1.05,
      octaves: 2,
      mix: 0.38,
      blend: 'max',
      shape: 'ridged',
      offsetX: -12,
      offsetZ: 6,
    }),
  ],
}

function Slider({ label, min, max, step, value, onChange, format, helpKey, hint }) {
  const fill = ((value - min) / (max - min)) * 100
  const readout = format ? format(value) : value.toFixed(2)
  const help = getParamHelp(label, helpKey)

  return (
    <div className="control-block">
      <label className="slider-row">
        <span className="slider-meta">
          <ParamTooltip label={label} help={help} />
          <span className="slider-value">{readout}</span>
        </span>
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          style={{ '--fill': `${fill}%` }}
          onChange={(event) => onChange(Number(event.target.value))}
        />
      </label>
      {hint ? <p className="control-hint">{hint}</p> : null}
    </div>
  )
}

function ControlHint({ children }) {
  if (!children) return null
  return <p className="control-hint">{children}</p>
}

function Select({ label, value, onChange, options, helpKey }) {
  const help = getParamHelp(label, helpKey)

  return (
    <label className="select-row">
      <span className="slider-meta">
        <ParamTooltip label={label} help={help} />
      </span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  )
}

function InfrastructurePanel({ params, onChange }) {
  const [snap, setSnap] = useState(() => ({
    ready: false,
    live: false,
    counts: { total: 0, pending: 0, approved: 0, inProgress: 0, completed: 0, bridges: 0, roads: 0 },
    requests: [],
    thresholds: DEFAULT_INFRA_THRESHOLDS,
  }))
  const [filter, setFilter] = useState('all')

  useEffect(() => subscribeInfrastructure(setSnap), [])

  const requests = (snap.requests ?? []).filter((r) => {
    if (filter === 'all') return true
    if (filter === 'bridge' || filter === 'road') return r.type === filter
    return r.status === filter
  })

  const nextStatuses = (status) => {
    if (status === 'Pending') return ['Approved']
    if (status === 'Approved') return ['In Progress', 'Pending']
    if (status === 'In Progress') return ['Completed', 'Approved']
    return ['Pending']
  }

  return (
    <PanelSection
      title="Bridge & Road Requests"
      note="Villagers ask for bridges and roads when everyday travel is hard. Nothing is built until you approve."
      defaultOpen={false}
    >
      <p className="panel-note infra-summary">
        {snap.ready
          ? `${snap.counts.total} requests · ${snap.counts.pending} pending · ${snap.counts.bridges} bridges · ${snap.counts.roads} roads${snap.live ? '' : ' · snapshot'}`
          : 'Open Planet so villagers can travel and file requests.'}
      </p>

      <div className="btn-row infra-filters">
        {[
          ['all', 'All'],
          ['Pending', 'Pending'],
          ['bridge', 'Bridges'],
          ['road', 'Roads'],
          ['Approved', 'Approved'],
          ['In Progress', 'Active'],
          ['Completed', 'Done'],
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={filter === id ? 'is-on' : ''}
            onClick={() => setFilter(id)}
          >
            {label}
          </button>
        ))}
      </div>

      <details className="infra-thresholds">
        <summary>Request thresholds</summary>
        <Slider
          label="Bridge water (m)"
          min={2}
          max={40}
          step={1}
          value={params.infraBridgeMinWaterM ?? 10}
          onChange={onChange('infraBridgeMinWaterM')}
          format={(v) => `${Math.round(v)} m`}
        />
        <Slider
          label="Bridge detour ×"
          min={1.2}
          max={5}
          step={0.1}
          value={params.infraBridgeDetourRatio ?? 2}
          onChange={onChange('infraBridgeDetourRatio')}
          format={(v) => `${Number(v).toFixed(1)}×`}
        />
        <Slider
          label="Bridge trips / day"
          min={1}
          max={20}
          step={1}
          value={params.infraBridgeMinTrips ?? 3}
          onChange={onChange('infraBridgeMinTrips')}
          format={(v) => String(Math.round(v))}
        />
        <Slider
          label="Road detour ×"
          min={1.1}
          max={4}
          step={0.1}
          value={params.infraRoadDetourRatio ?? 1.5}
          onChange={onChange('infraRoadDetourRatio')}
          format={(v) => `${Number(v).toFixed(1)}×`}
        />
        <Slider
          label="Road trips / day"
          min={1}
          max={20}
          step={1}
          value={params.infraRoadMinTrips ?? 5}
          onChange={onChange('infraRoadMinTrips')}
          format={(v) => String(Math.round(v))}
        />
      </details>

      {requests.length === 0 ? (
        <p className="panel-note">
          No matching requests yet. Villagers file them when water blocks routes or detours stay long.
        </p>
      ) : (
        <ul className="infra-list">
          {requests.map((req) => (
            <li key={req.id} className={`infra-card status-${req.status.replace(/\s+/g, '-').toLowerCase()}`}>
              <div className="infra-card-head">
                <strong>{req.title}</strong>
                <span className="infra-status">{req.status}</span>
              </div>
              <p className="infra-meta">
                Requester {req.requester?.name ?? '—'}
                {req.requester?.houseId != null ? ` · House ${req.requester.houseId}` : ''}
                {' · '}
                {req.supportCount} supporter{req.supportCount === 1 ? '' : 's'}
                {' · '}
                {req.tripsToday ?? 0} trips today
              </p>
              <p className="infra-meta">Location {req.locationLabel}</p>
              <p className="infra-reason">{req.reason}</p>
              {req.supporters?.length > 1 ? (
                <p className="infra-meta">
                  Supported by{' '}
                  {req.supporters
                    .slice(0, 6)
                    .map((s) => s.name)
                    .join(', ')}
                  {req.supporters.length > 6 ? ` +${req.supporters.length - 6}` : ''}
                </p>
              ) : null}
              <div className="btn-row">
                {req.mid ? (
                  <button type="button" onClick={() => requestLocateInfra(req.mid)}>
                    Locate
                  </button>
                ) : null}
                {nextStatuses(req.status).map((status) => (
                  <button
                    key={status}
                    type="button"
                    className={status === 'Approved' || status === 'In Progress' ? 'is-on' : ''}
                    onClick={() => requestInfraStatus(req.id, status)}
                  >
                    {status === 'Pending' ? 'Reopen' : status}
                  </button>
                ))}
              </div>
              <p className="infra-meta infra-note">
                Approval required — no automatic construction.
              </p>
            </li>
          ))}
        </ul>
      )}
    </PanelSection>
  )
}

function PanelSection({ title, note, defaultOpen = true, children, nested = false }) {
  const [open, setOpen] = useState(defaultOpen)

  return (
    <details
      className={`panel-section${nested ? ' is-nested' : ''}`}
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>{title}</summary>
      {note ? <p className="panel-note">{note}</p> : null}
      {children}
    </details>
  )
}

function scatterCount(id, stats) {
  if (!stats) return 'Placing…'
  if (id === 'trees') {
    return `Tall ${stats.tall ?? 0} · Medium ${stats.medium ?? 0} · Short ${stats.short ?? 0}`
  }
  if (id === 'rocks') return `Boulders ${stats.boulder ?? 0} · Shards ${stats.shard ?? 0}`
  if (id === 'bushes') return `${stats.bush ?? 0} bushes`
  const mills = stats.mill ?? 0
  return `${mills} windmill${mills === 1 ? '' : 's'}`
}

function ScatterControls({ params, stats, onScatter, onWater, fieldNote }) {
  return (
    <>
      <PanelSection
        title="Scatter"
        note="Each layer places one asset. Density sets how many. Cliffs and water set where they are allowed. Size and color follow the ground."
      >
        <Slider
          label="Water line"
          min={-2}
          max={6}
          step={0.01}
          value={params.shaderWater ?? 0.15}
          onChange={onWater}
          helpKey="shaderWater"
        />
        {fieldNote ? (
          <p className="panel-note">
            Fire, flood, snow, and erosion hide the scatter while the ground is moving.
          </p>
        ) : null}
      </PanelSection>
      {SCATTER_LAYERS.map((layer) => {
        const settings = params.scatter?.[layer.id] ?? layer
        return (
          <PanelSection
            key={layer.id}
            title={layer.label}
            note={layer.note}
            defaultOpen={layer.id === 'trees'}
          >
            <Slider
              label="Density"
              min={0}
              max={1}
              step={0.01}
              value={settings.density}
              onChange={onScatter(layer.id, 'density')}
              format={(value) => `${Math.round(value * 100)}%`}
              helpKey={`${layer.id}Density`}
            />
            <Slider
              label="Cliffs"
              min={0}
              max={1}
              step={0.01}
              value={settings.cliffs}
              onChange={onScatter(layer.id, 'cliffs')}
              format={(value) => `${Math.round(value * 100)}%`}
              helpKey={layer.prefersSteep ? 'rockCliffs' : 'cliffAvoid'}
            />
            <Slider
              label="Water"
              min={0}
              max={1}
              step={0.01}
              value={settings.water}
              onChange={onScatter(layer.id, 'water')}
              format={(value) => `${Math.round(value * 100)}%`}
              helpKey="scatterWater"
            />
            <p className="panel-note">{describeScatter(layer, settings)}</p>
            <p className="panel-note">{scatterCount(layer.id, stats)}</p>
          </PanelSection>
        )
      })}
    </>
  )
}

function formatClock(value) {
  const wrapped = ((value % 24) + 24) % 24
  const hours = Math.floor(wrapped)
  const mins = Math.round((wrapped - hours) * 60) % 60
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`
}

function BreakControls({ params, stats, onChange, onPulse, onReset }) {
  const building = params.breakBuilding || 'residential'
  return (
    <PanelSection
      title="Structure"
      note="Joints carry the floor loads down the columns. A gust used to open several limbs at once while the wind was still pushing, so the crown flew apart. Now one joint hinges and that limb falls together. Click a column to drop the floors on it."
    >
      <div className="layer-actions">
        {BREAK_BUILDINGS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={building === item.id ? 'is-on' : undefined}
            onClick={() => onChange('breakBuilding')(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
      <Slider
        label="Wind"
        min={0}
        max={1}
        step={0.01}
        value={params.breakWind ?? 0.22}
        onChange={onChange('breakWind')}
        helpKey="breakWind"
      />
      <Slider
        label="Masonry"
        min={0}
        max={1}
        step={0.01}
        value={params.breakMasonry ?? 0.62}
        onChange={onChange('breakMasonry')}
        helpKey="breakMasonry"
      />
      <Slider
        label="Wood"
        min={0}
        max={1}
        step={0.01}
        value={params.breakWood ?? 0.48}
        onChange={onChange('breakWood')}
        helpKey="breakWood"
      />
      <Slider
        label="Gravity"
        min={0.2}
        max={2}
        step={0.05}
        value={params.breakGravity ?? 1}
        onChange={onChange('breakGravity')}
        helpKey="breakGravity"
      />
      <div className="layer-actions">
        <button type="button" onClick={() => onPulse('gust')}>
          Gust
        </button>
        <button type="button" onClick={() => onPulse('quake')}>
          Quake
        </button>
        <button type="button" onClick={onReset}>
          Reset
        </button>
      </div>
      {stats ? (
        <p className="panel-note">
          {stats.intact} joints holding · {stats.broken} broken
          {stats.moving ? ` · ${stats.moving} moving` : ''}
        </p>
      ) : (
        <p className="panel-note">Click a column or a limb.</p>
      )}
    </PanelSection>
  )
}

function OnOff({ value, onChange, on = 'On', off = 'Off' }) {
  return (
    <div className="btn-row">
      <button type="button" className={value ? 'is-on' : ''} onClick={() => onChange(true)}>
        {on}
      </button>
      <button type="button" className={!value ? 'is-on' : ''} onClick={() => onChange(false)}>
        {off}
      </button>
    </div>
  )
}

function ColorRow({ label, helpKey, value, onChange, hint }) {
  return (
    <div className="control-block">
      <label className="color-row">
        <ParamTooltip label={label} help={getParamHelp(label, helpKey)} />
        <input type="color" value={value} onChange={(event) => onChange(event.target.value)} />
      </label>
      {hint ? <p className="control-hint">{hint}</p> : null}
    </div>
  )
}

function PlanetControls({ params, stats, onChange, onPatch }) {
  const stops = params.planetStops ?? []
  const seaT = stats?.seaT
  const oceanOn = params.planetOcean !== false

  const setStop = (index, key) => (value) => {
    onChange('planetStops')(
      stops.map((stop, i) => (i === index ? { ...stop, [key]: value } : stop)),
    )
  }

  const addStop = () => {
    if (stops.length >= MAX_COLOR_STOPS) return
    const sorted = [...stops].sort((a, b) => a.at - b.at)
    let gapAt = 0.5
    let gapColor = sorted[0]?.color ?? '#808080'
    let widest = -1
    for (let i = 1; i < sorted.length; i++) {
      const gap = sorted[i].at - sorted[i - 1].at
      if (gap > widest) {
        widest = gap
        gapAt = (sorted[i].at + sorted[i - 1].at) / 2
        gapColor = sorted[i - 1].color
      }
    }
    const at = Number(gapAt.toFixed(2))
    onChange('planetStops')([
      ...stops,
      {
        at,
        color: gapColor,
        name: suggestStopName(at, stops),
      },
    ])
  }

  const removeStop = (index) => {
    if (stops.length <= 2) return
    onChange('planetStops')(stops.filter((_, i) => i !== index))
  }

  const stopLabel = (stop, index) =>
    normalizeStopName(stop?.name, suggestStopName(stop?.at ?? 0.5, stops.filter((_, i) => i !== index)))

  return (
    <>
      <PanelSection
        title="Landscape"
        note="Shape how tall the land is, how fast the planet turns, and how sharp the ground looks."
        defaultOpen={false}
      >
        <Slider
          label="Terrain Height"
          min={0}
          max={1.5}
          step={0.01}
          value={params.planetRelief ?? 0.55}
          onChange={onChange('planetRelief')}
          helpKey="planetRelief"
          hint="Higher makes taller mountains and deeper valleys. Zero is a smooth ball."
        />
        <Slider
          label="Rotation Speed"
          min={0}
          max={1}
          step={0.01}
          value={params.planetSpin ?? 0.2}
          onChange={onChange('planetSpin')}
          format={(value) => `${Math.round(value * 100)}%`}
          helpKey="planetSpin"
          hint="How quickly the planet turns. Zero keeps it still."
        />
        <Slider
          label="Terrain Quality"
          min={32}
          max={192}
          step={1}
          value={params.planetDetail ?? 64}
          onChange={onChange('planetDetail')}
          format={(value) => String(Math.round(value))}
          helpKey="planetDetail"
          hint="Higher looks sharper along coasts and ridges, but updates more slowly."
        />
        <div className="btn-row btn-row-4">
          {PLANET_DETAILS.map((cells) => (
            <button
              key={cells}
              type="button"
              className={Math.round(params.planetDetail ?? 64) === cells ? 'is-on' : ''}
              onClick={() => onChange('planetDetail')(cells)}
            >
              {cells}
            </button>
          ))}
        </div>
        <ControlHint>Quick quality presets — try 64 for everyday use, 128+ for finer detail.</ControlHint>
        {stats ? (
          <p className="panel-note">
            Built in {stats.ms} ms
          </p>
        ) : null}

        <PanelSection
          nested
          title="Terrain Colors"
          note="Paint the planet from low ground to high peaks. The line on the bar marks the sea."
          defaultOpen={false}
        >
          <div className="ramp-preview" style={{ background: rampCss(stops, params.planetStepped) }}>
            {oceanOn && seaT != null && seaT >= 0 && seaT <= 1 ? (
              <span className="ramp-sea" style={{ left: `${seaT * 100}%` }} />
            ) : null}
          </div>
          <p className="control-hint">Smooth blend or flat bands between colors.</p>
          <div className="btn-row">
            <button
              type="button"
              className={!params.planetStepped ? 'is-on' : ''}
              onClick={() => onChange('planetStepped')(false)}
            >
              Smooth blend
            </button>
            <button
              type="button"
              className={params.planetStepped ? 'is-on' : ''}
              onClick={() => onChange('planetStepped')(true)}
            >
              Flat bands
            </button>
          </div>
          {stops.map((stop, index) => {
            const label = stopLabel(stop, index)
            return (
              <div className="stop-row" key={index}>
                <input
                  type="color"
                  value={stop.color}
                  aria-label={`${label} color`}
                  onChange={(event) => setStop(index, 'color')(event.target.value)}
                />
                <div className="stop-fields">
                  <label className="stop-name">
                    <span className="sr-only">Terrain name</span>
                    <input
                      type="text"
                      value={stop.name ?? label}
                      maxLength={28}
                      aria-label={`${label} name`}
                      onChange={(event) => setStop(index, 'name')(event.target.value)}
                      onBlur={(event) =>
                        setStop(index, 'name')(normalizeStopName(event.target.value, label))
                      }
                    />
                  </label>
                  <Slider
                    label="Height on map"
                    min={0}
                    max={1}
                    step={0.01}
                    value={stop.at}
                    onChange={setStop(index, 'at')}
                    helpKey="planetStop"
                    hint="0 is the lowest land or seabed. 1 is the highest peak."
                  />
                </div>
                <button
                  type="button"
                  className="stop-remove"
                  aria-label={`Remove ${label}`}
                  disabled={stops.length <= 2}
                  onClick={() => removeStop(index)}
                >
                  ×
                </button>
              </div>
            )
          })}
          <div className="layer-actions">
            <button type="button" onClick={addStop} disabled={stops.length >= MAX_COLOR_STOPS}>
              Add Terrain Type
            </button>
            <button type="button" onClick={() => onChange('planetStops')(createColorStops())}>
              Reset colors
            </button>
          </div>
        </PanelSection>
      </PanelSection>

      <PanelSection
        title="Water"
        note="Turn the ocean on or off and set how high the water sits on the planet."
        defaultOpen={false}
      >
        <OnOff
          value={oceanOn}
          on="Ocean on"
          off="No ocean"
          onChange={onChange('planetOcean')}
        />
        <ControlHint>Hide the ocean to see the whole dry landscape.</ControlHint>
        <Slider
          label="Water Level"
          min={-3}
          max={3}
          step={0.01}
          value={params.planetSeaLevel ?? 0}
          onChange={onChange('planetSeaLevel')}
          helpKey="planetSeaLevel"
          hint="Raise to flood more land. Lower to reveal more coastline and islands."
        />
        <Slider
          label="Water Smoothness"
          min={8}
          max={512}
          step={1}
          value={params.planetOceanRes ?? 128}
          onChange={onChange('planetOceanRes')}
          format={(value) => String(Math.round(value))}
          helpKey="planetOceanRes"
          hint="Higher keeps the water surface smoother. Everyday use is fine around 128."
        />
        <div className="btn-row btn-row-4">
          {OCEAN_RESOLUTIONS.map((res) => (
            <button
              key={res}
              type="button"
              className={Math.round(params.planetOceanRes ?? 128) === res ? 'is-on' : ''}
              onClick={() => onChange('planetOceanRes')(res)}
            >
              {res}
            </button>
          ))}
        </div>
        <Slider
          label="See-through Water"
          min={0}
          max={1}
          step={0.01}
          value={params.planetClarity ?? 0.16}
          onChange={onChange('planetClarity')}
          format={(value) => `${Math.round(value * 100)}%`}
          helpKey="planetClarity"
          hint="Higher lets you see more of the seabed through the water."
        />
        {stats?.land != null ? (
          <p className="panel-note">
            {oceanOn
              ? `${Math.round(stats.land * 100)}% land · ${100 - Math.round(stats.land * 100)}% sea`
              : 'Ocean is off'}
          </p>
        ) : null}

        <PanelSection
          nested
          title="Water Colors"
          note="Pick colors for deep ocean, near-shore water, and the bright edge at the beach."
          defaultOpen={false}
        >
          <ColorRow
            label="Deep Ocean"
            helpKey="planetDeep"
            value={params.planetDeep}
            onChange={onChange('planetDeep')}
            hint="Color of open water far from land."
          />
          <ColorRow
            label="Shallow Water"
            helpKey="planetShallow"
            value={params.planetShallow}
            onChange={onChange('planetShallow')}
            hint="Color near the coast."
          />
          <ColorRow
            label="Shore Foam"
            helpKey="planetFoam"
            value={params.planetFoam}
            onChange={onChange('planetFoam')}
            hint="Bright rim where water meets land. Near-white usually looks best."
          />
        </PanelSection>
      </PanelSection>

      <PanelSection
        title="Robots"
        note="Show or hide the walking robots. Click a robot on the planet to talk with it."
        defaultOpen={false}
      >
        <OnOff
          value={params.planetAgent !== false}
          onChange={onChange('planetAgent')}
          on="Show robots"
          off="Hide robots"
        />
        <p className="panel-note">What the focused robot is doing</p>
        <div className="btn-row">
          {AGENT_MODES.map((item) => (
            <button
              key={item.id}
              type="button"
              className={(params.planetAgentMode ?? 'walk') === item.id ? 'is-on' : ''}
              onClick={() => onChange('planetAgentMode')(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <p className="panel-note">Quick reactions</p>
        <div className="btn-row">
          {AGENT_EMOTES.map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => onChange('planetAgentEmote')({ name, id: Date.now() })}
            >
              {name === 'ThumbsUp' ? 'Thumbs up' : name}
            </button>
          ))}
        </div>
        <p className="panel-note">Camera follows</p>
        <div className="btn-row">
          {FOLLOW_MODES.map((item) => (
            <button
              key={item.id}
              type="button"
              className={(params.planetFollow ?? 'robot') === item.id ? 'is-on' : ''}
              onClick={() => onChange('planetFollow')(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <p className="panel-note">Let robots wander on their own</p>
        <OnOff value={params.planetAgentAuto !== false} onChange={onChange('planetAgentAuto')} />
        <Slider
          label="Robot Size"
          min={0.2}
          max={2}
          step={0.05}
          value={params.planetAgentSize ?? 0.5}
          onChange={onChange('planetAgentSize')}
          helpKey="planetAgentSize"
          hint="How tall the robots are compared with houses and trees."
        />
        <Slider
          label="Walk Speed"
          min={0.2}
          max={3}
          step={0.05}
          value={params.planetAgentSpeed ?? 1}
          onChange={onChange('planetAgentSpeed')}
          helpKey="planetAgentSpeed"
          hint="How quickly robots walk around the planet."
        />
        <p className="panel-note">Face expressions</p>
        {AGENT_EXPRESSIONS.map((item) => (
          <Slider
            key={item.key}
            label={item.label}
            min={0}
            max={1}
            step={0.01}
            value={params[item.key] ?? 0}
            onChange={onChange(item.key)}
          />
        ))}
      </PanelSection>

      <PanelSection
        title="Towns & Roads"
        note="Place towns, roads, houses, and trees on dry land. Roads never cross the ocean."
        defaultOpen={false}
      >
        <OnOff
          value={params.planetRoads !== false}
          on="Show roads"
          off="Hide roads"
          onChange={onChange('planetRoads')}
        />
        <Slider
          label="Number of Towns"
          min={2}
          max={16}
          step={1}
          value={params.planetTowns ?? 9}
          onChange={onChange('planetTowns')}
          format={(value) => String(Math.round(value))}
          helpKey="planetTowns"
          hint="How many towns appear on land."
        />
        <Slider
          label="Road Width"
          min={0.2}
          max={1}
          step={0.05}
          value={params.planetRoadWidth ?? 0.4}
          onChange={onChange('planetRoadWidth')}
          helpKey="planetRoadWidth"
          hint="How wide the roads look."
        />
        <Slider
          label="Houses"
          min={0}
          max={1}
          step={0.05}
          value={params.planetHouses ?? 0.6}
          onChange={onChange('planetHouses')}
          helpKey="planetHouses"
          hint="How many houses fill each town. Zero removes them."
        />
        <Slider
          label="Street Lamps"
          min={0}
          max={1}
          step={0.05}
          value={params.planetLamps ?? 0.6}
          onChange={onChange('planetLamps')}
          helpKey="planetLamps"
          hint="How many lamps line the roads."
        />
        <Slider
          label="Trees"
          min={0}
          max={1}
          step={0.05}
          value={params.planetTrees ?? 0.5}
          onChange={onChange('planetTrees')}
          helpKey="planetTrees"
          hint="How many trees grow away from roads and houses."
        />
        <Slider
          label="Cars"
          min={0}
          max={MAX_CARS}
          step={1}
          value={params.planetCars ?? 5}
          onChange={onChange('planetCars')}
          format={(value) => String(Math.round(value))}
          helpKey="planetCars"
          hint="How many cars drive along the roads."
        />
        <p className="debug-line">
          Layout {params.planetTownSeed ?? 1}
          {params.seedLock !== false ? ' · locked' : ' · unlocked'}
        </p>
        <ControlHint>
          Lock keeps the same town layout. Unlock and press New town layout for a fresh arrangement.
        </ControlHint>
        <div className="btn-row">
          <button
            type="button"
            className={params.seedLock !== false ? 'is-on' : ''}
            onClick={() => onChange('seedLock')(params.seedLock === false)}
          >
            Lock layout
          </button>
          <button
            type="button"
            disabled={params.seedLock !== false}
            onClick={() => onChange('planetTownSeed')(((params.planetTownSeed ?? 1) % 9999) + 1)}
          >
            New town layout
          </button>
        </div>
      </PanelSection>

      <InfrastructurePanel params={params} onChange={onChange} />

      <PanelSection
        title="Daylight"
        note="The sun stays still while the planet turns. Time of day swings it around, so one side is always night."
        defaultOpen={false}
      >
        <Slider
          label="Time of Day"
          min={0}
          max={24}
          step={0.05}
          value={params.timeOfDay}
          onChange={onChange('timeOfDay')}
          format={formatClock}
          hint="Move from midnight to noon and back around the clock."
        />
        <Select
          label="Weather"
          value={params.weather}
          onChange={onChange('weather')}
          options={WEATHER_OPS}
        />
        <ControlHint>Pick clear skies, rain, fog, and more for the planet mood.</ControlHint>
      </PanelSection>

      <WorldInspectorPanel params={params} onChange={onChange} />
    </>
  )
}

function InspectorButton({ label, active, onClick, tone }) {
  return (
    <button
      type="button"
      className={`inspector-btn${active ? ' is-on' : ''}${tone ? ` is-${tone}` : ''}`}
      onClick={onClick}
    >
      {label}
    </button>
  )
}

function WorldInspectorPanel({ params, onChange }) {
  const debug = params.debug ?? createDebugParams()
  const setFlag = (key) => () => onChange('debug')({ ...debug, [key]: !debug[key] })
  const clearTrails = () =>
    onChange('debug')({
      ...debug,
      clearTrailsAt: Date.now(),
    })

  return (
    <PanelSection title="World Inspector" note="Look closer at the planet." defaultOpen={false}>
      <p className="panel-note">View</p>
      <div className="inspector-grid">
        {INSPECTOR_VIEW.map((tool) => (
          <InspectorButton
            key={tool.id}
            label={tool.label}
            active={debug[tool.id] === true}
            onClick={setFlag(tool.id)}
          />
        ))}
      </div>

      <p className="panel-note">Visibility</p>
      <div className="inspector-grid">
        {INSPECTOR_VISIBILITY.map((tool) => (
          <InspectorButton
            key={tool.id}
            label={tool.label}
            active={debug[tool.id] === true}
            onClick={setFlag(tool.id)}
          />
        ))}
      </div>

      <p className="panel-note">Movement Trails</p>
      <div className="inspector-grid">
        <InspectorButton
          label="Agent Trails"
          active={debug.agentTrails === true}
          tone="agent-trail"
          onClick={setFlag('agentTrails')}
        />
        <InspectorButton
          label="Villager Trails"
          active={debug.villagerTrails === true}
          tone="villager-trail"
          onClick={setFlag('villagerTrails')}
        />
      </div>
      <div className="inspector-grid is-single">
        <InspectorButton label="Clear Trails" active={false} onClick={clearTrails} />
      </div>

      <p className="panel-note">Maps</p>
      <div className="inspector-grid">
        {INSPECTOR_MAPS.map((tool) => (
          <InspectorButton
            key={tool.id}
            label={tool.label}
            active={debug[tool.id] === true}
            onClick={setFlag(tool.id)}
          />
        ))}
      </div>
    </PanelSection>
  )
}

function World({ user, onLeaveGuest }) {
  const paramsRef = useRef({
    ...initialParams,
    layers: initialParams.layers.map((layer) => ({ ...layer })),
    csgSolids: initialParams.csgSolids.map((solid) => ({ ...solid })),
    scatter: Object.fromEntries(
      Object.entries(initialParams.scatter).map(([id, value]) => [id, { ...value }]),
    ),
    debug: { ...initialParams.debug },
  })
  const [params, setParams] = useState(initialParams)
  const [selected, setSelected] = useState(0)
  const [volumeStats, setVolumeStats] = useState(null)
  const [scatterStats, setScatterStats] = useState(null)
  const [breakStats, setBreakStats] = useState(null)
  const [planetStats, setPlanetStats] = useState(null)
  const [view, setView] = useState(() =>
    typeof window !== 'undefined' ? viewFromHash(window.location.hash) : 'planet',
  )
  const [panels, setPanels] = useState({ controls: false, noise: false, debug: false, process: false })
  const [controlsWidth, setControlsWidth] = useState(() => {
    if (typeof window === 'undefined') return 320
    return Math.round(Math.min(420, Math.max(260, window.innerWidth * 0.25)))
  })
  const [controlsResizing, setControlsResizing] = useState(false)
  const controlsResizeRef = useRef({ active: false, pointerId: null, startX: 0, startW: 220 })
  const [talkOpen, setTalkOpen] = useState(false)
  const [lookOpen, setLookOpen] = useState(false)
  const [ufoOpen, setUfoOpen] = useState(false)
  const [inspectOn, setInspectOn] = useState(false)
  const debugOpenRef = useRef(false)
  const talkOpenRef = useRef(false)
  const ufoOpenRef = useRef(false)
  const inspectOnRef = useRef(false)
  debugOpenRef.current = view === 'planet' && panels.controls
  talkOpenRef.current = view === 'planet' && (talkOpen || lookOpen)
  ufoOpenRef.current = view === 'planet' && ufoOpen
  inspectOnRef.current = view === 'planet' && inspectOn
  const togglePanel = (key) => setPanels((current) => ({ ...current, [key]: !current[key] }))

  const clampControlsWidth = (width) => {
    const inset = 16
    const max = Math.min(420, Math.max(280, window.innerWidth - inset * 2 - 48))
    return Math.round(Math.min(max, Math.max(260, width)))
  }

  const onControlsResizePointerDown = (event) => {
    if (event.button != null && event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    const handle = event.currentTarget
    handle.setPointerCapture(event.pointerId)
    controlsResizeRef.current = {
      active: true,
      pointerId: event.pointerId,
      startX: event.clientX,
      startW: controlsWidth,
    }
    setControlsResizing(true)
  }

  const onControlsResizePointerMove = (event) => {
    const drag = controlsResizeRef.current
    if (!drag.active || drag.pointerId !== event.pointerId) return
    // Dragging the left edge leftward expands the right-anchored panel.
    const next = drag.startW + (drag.startX - event.clientX)
    setControlsWidth(clampControlsWidth(next))
  }

  const onControlsResizePointerUp = (event) => {
    const drag = controlsResizeRef.current
    if (!drag.active || drag.pointerId !== event.pointerId) return
    drag.active = false
    drag.pointerId = null
    try {
      event.currentTarget.releasePointerCapture(event.pointerId)
    } catch {
      /* already released */
    }
    setControlsResizing(false)
  }

  useEffect(() => {
    if (!controlsResizing) return undefined
    const previous = document.body.style.userSelect
    document.body.style.userSelect = 'none'
    return () => {
      document.body.style.userSelect = previous
    }
  }, [controlsResizing])

  const goView = (id) => {
    if (typeof window === 'undefined') return
    if (window.location.hash.replace(/^#/, '') === id) {
      setView(id)
      return
    }
    window.location.hash = id
  }

  useEffect(() => {
    const onHash = () => setView(viewFromHash(window.location.hash))
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    if (view === 'break') setPanels((current) => ({ ...current, controls: true }))
    if (view !== 'planet') {
      setTalkOpen(false)
      setLookOpen(false)
      setUfoOpen(false)
      setInspectOn(false)
      setPlanetStats(null)
      if (paramsRef.current.processOn || paramsRef.current.processRecord) {
        const next = {
          ...paramsRef.current,
          processOn: false,
          processPaused: false,
          processRecord: false,
        }
        paramsRef.current = next
        setParams(next)
      }
    }
  }, [view])

  useEffect(() => {
    if (!params.simPlaying || params.simEvent === 'none') return undefined
    let frame = 0
    let last = performance.now()
    const tick = (now) => {
      if (!paramsRef.current.simPlaying) return
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      let next = paramsRef.current.simTime + dt * 0.045
      let playing = true
      if (next >= 1) {
        next = 1
        playing = false
      }
      paramsRef.current.simTime = next
      paramsRef.current.simPlaying = playing
      setParams((prev) => ({ ...prev, simTime: next, simPlaying: playing }))
      if (playing) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [params.simPlaying, params.simEvent])

  const commit = (next) => {
    paramsRef.current = next
    setParams(next)
  }

  const bind = (key) => (next) => {
    commit({ ...params, [key]: next })
  }

  const setScatter = (id, key) => (value) => {
    const current = params.scatter?.[id] ?? {}
    commit({
      ...params,
      scatter: {
        ...params.scatter,
        [id]: { ...current, [key]: value },
      },
    })
  }

  const resetBreak = () => {
    commit({ ...params, breakEpoch: (params.breakEpoch ?? 0) + 1 })
  }

  const pulseBreakAction = (action) => {
    commit({
      ...params,
      breakPulse: { action, id: (params.breakPulse?.id ?? 0) + 1 },
    })
  }

  const updateLayer = (key) => (next) => {
    const layers = params.layers.map((layer, index) =>
      index === selected ? { ...layer, [key]: next } : layer,
    )
    commit({ ...params, layers })
  }

  const addLayer = () => {
    if (params.layers.length >= MAX_NOISE_LAYERS) return
    const index = params.layers.length
    const layers = [
      ...params.layers,
      createNoiseLayer({
        name: `Layer ${index + 1}`,
        frequency: 0.1 + index * 0.06,
        amplitude: 1.2,
        mix: 0.5,
        blend: 'add',
        offsetX: index * 5,
        offsetZ: -index * 3,
      }),
    ]
    commit({ ...params, layers })
    setSelected(index)
  }

  const removeLayer = () => {
    if (params.layers.length <= 1) return
    const layers = params.layers.filter((_, index) => index !== selected)
    const nextIndex = Math.min(selected, layers.length - 1)
    commit({ ...params, layers })
    setSelected(nextIndex)
  }

  const moveLayer = (index, dir) => {
    const next = index + dir
    if (next < 0 || next >= params.layers.length) return
    const layers = params.layers.slice()
    const swap = layers[index]
    layers[index] = layers[next]
    layers[next] = swap
    commit({ ...params, layers })
    if (selected === index) setSelected(next)
    else if (selected === next) setSelected(index)
  }

  const toggleLayer = (index) => {
    const layers = params.layers.map((layer, i) =>
      i === index ? { ...layer, enabled: layer.enabled === false } : layer,
    )
    commit({ ...params, layers })
  }

  const updateSolid = (key) => (next) => {
    const csgSolids = params.csgSolids.map((solid, index) =>
      index === selected ? { ...solid, [key]: next } : solid,
    )
    commit({ ...params, csgSolids })
  }

  const addSolid = () => {
    if (params.csgSolids.length >= MAX_CSG_SOLIDS) return
    const index = params.csgSolids.length
    const csgSolids = [
      ...params.csgSolids,
      createSolid({
        name: `Solid ${index + 1}`,
        shape: 'sphere',
        op: 'subtract',
        x: (index - 2) * 3,
        y: 2,
        radius: 3.2,
      }),
    ]
    commit({ ...params, csgSolids })
    setSelected(index)
  }

  const removeSolid = () => {
    if (params.csgSolids.length <= 1) return
    const csgSolids = params.csgSolids.filter((_, index) => index !== selected)
    const nextIndex = Math.min(selected, csgSolids.length - 1)
    commit({ ...params, csgSolids })
    setSelected(nextIndex)
  }

  const solids = params.csgSolids ?? []
  const solid = solids[selected] ?? solids[0]
  const densityShape = getDensityShape(solid?.shape)
  const csgOp = getCsgOp(solid?.op)
  const weatherLabel =
    WEATHER_OPS.find((item) => item.id === params.weather)?.label ?? params.weather
  const solidOptions = solids.map((item, index) => ({
    id: String(index),
    label: `${index + 1} · ${item.name}`,
  }))
  const shader = getShaderStrategy(params.shaderStrategy)
  const title =
    view === 'planet'
      ? 'Planet'
      : view === 'break'
      ? 'Deconstruction'
      : view === 'robots'
      ? 'Agent Series'
      : view === 'villagers'
      ? 'Villager Series'
      : view === 'voxel'
      ? 'Voxel terrain'
      : view === 'csg'
        ? 'Density CSG'
        : view === 'shaders'
          ? 'Shader studies'
          : 'Noise field'
  const hint =
    view === 'planet'
      ? params.processOn
        ? 'Process film · Pause, scrub, or Record a 3:30 WebM of this world’s pipeline.'
        : inspectOn
        ? 'Inspect on · Click an entity for transform, state, and components. Space leaves inspect.'
        : 'Drag to turn · Click the robot to talk. Click the UFO over the ocean. Space inspects. Process plays the build film.'
      : view === 'break'
      ? 'Click a column or a limb · Gust and quake load the joints until they snap'
      : view === 'robots'
      ? 'Drag to orbit · Pick a robot, play moves and gestures, sync the crew.'
      : view === 'villagers'
      ? 'Pick a resident · Inspect house, family, and activity · Locate them on the planet.'
      : view === 'voxel'
      ? 'Drag to orbit · Cubes stack to the noise height'
      : view === 'csg'
        ? 'Drag to orbit · Each solid combines with the shape so far'
        : view === 'shaders'
          ? 'Drag to orbit · Hover the ground to stir the flow'
          : 'Drag to orbit · Plants and mills follow the slope and the shore'

  return (
    <div
      className={`app${controlsResizing ? ' is-panel-resizing' : ''}`}
      style={{ '--panel-width': `${controlsWidth}px` }}
    >
      <Suspense fallback={<p className="scene-loading">Loading the terrain…</p>}>
        {view === 'planet' ? (
          <PlanetCanvas
            paramsRef={paramsRef}
            debugOpenRef={debugOpenRef}
            talkOpenRef={talkOpenRef}
            ufoOpenRef={ufoOpenRef}
            inspectOnRef={inspectOnRef}
            onTalk={(open) => {
              if (open) {
                setUfoOpen(false)
                setLookOpen(false)
                setTalkOpen(true)
              } else {
                setTalkOpen(false)
                setLookOpen(false)
              }
            }}
            onUfo={(open) => {
              if (open) {
                setTalkOpen(false)
                setLookOpen(false)
                setUfoOpen(true)
              } else {
                setUfoOpen(false)
              }
            }}
            onInspectMode={(on) => {
              setInspectOn(on)
              if (on) {
                setTalkOpen(false)
                setLookOpen(false)
                setUfoOpen(false)
              }
            }}
            onStats={setPlanetStats}
            onProcess={(partial) => commit({ ...paramsRef.current, ...partial })}
          />
        ) : view === 'break' ? (
          <DeconstructCanvas paramsRef={paramsRef} onStats={setBreakStats} />
        ) : view === 'robots' ? (
          <RobotsShowcase />
        ) : view === 'villagers' ? (
          <VillagersShowcase />
        ) : view === 'csg' ? (
          <CsgCanvas paramsRef={paramsRef} onStats={setVolumeStats} />
        ) : view === 'voxel' ? (
          <VoxelCanvas paramsRef={paramsRef} />
        ) : view === 'shaders' ? (
          <ShaderCanvas paramsRef={paramsRef} onScatterStats={setScatterStats} />
        ) : (
          <GalaxyCanvas paramsRef={paramsRef} onScatterStats={setScatterStats} />
        )}
      </Suspense>

      <div className="hud">
        <div className="topbar">
        <header className="title-block">
          <div className="title-row">
            <p className="kicker">
              <span className="tick is-live" aria-hidden="true" />
              PWB Class
            </p>
            <nav className="view-tabs" aria-label="Studies">
              {VIEWS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={view === item.id ? 'is-on' : undefined}
                  onClick={() => goView(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </nav>
          </div>
          <h1>{title}</h1>
          <p className="hint">{hint}</p>
          <p className="telemetry" hidden={view === 'robots' || view === 'villagers'}>
            <span>
              T <b>{formatClock(params.timeOfDay)}</b>
            </span>
            <span>
              WX <b>{weatherLabel}</b>
            </span>
            <span>
              {view === 'break'
                ? 'JNT'
                : view === 'csg'
                  ? 'SOL'
                  : view === 'shaders'
                    ? 'SHD'
                    : 'LYR'}{' '}
              <b>
                {view === 'break'
                  ? breakStats
                    ? `${breakStats.intact}/${breakStats.broken}`
                    : '…'
                  : view === 'csg'
                  ? solids.length
                  : view === 'shaders'
                    ? shader.label
                    : params.layers.length}
              </b>
            </span>
            <span>
              {view === 'planet' && params.processOn ? 'FILM' : 'RES'}{' '}
              <b>
                {view === 'csg'
                  ? Math.round(params.csgCells)
                  : view === 'voxel'
                    ? Math.round(params.voxelCells)
                    : view === 'planet' && params.processOn
                      ? `${formatProcessTime(planetStats?.process?.time ?? 0)}/${formatProcessTime(planetStats?.process?.total ?? 210)}`
                      : view === 'planet'
                      ? Math.round(params.planetDetail ?? 64)
                      : Math.round(params.resolution)}
              </b>
            </span>
          </p>
        </header>
        <AccountMenu
          user={user}
          onSignIn={onLeaveGuest}
          params={params}
          baseParams={initialParams}
          onRestore={(next) => {
            commit({ ...next, debug: params.debug ?? createDebugParams() })
            setSelected(0)
          }}
        />
        </div>

        {view !== 'robots' && view !== 'villagers' ? (
        <>
        {view !== 'break' && panels.noise ? (
          view === 'csg' ? (
            <DensitySlice
              params={params}
              selected={Math.min(selected, Math.max(0, solids.length - 1))}
              onHide={() => togglePanel('noise')}
            />
          ) : (
            <NoiseMap2D
              params={params}
              selected={selected}
              planet={view === 'planet'}
              onHide={() => togglePanel('noise')}
            />
          )
        ) : view !== 'break' ? (
          <button type="button" className="dock-tab is-noise" onClick={() => togglePanel('noise')}>
            {view === 'csg' ? 'Density' : view === 'planet' ? '2D Map' : '2D Noise'}
          </button>
        ) : null}

        {view === 'planet' && panels.process ? (
          <ProcessFilm
            params={params}
            stats={planetStats}
            onPatch={(partial) => {
              if (partial.processOn) {
                setTalkOpen(false)
                setLookOpen(false)
                setUfoOpen(false)
                setInspectOn(false)
              }
              commit({ ...params, ...partial })
            }}
            onHide={() => togglePanel('process')}
          />
        ) : view === 'planet' ? (
          <button type="button" className="dock-tab is-process" onClick={() => togglePanel('process')}>
            Process
          </button>
        ) : null}

        {view === 'planet' && lookOpen ? (
          <AgentLook
            look={params.planetAgentLook}
            anchors={planetStats?.agent?.lookAnchors}
            onChange={bind('planetAgentLook')}
            onHide={() => {
              setLookOpen(false)
              setTalkOpen(true)
            }}
          />
        ) : view === 'planet' && talkOpen ? (
          <AgentTalk
            ctx={{
              weather: params.weather,
              timeOfDay: params.timeOfDay,
              zone: planetStats?.agent?.zone,
              stuck: planetStats?.agent?.stuck,
              place: planetStats?.agent?.place,
              delta: planetStats?.agent?.delta,
            }}
            onEmote={(name) => bind('planetAgentEmote')({ name, id: Date.now() })}
            onLook={() => {
              setTalkOpen(false)
              setLookOpen(true)
            }}
            onHide={() => setTalkOpen(false)}
          />
        ) : view === 'planet' && ufoOpen ? (
          <UfoTalk onHide={() => setUfoOpen(false)} />
        ) : view === 'planet' && inspectOn ? (
          <InspectPanel pick={planetStats?.inspect} onHide={() => setInspectOn(false)} />
        ) : null}

        {panels.controls ? (
        <aside
          className={`side-panel panel-frame${controlsResizing ? ' is-resizing' : ''}${view === 'planet' ? ' is-compact-accordion' : ''}`}
          aria-label="Scene controls"
        >
          <div
            className="side-panel-resize"
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize controls panel"
            aria-valuemin={180}
            aria-valuemax={480}
            aria-valuenow={controlsWidth}
            onPointerDown={onControlsResizePointerDown}
            onPointerMove={onControlsResizePointerMove}
            onPointerUp={onControlsResizePointerUp}
            onPointerCancel={onControlsResizePointerUp}
          />
          <div className="panel-head">
            <h2>Controls</h2>
            <button type="button" className="panel-hide" onClick={() => togglePanel('controls')}>
              Hide
            </button>
          </div>
          <div className="panel-body">
          {view === 'break' ? (
            <BreakControls
              params={params}
              stats={breakStats}
              onChange={bind}
              onPulse={pulseBreakAction}
              onReset={resetBreak}
            />
          ) : (
          <>

          {view === 'field' ? (
            <ScatterControls
              params={params}
              stats={scatterStats}
              onScatter={setScatter}
              onWater={bind('shaderWater')}
              fieldNote
            />
          ) : null}

          {view === 'planet' ? (
            <PlanetControls
              params={params}
              stats={planetStats}
              onChange={bind}
              onPatch={(partial) => {
                if (partial.processOn) {
                  setTalkOpen(false)
                  setLookOpen(false)
                  setUfoOpen(false)
                  setInspectOn(false)
                  setPanels((current) => ({ ...current, process: true }))
                }
                commit({ ...params, ...partial })
              }}
            />
          ) : null}

          {view === 'shaders' ? (
          <>
          <PanelSection title="Shaders" note="One mesh. The strategy only changes the draw.">
          <div className="btn-row">
            {SHADER_STRATEGIES.map((item) => (
              <button
                key={item.id}
                type="button"
                className={params.shaderStrategy === item.id ? 'is-on' : ''}
                onClick={() => bind('shaderStrategy')(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <p className="panel-note">{shader.why}</p>
          {params.shaderStrategy === 'contours' ? (
            <Slider
              label="Band"
              min={0.15}
              max={1.4}
              step={0.01}
              value={params.shaderBand}
              onChange={bind('shaderBand')}
              helpKey="shaderBand"
            />
          ) : null}
          {params.shaderStrategy === 'drainage' ? (
            <Slider
              label="Streaks"
              min={2}
              max={14}
              step={0.1}
              value={params.shaderFlow}
              onChange={bind('shaderFlow')}
              helpKey="shaderFlow"
            />
          ) : null}
          {params.shaderStrategy === 'unknown' ? (
            <Slider
              label="Reach"
              min={0}
              max={1}
              step={0.01}
              value={params.shaderErode ?? 0.42}
              onChange={bind('shaderErode')}
              helpKey="shaderErode"
            />
          ) : null}
          {params.shaderStrategy === 'waterline' ? (
            <Slider
              label="Water y"
              min={-2}
              max={6}
              step={0.01}
              value={params.shaderWater}
              onChange={bind('shaderWater')}
              helpKey="shaderWater"
            />
          ) : null}
          </PanelSection>
          <ScatterControls
            params={params}
            stats={scatterStats}
            onScatter={setScatter}
            onWater={bind('shaderWater')}
          />
          <PanelSection
            title="Flow"
            note="Water is a field of streaks. They run downhill into the lakes and curl into vortices. Brighter streaks are faster. Drag pushes the water. Wind arrows stay on the high ground."
          >
            <Slider
              label="Vectors"
              min={40}
              max={400}
              step={10}
              value={params.vectorCount ?? 140}
              onChange={bind('vectorCount')}
              format={(value) => String(Math.round(value))}
              helpKey="vectorCount"
            />
            <Slider
              label="Particles"
              min={8}
              max={80}
              step={1}
              value={params.particleCount ?? 28}
              onChange={bind('particleCount')}
              format={(value) => String(Math.round(value))}
              helpKey="particleCount"
            />
            <Slider
              label="Trail"
              min={2}
              max={24}
              step={1}
              value={params.trailLength ?? 8}
              onChange={bind('trailLength')}
              format={(value) => String(Math.round(value))}
              helpKey="trailLength"
            />
            <Slider
              label="Field grid"
              min={8}
              max={36}
              step={1}
              value={params.fieldResolution ?? 18}
              onChange={bind('fieldResolution')}
              format={(value) => String(Math.round(value))}
              helpKey="fieldResolution"
            />
          </PanelSection>
          </>
          ) : null}

          {view !== 'planet' ? (
          <PanelSection
            title="Daylight"
            note="Time and weather on the terrace"
            defaultOpen={false}
          >
          <Slider
            label="Time of Day"
            min={0}
            max={24}
            step={0.05}
            value={params.timeOfDay}
            onChange={bind('timeOfDay')}
            format={formatClock}
          />
          <Select
            label="Weather"
            value={params.weather}
            onChange={bind('weather')}
            options={WEATHER_OPS}
          />
          </PanelSection>
          ) : null}

          {view === 'field' ? (
          <PanelSection
            title="Simulation"
            note="Seasonal event, erosion, or living settlement"
            defaultOpen={params.simEvent !== 'none'}
          >
          <div className="layer-actions">
            <button
              type="button"
              className={params.simEvent === 'living' ? 'is-on' : ''}
              onClick={() => {
                const on = params.simEvent !== 'living'
                commit({
                  ...params,
                  simEvent: on ? 'living' : 'none',
                  simPlaying: false,
                  simTime: 0,
                })
              }}
            >
              Living
            </button>
          </div>
          <Select
            label="Scenario"
            value={params.simEvent}
            onChange={(value) => {
              commit({
                ...params,
                simEvent: value,
                simPlaying: false,
                simTime: value === 'none' ? 0 : params.simTime,
              })
            }}
            options={EVENT_SIMS}
          />
          {params.simEvent === 'living' ? (
            <>
              <Select
                label="Climate"
                value={params.climate}
                onChange={bind('climate')}
                options={CLIMATES}
              />
              <Select
                label="Country"
                value={params.country}
                onChange={(value) => {
                  const match = COUNTRIES.find((item) => item.id === value)
                  commit({
                    ...params,
                    country: value,
                    climate: match?.climate ?? params.climate,
                  })
                }}
                options={COUNTRIES}
              />
            </>
          ) : null}
          {params.simEvent !== 'none' ? (
            <>
              <div className="layer-actions">
                <button
                  type="button"
                  className={params.simPlaying ? 'is-on' : ''}
                  onClick={() => {
                    const playing = !params.simPlaying
                    commit({
                      ...params,
                      simPlaying: playing,
                      simTime: params.simTime >= 1 && playing ? 0 : params.simTime,
                    })
                  }}
                >
                  {params.simPlaying ? 'Stop' : 'Start'}
                </button>
                <button
                  type="button"
                  onClick={() => commit({ ...params, simPlaying: false, simTime: 0 })}
                >
                  Reset
                </button>
              </div>
              <Slider
                label="Timeline"
                min={0}
                max={1}
                step={0.01}
                value={params.simTime}
                onChange={(value) => commit({ ...params, simTime: value, simPlaying: false })}
                format={() => formatEventTime(params.simEvent, params.simTime)}
              />
            </>
          ) : null}
          </PanelSection>
          ) : null}

          {view === 'csg' && solid ? (
          <>
          <PanelSection title="Solids" note="Each op combines that solid with the shape so far">
          <div className="btn-row layer-index">
            {solidOptions.map((option) => (
              <button
                key={option.id}
                type="button"
                className={String(selected) === option.id ? 'is-on' : ''}
                onClick={() => setSelected(Number(option.id))}
              >
                {Number(option.id) + 1}
              </button>
            ))}
          </div>
          <p className="panel-note">{solid.name}</p>
          <div className="layer-actions">
            <button
              type="button"
              onClick={addSolid}
              disabled={solids.length >= MAX_CSG_SOLIDS}
            >
              Add
            </button>
            <button
              type="button"
              onClick={removeSolid}
              disabled={solids.length <= 1}
            >
              Remove
            </button>
          </div>
          <Select
            label="CSG op"
            value={solid.op}
            onChange={updateSolid('op')}
            options={CSG_OPS}
            helpKey="csg-op"
          />
          <p className="panel-note equation">
            {selected === 0 ? 'First solid is the base. Later ops use this shape.' : csgOp.note}
          </p>
          <Select
            label="Shape"
            value={solid.shape}
            onChange={updateSolid('shape')}
            options={DENSITY_SHAPES}
          />
          <p className="panel-note equation">{densityShape.note}</p>
          {(densityShape.sliders ?? []).map((slider) => (
            <Slider
              key={slider.key}
              label={slider.label}
              min={slider.min}
              max={slider.max}
              step={slider.step}
              value={solid[slider.key]}
              onChange={updateSolid(slider.key)}
              format={slider.format}
              helpKey={slider.key}
            />
          ))}
          {String(solid.op).startsWith('smooth') && selected > 0 ? (
            <Slider
              label="Smooth k"
              min={0}
              max={4}
              step={0.05}
              value={solid.smooth ?? 1.2}
              onChange={updateSolid('smooth')}
            />
          ) : null}
          </PanelSection>

          <PanelSection title="Transform" note="Move and aim the selected solid" defaultOpen={false}>
          <Slider
            label="Position x"
            min={-20}
            max={20}
            step={0.1}
            value={solid.x}
            onChange={updateSolid('x')}
            format={(value) => value.toFixed(1)}
          />
          <Slider
            label="Position y"
            min={-16}
            max={16}
            step={0.1}
            value={solid.y}
            onChange={updateSolid('y')}
            format={(value) => value.toFixed(1)}
          />
          <Slider
            label="Position z"
            min={-20}
            max={20}
            step={0.1}
            value={solid.z}
            onChange={updateSolid('z')}
            format={(value) => value.toFixed(1)}
          />
          <Slider
            label="Rotate rx"
            min={-180}
            max={180}
            step={1}
            value={solid.rx}
            onChange={updateSolid('rx')}
            format={(value) => String(Math.round(value))}
          />
          <Slider
            label="Rotate ry"
            min={-180}
            max={180}
            step={1}
            value={solid.ry}
            onChange={updateSolid('ry')}
            format={(value) => String(Math.round(value))}
          />
          <Slider
            label="Rotate rz"
            min={-180}
            max={180}
            step={1}
            value={solid.rz}
            onChange={updateSolid('rz')}
            format={(value) => String(Math.round(value))}
          />
          </PanelSection>
          </>
          ) : view !== 'planet' ? (
          <TerrainNoisePanel
            layers={params.layers}
            selected={selected}
            onSelect={setSelected}
            onUpdateLayer={updateLayer}
            onAddLayer={addLayer}
            onRemoveLayer={removeLayer}
            onMoveLayer={moveLayer}
            onToggleLayer={toggleLayer}
          />
          ) : null}

          {view === 'csg' ? (
          <PanelSection title="Volume" note="Chunks of 8. Empty chunks are not sampled.">
          <Select
            label="Mesh"
            value={params.meshMode ?? 'marching'}
            onChange={bind('meshMode')}
            options={MESH_MODES}
          />
          <p className="panel-note equation">{getMeshMode(params.meshMode).note}</p>
          {volumeStats ? (
            <p className="panel-note">
              {volumeStats.chunksLive}/{volumeStats.chunksTotal} chunks · {volumeStats.samples} samples
              / {volumeStats.fullSamples} · {volumeStats.triangles} tris · {volumeStats.ms} ms
            </p>
          ) : null}
          <Slider
            label="CSG cells"
            min={12}
            max={40}
            step={1}
            value={params.csgCells}
            onChange={bind('csgCells')}
            format={(value) => String(Math.round(value))}
          />
          <div className="btn-row btn-row-4">
            {CSG_RESOLUTIONS.map((cells) => (
              <button
                key={cells}
                type="button"
                className={Math.round(params.csgCells) === cells ? 'is-on' : ''}
                onClick={() => bind('csgCells')(cells)}
              >
                {cells}
              </button>
            ))}
          </div>
          <p className="panel-note">Surface display</p>
          <div className="layer-actions">
            <button
              type="button"
              className={!params.showMesh ? 'is-on' : ''}
              onClick={() => bind('showMesh')(false)}
            >
              Lines
            </button>
            <button
              type="button"
              className={params.showMesh ? 'is-on' : ''}
              onClick={() => bind('showMesh')(true)}
            >
              Solid
            </button>
          </div>
          </PanelSection>
          ) : view === 'voxel' ? (
          <PanelSection title="Voxels" note="Cube grid from the same noise height">
          <Slider
            label="Voxel cells"
            min={16}
            max={64}
            step={1}
            value={params.voxelCells}
            onChange={bind('voxelCells')}
            format={(value) => String(Math.round(value))}
          />
          <div className="btn-row btn-row-4">
            {VOXEL_RESOLUTIONS.map((cells) => (
              <button
                key={cells}
                type="button"
                className={Math.round(params.voxelCells) === cells ? 'is-on' : ''}
                onClick={() => bind('voxelCells')(cells)}
              >
                {cells}
              </button>
            ))}
          </div>
          <p className="panel-note">Surface display</p>
          <div className="layer-actions">
            <button
              type="button"
              className={!params.showMesh ? 'is-on' : ''}
              onClick={() => bind('showMesh')(false)}
            >
              Lines
            </button>
            <button
              type="button"
              className={params.showMesh ? 'is-on' : ''}
              onClick={() => bind('showMesh')(true)}
            >
              Solid
            </button>
          </div>
          </PanelSection>
          ) : view === 'planet' ? null : (
          <PanelSection title="Grid" note="Mesh density on the xz plane" defaultOpen={false}>
          <Slider
            label="Resolution"
            min={95}
            max={1000}
            step={1}
            value={params.resolution}
            onChange={bind('resolution')}
            format={(value) => String(Math.round(value))}
          />
          <div className="btn-row btn-row-4">
            {PLANE_RESOLUTIONS.map((cells) => (
              <button
                key={cells}
                type="button"
                className={Math.round(params.resolution) === cells ? 'is-on' : ''}
                onClick={() => bind('resolution')(cells)}
              >
                {cells}
              </button>
            ))}
          </div>
          <p className="panel-note">Surface display</p>
          <div className="layer-actions">
            <button
              type="button"
              className={!params.showMesh ? 'is-on' : ''}
              onClick={() => bind('showMesh')(false)}
            >
              Lines
            </button>
            <button
              type="button"
              className={params.showMesh ? 'is-on' : ''}
              onClick={() => bind('showMesh')(true)}
            >
              Mesh
            </button>
          </div>
          </PanelSection>
          )}
          </>
          )}
          </div>
        </aside>
        ) : (
          <button
            type="button"
            className="dock-tab is-controls"
            onClick={() => togglePanel('controls')}
          >
            Controls
          </button>
        )}
        </>
        ) : null}
      </div>
    </div>
  )
}

export default function App() {
  const session = useAuth()
  const [guest, setGuest] = useState(false)
  if (session.ready && session.user) return <World user={session.user} />
  if (session.ready && guest) return <World user={null} onLeaveGuest={() => setGuest(false)} />
  return <SignInScreen session={session} onGuest={() => setGuest(true)} />
}
