import { SECTS } from './uiRules';
import { Emblem } from './common';
export default function EmblemSheet() {
  return <div style={{ display: 'grid', gridTemplateColumns: 'repeat(10, 1fr)', gap: 10, padding: 16, background: 'var(--paper)' }}>
    <div style={{ textAlign: 'center', fontSize: 11 }}><Emblem sectId={null} size={64} /><div>무소속</div></div>
    {SECTS.map((s) => <div key={s.id} style={{ textAlign: 'center', fontSize: 11 }}><Emblem sectId={s.id} size={64} /><div>{s.name}</div><Emblem sectId={s.id} size={20} /></div>)}
  </div>;
}
