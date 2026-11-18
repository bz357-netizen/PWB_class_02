import { useEffect, useRef, useState } from 'react'
import { placeLabel, talkChips } from './agentTalk.js'
import { NAMES, companionChips, companionGreeting, companionReply, createMemory } from './companionDialogue.js'
import { hasVisited, markVisited, pushChat, useChatLog } from './companionChat.js'

const memory = createMemory()

/** Prefix shown on lines that happened while the companion was out exploring. */
function lineLabel(line, character) {
  if (line.from === 'you') return 'You'
  if (line.from === 'peer') {
    const peers = (line.peers ?? []).map((id) => NAMES[id] ?? id).join(', ')
    return `${character?.name ?? 'Companion'} → ${peers}`
  }
  if (line.from === 'think') return `${character?.name ?? 'Companion'} · thinking`
  if (line.from === 'self') return `${character?.name ?? 'Companion'} · aside`
  return character?.name ?? 'Companion'
}

export default function AgentTalk({ ctx, onEmote, onHide, onLook, character, companionApiRef }) {
  const who = character?.id
  const log = useChatLog(who)
  const [draft, setDraft] = useState('')
  const scroller = useRef(null)
  const greeted = useRef(false)
  const ctxRef = useRef(ctx)
  ctxRef.current = ctx

  // Greet once per time the panel opens: a first-meeting line, or a welcome back.
  useEffect(() => {
    if (greeted.current || !who) return
    greeted.current = true
    const greeting = companionGreeting(who, hasVisited(who), memory)
    markVisited(who)
    pushChat(who, { from: 'walker', text: greeting.text })
    companionApiRef?.current?.say(who, greeting.text)
    onEmote?.(greeting.emote)
  }, [who, onEmote, companionApiRef])

  useEffect(() => {
    const node = scroller.current
    if (node) node.scrollTop = node.scrollHeight
  }, [log])

  const say = (line) => {
    const text = String(line ?? '').trim()
    if (!text || !who) return
    // One English dialogue library answers everything, so bubbles and this panel always agree.
    const reply = companionReply(who, text, ctxRef.current, memory)
    if (!reply) return
    pushChat(who, { from: 'you', text })
    pushChat(who, { from: 'walker', text: reply.text })
    setDraft('')
    if (reply.emote) onEmote?.(reply.emote)
    const api = companionApiRef?.current
    if (api) {
      api.say(who, reply.text)
      if (reply.express) api.express(who, reply.express, 2.6)
    }
  }

  const here = ctx
  const chips = who ? companionChips(who) : talkChips(here)

  return (
    <aside className="agent-talk panel-frame" aria-label="Talk with your companion" data-companion={who}>
      <div className="panel-head">
        <div>
          <h2 style={character?.color ? { color: character.color } : undefined}>{character?.name ?? 'Companion'}</h2>
          <p className="agent-talk-where">{character ? `${character.role} · ${placeLabel(here.place)}` : placeLabel(here.place)}</p>
        </div>
        <div className="agent-talk-tools">
          {onLook ? (
            <button type="button" className="agent-talk-look" onClick={onLook} aria-label="Choose companion">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M8.2 5.2 4 7.4V12h3.1v8.2h9.8V12H20V7.4l-4.2-2.2-2.1 2.1h-3.4L8.2 5.2z" />
              </svg>
            </button>
          ) : null}
          <button type="button" className="panel-hide" onClick={onHide}>
            Hide
          </button>
        </div>
      </div>
      <div className="agent-talk-log" ref={scroller} lang="en">
        {log.map((line) => (
          <p key={line.id} className={`agent-talk-line is-${line.from}`}>
            <span>{lineLabel(line, character)}</span>
            {line.text}
          </p>
        ))}
      </div>
      <div className="agent-talk-chips">
        {chips.map((chip) => (
          <button key={chip.id} type="button" onClick={() => say(chip.label)}>
            {chip.label}
          </button>
        ))}
      </div>
      <form
        className="agent-talk-form"
        onSubmit={(event) => {
          event.preventDefault()
          say(draft)
        }}
      >
        <input
          type="text"
          value={draft}
          maxLength={120}
          placeholder={character ? `Say something to ${character.name}…` : 'Say something…'}
          aria-label="Message to your companion"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            // Enter confirms an IME candidate; it must not also send the message.
            if (event.key === 'Enter' && event.nativeEvent.isComposing) event.preventDefault()
          }}
        />
        <button type="submit">Say</button>
      </form>
    </aside>
  )
}
