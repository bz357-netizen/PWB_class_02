import { AGENT_DESIGNS } from './planetAgent.js'
export default function AgentLook({ selected, onChange, onHide }) {
  return <aside className="agent-talk panel-frame" aria-label="Choose companion">
    <div className="panel-head"><h2>Companions</h2><button type="button" className="panel-hide" onClick={onHide}>Done</button></div>
    <div className="panel-body">
      {AGENT_DESIGNS.map(item => <button key={item.id} type="button" className={`companion-card ${(selected ?? 'scout') === item.id ? 'is-on' : ''}`} aria-pressed={(selected ?? 'scout') === item.id} onClick={() => onChange(item.id)}><strong style={{color:item.color}}>{item.name} · {item.role}</strong><span>{item.description}</span></button>)}
      <p className="panel-note">All four roam the planet. Click any one to chat, because each answers in its own way.</p>
    </div>
  </aside>
}
