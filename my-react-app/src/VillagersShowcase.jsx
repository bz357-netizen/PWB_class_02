import { useEffect, useMemo, useRef, useState } from 'react'
import { requestLocateVillager, subscribeVillagers } from './villagerBridge.js'
import { createVillagerPreview } from './villagersShowcase.js'
import './VillagersShowcase.css'

const EMPTY = {
  ready: false,
  live: false,
  generation: 0,
  stats: { households: 0, occupiedHouseholds: 0, capacity: 0, villagers: 0, generation: 0 },
  villagers: [],
  households: [],
  updatedAt: 0,
}

const HOUSE_KIND = { land: 'Land cottage', water: 'Water house', mountain: 'Mountain cabin', legacy: 'House' }

function goPlanet() {
  if (typeof window === 'undefined') return
  if (window.location.hash.replace(/^#/, '') === 'planet') return
  window.location.hash = 'planet'
}

function describePreviewError(error) {
  const message = String(error?.message ?? error ?? '')
  if (/webgl/i.test(message)) {
    return 'WebGL is not available in this browser, so the 3D villager preview cannot start.'
  }
  return `The villager model could not be shown${message ? ` (${message})` : ''}.`
}

export default function VillagersShowcase() {
  const viewportRef = useRef(null)
  const previewRef = useRef(null)
  const [snap, setSnap] = useState(EMPTY)
  const [mode, setMode] = useState('residents')
  const [selectedId, setSelectedId] = useState(null)
  const [selectedHouseId, setSelectedHouseId] = useState(null)
  const [previewReady, setPreviewReady] = useState(false)
  const [previewError, setPreviewError] = useState('')
  const [previewAttempt, setPreviewAttempt] = useState(0)

  useEffect(() => subscribeVillagers(setSnap), [])

  const villagers = snap.villagers
  const hasResidents = snap.ready && villagers.length > 0
  const households = useMemo(
    () => snap.households.filter((h) => h.capacity > 0 || h.residents.length > 0),
    [snap.households],
  )
  const occupied = useMemo(() => households.filter((h) => h.residents.length > 0), [households])

  // The viewport only exists once residents are shown. Init must wait for that mount —
  // a mount-only [] effect ran while the empty state was up and never created the scene.
  useEffect(() => {
    if (!hasResidents) {
      previewRef.current = null
      setPreviewReady(false)
      return undefined
    }
    const viewport = viewportRef.current
    if (!viewport) return undefined

    let alive = true
    setPreviewReady(false)
    setPreviewError('')
    let preview
    try {
      preview = createVillagerPreview(viewport, {
        onReady: () => {
          if (alive) setPreviewReady(true)
        },
        onError: (error) => {
          if (!alive) return
          setPreviewError(describePreviewError(error))
        },
      })
    } catch (error) {
      console.error('Villager preview could not start', error)
      setPreviewError(describePreviewError(error))
      return undefined
    }
    previewRef.current = preview
    return () => {
      alive = false
      previewRef.current = null
      preview.dispose()
    }
  }, [hasResidents, previewAttempt])

  useEffect(() => {
    if (!villagers.length) {
      setSelectedId(null)
      return
    }
    if (!selectedId || !villagers.some((v) => v.id === selectedId)) {
      setSelectedId(villagers[0].id)
    }
  }, [villagers, selectedId])

  useEffect(() => {
    if (!occupied.length) {
      setSelectedHouseId(null)
      return
    }
    if (selectedHouseId == null || !occupied.some((h) => h.houseId === selectedHouseId)) {
      setSelectedHouseId(occupied[0].houseId)
    }
  }, [occupied, selectedHouseId])

  const selected = villagers.find((v) => v.id === selectedId) ?? null

  useEffect(() => {
    if (!previewReady) return
    previewRef.current?.setLook(selected?.look ?? null)
  }, [selected?.id, selected?.look, previewReady])

  const locateSelected = () => {
    if (!selected) return
    requestLocateVillager(selected.id, selected.homeHouseId)
    goPlanet()
  }

  const locateHouse = (houseId) => {
    const household = occupied.find((h) => h.houseId === houseId)
    const first = household?.residents?.[0]
    requestLocateVillager(first?.id ?? null, houseId)
    goPlanet()
  }

  const population = snap.stats.villagers || villagers.length
  const householdCount = snap.stats.occupiedHouseholds || occupied.length
  const status = !snap.ready
    ? 'No town snapshot yet'
    : snap.live
      ? `Live · gen ${snap.generation}`
      : `Last town · gen ${snap.generation}`

  return (
    <section className="vlx" aria-label="Villager series" data-status={snap.ready ? 'ready' : 'empty'}>
      <div className="vlx-scroll">
        <div className="vlx-intro">
          <div>
            <p className="vlx-eyebrow">Household residents of generated houses</p>
            <h2 className="vlx-title">
              Villager <em>Series.</em>
            </h2>
          </div>
          <p className="vlx-lede">
            Real townspeople from the planet simulation.
            <br />
            Select a resident. Inspect their home and family.
          </p>
        </div>

        <div className="vlx-stats" aria-label="Population summary">
          <div>
            <span>Population</span>
            <strong>{population}</strong>
          </div>
          <div>
            <span>Households</span>
            <strong>{householdCount}</strong>
          </div>
          <div>
            <span>Capacity</span>
            <strong>{snap.stats.capacity || '—'}</strong>
          </div>
          <div>
            <span>Status</span>
            <strong className="vlx-status-text">{status}</strong>
          </div>
        </div>

        <div className="vlx-modes" role="tablist" aria-label="Villager views">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'residents'}
            className={mode === 'residents' ? 'is-on' : undefined}
            onClick={() => setMode('residents')}
          >
            All residents
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'households'}
            className={mode === 'households' ? 'is-on' : undefined}
            onClick={() => setMode('households')}
          >
            Households
          </button>
        </div>

        {!hasResidents ? (
          <div className="vlx-empty" role="status">
            <p>
              {snap.ready
                ? 'This town has no villagers yet. Houses with doorstep access host residents.'
                : 'Open the Planet view first so the town can generate households. This page only shows real villager data — never demo profiles.'}
            </p>
            <button type="button" onClick={goPlanet}>
              Go to planet
            </button>
          </div>
        ) : (
          <div className="vlx-lab">
            <div className="vlx-stage">
              <div className="vlx-viewport" ref={viewportRef} aria-label="Villager 3D appearance" />
              {previewError ? (
                <div className="vlx-preview-error" role="alert">
                  <p>{previewError}</p>
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewError('')
                      setPreviewAttempt((n) => n + 1)
                    }}
                  >
                    Retry preview
                  </button>
                </div>
              ) : null}
              <div className="vlx-stage-top">
                <span className="vlx-chip" role="status">
                  {selected ? `${selected.name} · House ${selected.homeHouseId}` : 'Select a resident'}
                </span>
                <div className="vlx-buttons-inline">
                  <button type="button" disabled={!selected} onClick={locateSelected}>
                    Locate on planet
                  </button>
                  <button type="button" disabled={!previewReady || !!previewError} onClick={() => previewRef.current?.resetView()}>
                    ↺ Reset view
                  </button>
                </div>
              </div>
              <div className="vlx-stage-bottom">
                <span>Drag to orbit · Scroll to zoom · Same box figure as the planet</span>
                {!snap.live ? <span className="vlx-offline">Showing last snapshot</span> : null}
              </div>
            </div>

            <aside className="vlx-side">
              {selected ? (
                <>
                  <div className="vlx-identity">
                    <span className="vlx-eyebrow">Name</span>
                    <h3 className="vlx-name">{selected.name}</h3>
                  </div>

                  <dl className="vlx-facts">
                    <div>
                      <dt>Gender</dt>
                      <dd>{selected.gender || '—'}</dd>
                    </div>
                    <div>
                      <dt>Age</dt>
                      <dd>{selected.age ?? '—'}</dd>
                    </div>
                    <div>
                      <dt>Personality</dt>
                      <dd>{selected.personality || '—'}</dd>
                    </div>
                    <div>
                      <dt>Occupation</dt>
                      <dd>{selected.occupation || '—'}</dd>
                    </div>
                    <div>
                      <dt>Activity</dt>
                      <dd>{selected.activityLabel || '—'}</dd>
                    </div>
                    <div>
                      <dt>House ID</dt>
                      <dd>{`#${selected.homeHouseId}`}</dd>
                    </div>
                  </dl>

                  <div className="vlx-family">
                    <span className="vlx-label">Family members</span>
                    {selected.family.length ? (
                      <ul>
                        {selected.family.map((member) => (
                          <li key={member.id}>
                            <button type="button" onClick={() => setSelectedId(member.id)}>
                              <strong>{member.name}</strong>
                              <small>{member.relation}</small>
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="vlx-muted">Lives alone in this household.</p>
                    )}
                  </div>

                  <button type="button" className="vlx-locate" disabled={!selected} onClick={locateSelected}>
                    Locate on planet
                  </button>
                </>
              ) : (
                <p className="vlx-muted">Select a villager to inspect their profile.</p>
              )}
            </aside>
          </div>
        )}

        {mode === 'residents' && villagers.length ? (
          <div className="vlx-roster" role="group" aria-label="All residents">
            {villagers.map((villager, index) => (
              <button
                key={villager.id}
                type="button"
                className="vlx-card"
                style={{ '--vlx-color': `#${villager.color || '667c3b'}` }}
                aria-pressed={villager.id === selectedId}
                onClick={() => {
                  setSelectedId(villager.id)
                  setSelectedHouseId(villager.homeHouseId)
                }}
              >
                <span className="vlx-swatch" aria-hidden="true" />
                <span>
                  <strong>{villager.name}</strong>
                  <small>{`${villager.role} · House ${villager.homeHouseId}`}</small>
                  <small className="vlx-card-meta">{villager.activityLabel}</small>
                </span>
                <span className="vlx-number">{`${String(index + 1).padStart(2, '0')} ↗`}</span>
              </button>
            ))}
          </div>
        ) : null}

        {mode === 'households' && occupied.length ? (
          <div className="vlx-houses" role="group" aria-label="Households">
            {occupied.map((house) => (
              <article
                key={house.houseId}
                className={`vlx-house${house.houseId === selectedHouseId ? ' is-on' : ''}`}
              >
                <header>
                  <div>
                    <span className="vlx-eyebrow">{HOUSE_KIND[house.kind] ?? 'House'}</span>
                    <h3>{`House #${house.houseId}`}</h3>
                  </div>
                  <span className="vlx-cap">{`${house.residents.length}/${house.capacity}`}</span>
                </header>
                <ul>
                  {house.residents.map((resident) => (
                    <li key={resident.id}>
                      <button
                        type="button"
                        className={resident.id === selectedId ? 'is-on' : undefined}
                        onClick={() => {
                          setSelectedId(resident.id)
                          setSelectedHouseId(house.houseId)
                        }}
                      >
                        <span className="vlx-dot" style={{ background: `#${resident.color || '667c3b'}` }} />
                        <strong>{resident.name}</strong>
                        <small>{resident.role}</small>
                      </button>
                    </li>
                  ))}
                </ul>
                <button type="button" className="vlx-house-locate" onClick={() => locateHouse(house.houseId)}>
                  Locate household
                </button>
              </article>
            ))}
          </div>
        ) : null}

        <p className="vlx-credit">
          Residents of generated planet houses only · Minecraft-style box figures from planetVillagers · No duplicate demo population
        </p>
      </div>
    </section>
  )
}
