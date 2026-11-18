import { useEffect, useRef, useState } from 'react'
import { CREW, GESTURES, MODEL_URL, MOVES, createShowcase } from './robotsShowcase.js'
import './RobotsShowcase.css'

const EMPTY = { ready: false, selected: 0, sync: false, paused: false, speed: 1, states: [], expressions: [] }

const gestureLabel = (name) => (name === 'ThumbsUp' ? 'Thumbs up' : name)

function describeError(error) {
  const message = String(error?.message ?? error ?? '')
  if (/webgl/i.test(message)) return 'WebGL is not available in this browser, so the 3D showcase cannot start.'
  if (/404|not found|failed to fetch|load/i.test(message)) {
    return `The robot model could not be loaded from ${MODEL_URL}. Check that the file exists and reload.`
  }
  return `The 3D showcase could not start${message ? ` (${message})` : ''}.`
}

export default function RobotsShowcase() {
  const viewportRef = useRef(null)
  const controllerRef = useRef(null)
  const [snap, setSnap] = useState(EMPTY)
  const [failure, setFailure] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const viewport = viewportRef.current
    if (!viewport) return undefined
    let alive = true
    setSnap(EMPTY)
    setFailure('')
    let controller
    try {
      controller = createShowcase(viewport, {
        onChange: (next) => {
          if (!alive) return
          setSnap(next)
          if (next.error) setFailure(next.error)
        },
      })
    } catch (error) {
      console.error('Robot showcase could not start', error)
      setFailure(describeError(error))
      return undefined
    }
    controllerRef.current = controller
    controller.loaded.catch((error) => {
      if (!alive) return
      console.error('Robot showcase model failed to load', error)
      setFailure(describeError(error))
    })
    return () => {
      alive = false
      controllerRef.current = null
      controller.dispose()
    }
  }, [attempt])

  const act = (name, ...args) => controllerRef.current?.[name]?.(...args)
  const crew = CREW[snap.selected]
  const state = snap.states[snap.selected]
  const status = failure
    ? 'Scene unavailable'
    : !snap.ready
      ? 'Loading the crew…'
      : `${snap.sync ? 'Crew' : crew.name} / ${state}`

  return (
    <section
      className="rbx"
      aria-label="Robot agent series"
      data-status={failure ? 'error' : snap.ready ? 'ready' : 'loading'}
      data-agents={snap.states.length}
    >
      <div className="rbx-scroll">
        <div className="rbx-intro">
          <div>
            <p className="rbx-eyebrow">Four designs. Four distinct personalities.</p>
            <h2 className="rbx-title">
              A little more <em>human.</em>
            </h2>
          </div>
          <p className="rbx-lede">
            Meet a crew with character, from ears to paws.
            <br />
            Select an agent. Give it a little character.
          </p>
        </div>

        <div className="rbx-lab">
          <div className="rbx-stage">
            <div className="rbx-viewport" ref={viewportRef} aria-label="Interactive 3D robot agents" />
            <div className="rbx-stage-top">
              <span className="rbx-status" role="status">
                {status}
              </span>
              <div className="rbx-buttons-inline">
                <button type="button" disabled={!snap.ready} onClick={() => act('focusAgent')}>
                  Inspect agent
                </button>
                <button type="button" disabled={!snap.ready} onClick={() => act('resetView')}>
                  ↺ Reset view
                </button>
              </div>
            </div>
            <div className="rbx-stage-bottom">
              <span>Drag to orbit · Scroll to zoom · Click a robot to select it</span>
              <button type="button" aria-pressed={snap.sync} disabled={!snap.ready} onClick={() => act('toggleSync')}>
                ◎ Sync the crew
              </button>
            </div>
            {!snap.ready && !failure ? (
              <div className="rbx-overlay" role="status">
                Assembling your agents<span className="rbx-spinner" aria-hidden="true" />
              </div>
            ) : null}
            {failure ? (
              <div className="rbx-overlay is-error" role="alert">
                <p>{failure}</p>
                <button type="button" onClick={() => setAttempt((count) => count + 1)}>
                  Try again
                </button>
              </div>
            ) : null}
          </div>

          <aside className="rbx-side">
            <div className="rbx-identity">
              <span className="rbx-eyebrow">{`AGENT 0${snap.selected + 1} / ${crew.role.toUpperCase()}`}</span>
              <h3 className="rbx-name">
                {crew.name}
                <span aria-hidden="true">↗</span>
              </h3>
              <p>{crew.desc}</p>
            </div>
            <div className="rbx-control">
              <span className="rbx-label">
                01 <b>Movement</b>
              </span>
              <div className="rbx-buttons">
                {MOVES.map((name) => (
                  <button key={name} type="button" className={state === name ? 'active' : ''} disabled={!snap.ready} onClick={() => act('move', name)}>
                    {name}
                  </button>
                ))}
              </div>
            </div>
            <div className="rbx-control">
              <span className="rbx-label">
                02 <b>Say it with a gesture</b>
              </span>
              <div className="rbx-buttons is-gestures">
                {GESTURES.map((name) => (
                  <button key={name} type="button" disabled={!snap.ready} onClick={() => act('gesture', name)}>
                    {gestureLabel(name)}
                  </button>
                ))}
              </div>
            </div>
            <div className="rbx-control">
              <span className="rbx-label">
                03 <b>Expression</b>
              </span>
              <div className="rbx-expressions">
                {snap.expressions.map(({ key, value }) => (
                  <label key={`${snap.selected}-${key}`} className="rbx-slider">
                    <span>{key}</span>
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.01"
                      value={value}
                      onChange={(event) => act('setExpression', key, Number(event.target.value))}
                    />
                    <output>{value.toFixed(1)}</output>
                  </label>
                ))}
              </div>
            </div>
            <div className="rbx-playback">
              <button type="button" aria-pressed={snap.paused} disabled={!snap.ready} onClick={() => act('togglePause')}>
                {snap.paused ? '▶ Play' : 'Ⅱ Pause'}
              </button>
              <label htmlFor="rbx-speed">
                Speed <output>{`${snap.speed.toFixed(2).replace(/0$/, '')}×`}</output>
              </label>
              <input
                id="rbx-speed"
                type="range"
                min="0.25"
                max="2"
                step="0.25"
                value={snap.speed}
                onChange={(event) => act('setSpeed', Number(event.target.value))}
              />
            </div>
          </aside>
        </div>

        <div className="rbx-roster" role="group" aria-label="Choose an agent">
          {CREW.map((member, index) => (
            <button
              key={member.name}
              type="button"
              className="rbx-agent"
              style={{ '--rbx-color': member.color }}
              aria-pressed={index === snap.selected}
              onClick={() => act('select', index)}
            >
              <span className="rbx-swatch" aria-hidden="true">
                ••
              </span>
              <span>
                <strong>{member.name}</strong>
                <small>{member.role}</small>
              </span>
              <span className="rbx-number">{`0${index + 1} ↗`}</span>
            </button>
          ))}
        </div>

        <p className="rbx-credit">
          Custom modeled companions · Original animation rig. Animation rig &amp; hands: RobotExpressive by Tomás Laulhé · modifications: Don McCurdy · CC0
        </p>
      </div>
    </section>
  )
}
