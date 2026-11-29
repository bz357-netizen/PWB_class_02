import { useState } from 'react'
import {
  BLEND_OPS,
  MAX_NOISE_LAYERS,
  NOISE_EQUATIONS,
  SHAPE_OPS,
  getNoiseEquation,
  getShapeOp,
} from './noise.js'
import { getParamHelp } from './paramHelp.js'
import ParamTooltip from './ParamTooltip.jsx'

/**
 * Friendly terrain sculpting UI. Maps onto the real layer fields
 * (equation, frequency, amplitude, octaves, …) without changing the noise math.
 */
export const TERRAIN_NOISE_TYPES = [
  {
    id: 'smooth',
    label: 'Smooth / Perlin',
    blurb: 'Soft rolling hills and gentle valleys.',
    equation: 'perlin-fbm',
    family: ['perlin-fbm', 'value-fbm', 'simplex-fbm'],
  },
  {
    id: 'ridged',
    label: 'Ridged',
    blurb: 'Sharp mountain creases and razor ridges.',
    equation: 'ridged-fbm',
    family: ['ridged-fbm'],
  },
  {
    id: 'fractal',
    label: 'Fractal',
    blurb: 'Busy detail stacked at many scales.',
    equation: 'turbulence',
    family: ['turbulence', 'domain-warp'],
  },
  {
    id: 'cellular',
    label: 'Cellular',
    blurb: 'Cell patches, cracks, and island clumps.',
    equation: 'worley',
    family: ['worley'],
  },
]

export function terrainTypeForEquation(equationId) {
  const id = equationId || 'perlin-fbm'
  return TERRAIN_NOISE_TYPES.find((item) => item.family.includes(id)) ?? null
}

function PanelSection({ title, note, defaultOpen = true, children }) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <details
      className="panel-section"
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>{title}</summary>
      {note ? <p className="panel-note">{note}</p> : null}
      {children}
    </details>
  )
}

function Slider({ label, min, max, step, value, onChange, format, helpKey }) {
  const fill = ((value - min) / (max - min)) * 100
  const readout = format ? format(value) : Number(value).toFixed(2)
  const help = getParamHelp(label, helpKey)
  return (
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
  )
}

function Select({ label, value, onChange, options, helpKey }) {
  const help = getParamHelp(label, helpKey)
  return (
    <label className="select-row">
      <span className="slider-meta">
        <ParamTooltip label={label} help={help} />
      </span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map((item) => (
          <option key={item.id} value={item.id}>
            {item.label}
          </option>
        ))}
      </select>
    </label>
  )
}

export default function TerrainNoisePanel({
  layers,
  selected,
  onSelect,
  onUpdateLayer,
  onAddLayer,
  onRemoveLayer,
  onMoveLayer,
  onToggleLayer,
}) {
  const layer = layers[selected] ?? layers[0]
  if (!layer) return null

  const activeType = terrainTypeForEquation(layer.equation)
  const noiseEq = getNoiseEquation(layer.equation)
  const shapeOp = getShapeOp(layer.shape)
  const enabled = layer.enabled !== false

  return (
    <>
      <PanelSection
        title="Noise types"
        note="Each type is a different pattern for sculpting height. Pick one for the selected layer — the terrain updates right away."
      >
        <div className="tn-types" role="listbox" aria-label="Noise types">
          {TERRAIN_NOISE_TYPES.map((item) => {
            const on = activeType?.id === item.id
            return (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={on}
                className={`tn-type${on ? ' is-on' : ''}`}
                onClick={() => {
                  if (item.family.includes(layer.equation || 'perlin-fbm')) return
                  onUpdateLayer('equation')(item.equation)
                }}
              >
                <span className={`tn-preview is-${item.id}`} aria-hidden="true" />
                <span className="tn-type-copy">
                  <strong>{item.label}</strong>
                  <small>{item.blurb}</small>
                </span>
              </button>
            )
          })}
        </div>
        {!activeType ? (
          <p className="panel-note">
            This layer uses an advanced equation ({noiseEq.label}). Change it above, or open Advanced
            settings.
          </p>
        ) : null}
      </PanelSection>

      <PanelSection
        title="Noise layers"
        note="Stack patterns to build land. Toggle a layer off, reorder it, or add another. You are combining noise, not painting a fixed map."
      >
        <ul className="tn-layers">
          {layers.map((item, index) => {
            const type = terrainTypeForEquation(item.equation)
            const isOn = index === selected
            const isEnabled = item.enabled !== false
            return (
              <li key={`${item.name}-${index}`} className={`tn-layer${isOn ? ' is-selected' : ''}${isEnabled ? '' : ' is-off'}`}>
                <button
                  type="button"
                  className="tn-layer-pick"
                  onClick={() => onSelect(index)}
                >
                  <span className="tn-layer-index">{index + 1}</span>
                  <span className="tn-layer-meta">
                    <strong>{item.name || `Layer ${index + 1}`}</strong>
                    <small>
                      {type?.label ?? getNoiseEquation(item.equation).label}
                      {isEnabled ? '' : ' · off'}
                    </small>
                  </span>
                </button>
                <div className="tn-layer-tools">
                  <button
                    type="button"
                    className={isEnabled ? 'is-on' : ''}
                    title={isEnabled ? 'Disable layer' : 'Enable layer'}
                    onClick={() => onToggleLayer(index)}
                  >
                    {isEnabled ? 'On' : 'Off'}
                  </button>
                  <button
                    type="button"
                    disabled={index === 0}
                    title="Move up"
                    onClick={() => onMoveLayer(index, -1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    disabled={index >= layers.length - 1}
                    title="Move down"
                    onClick={() => onMoveLayer(index, 1)}
                  >
                    ↓
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
        <div className="layer-actions">
          <button type="button" onClick={onAddLayer} disabled={layers.length >= MAX_NOISE_LAYERS}>
            Add layer
          </button>
          <button type="button" onClick={onRemoveLayer} disabled={layers.length <= 1}>
            Remove
          </button>
        </div>
        <p className="panel-note">
          Editing layer {selected + 1}
          {enabled ? '' : ' (disabled — turn it On to affect the terrain)'}.
        </p>
      </PanelSection>

      <PanelSection
        title="Terrain controls"
        note="Friendly names for the same knobs that drive the noise. Drag and the ground rebuilds."
      >
        <Slider
          label="Scale"
          min={0.01}
          max={0.4}
          step={0.005}
          value={layer.frequency}
          onChange={onUpdateLayer('frequency')}
          format={(value) => value.toFixed(3)}
          helpKey="Scale"
        />
        <Slider
          label="Height"
          min={0}
          max={8}
          step={0.05}
          value={layer.amplitude}
          onChange={onUpdateLayer('amplitude')}
          helpKey="Height"
        />
        <Slider
          label="Detail"
          min={1}
          max={8}
          step={1}
          value={layer.octaves}
          onChange={onUpdateLayer('octaves')}
          format={(value) => String(Math.round(value))}
          helpKey="Detail"
        />
        <Slider
          label="Detail strength"
          min={0.15}
          max={0.95}
          step={0.01}
          value={layer.persistence}
          onChange={onUpdateLayer('persistence')}
          helpKey="Detail strength"
        />
        <Slider
          label="Detail scale"
          min={1.1}
          max={3.5}
          step={0.05}
          value={layer.lacunarity}
          onChange={onUpdateLayer('lacunarity')}
          helpKey="Detail scale"
        />
        <Slider
          label="Layer strength"
          min={0}
          max={1}
          step={0.01}
          value={layer.mix}
          onChange={onUpdateLayer('mix')}
          helpKey="Mix"
        />
      </PanelSection>

      <PanelSection
        title="Advanced settings"
        note="Original mathematical parameters and equations. Same values as above — use these when you need the precise labels."
        defaultOpen={false}
      >
        <Select
          label="Equation"
          value={layer.equation || 'perlin-fbm'}
          onChange={onUpdateLayer('equation')}
          options={NOISE_EQUATIONS}
          helpKey="Equation"
        />
        <p className="panel-note equation">{noiseEq.note}</p>
        {(noiseEq.sliders ?? []).map((slider) => (
          <Slider
            key={slider.key}
            label={slider.label}
            min={slider.min}
            max={slider.max}
            step={slider.step}
            value={layer[slider.key]}
            onChange={onUpdateLayer(slider.key)}
            format={slider.format}
            helpKey={slider.key}
          />
        ))}
        <Select
          label="Blend"
          value={layer.blend}
          onChange={onUpdateLayer('blend')}
          options={BLEND_OPS}
          helpKey="Blend"
        />
        <Slider
          label="Frequency f"
          min={0.01}
          max={0.4}
          step={0.005}
          value={layer.frequency}
          onChange={onUpdateLayer('frequency')}
          format={(value) => value.toFixed(3)}
          helpKey="Frequency f"
        />
        <Slider
          label="Amplitude A"
          min={0}
          max={8}
          step={0.05}
          value={layer.amplitude}
          onChange={onUpdateLayer('amplitude')}
          helpKey="Amplitude A"
        />
        <Slider
          label="Octaves"
          min={1}
          max={8}
          step={1}
          value={layer.octaves}
          onChange={onUpdateLayer('octaves')}
          format={(value) => String(Math.round(value))}
          helpKey="Octaves"
        />
        <Slider
          label="Lacunarity L"
          min={1.1}
          max={3.5}
          step={0.05}
          value={layer.lacunarity}
          onChange={onUpdateLayer('lacunarity')}
          helpKey="Lacunarity L"
        />
        <Slider
          label="Persistence P"
          min={0.15}
          max={0.95}
          step={0.01}
          value={layer.persistence}
          onChange={onUpdateLayer('persistence')}
          helpKey="Persistence P"
        />
        <Slider
          label="Offset ox"
          min={-24}
          max={24}
          step={0.1}
          value={layer.offsetX}
          onChange={onUpdateLayer('offsetX')}
          format={(value) => value.toFixed(1)}
          helpKey="Offset ox"
        />
        <Slider
          label="Offset oz"
          min={-24}
          max={24}
          step={0.1}
          value={layer.offsetZ}
          onChange={onUpdateLayer('offsetZ')}
          format={(value) => value.toFixed(1)}
          helpKey="Offset oz"
        />
        <Select
          label="Shape operation"
          value={layer.shape}
          onChange={onUpdateLayer('shape')}
          options={SHAPE_OPS}
          helpKey="Operation"
        />
        <p className="panel-note equation">{shapeOp.note}</p>
        {shapeOp.sliders.map((slider) => (
          <Slider
            key={slider.key}
            label={slider.label}
            min={slider.min}
            max={slider.max}
            step={slider.step}
            value={layer[slider.key]}
            onChange={onUpdateLayer(slider.key)}
            format={slider.format}
            helpKey={slider.key}
          />
        ))}
      </PanelSection>
    </>
  )
}
