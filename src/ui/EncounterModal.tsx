// 이동 중 조우: 상황을 읽고 선택지를 고른다. 싸움이 붙는 선택지는 전투 화면을 띄운다. 고를 때까지 닫을 수 없다
import { encounterView, resolveEncounter } from '../core/encounters';
import { withPreset } from '../core/game';
import type { GameState } from '../core/types';
import { Emblem, Modal, personRealm } from './common';
import { Icon } from './Icon';
import { act, openBattle, showResult, toast, ui } from './store';

export function EncounterModal({ g }: { g: GameState }) {
  const v = encounterView(g);
  if (!v) return null;
  const resume = () => act((s) => { if (!s.notices.some((n) => n.pause) && !s.player.succession && !s.player.encounter && !s.player.aftermath && !ui.userPaused) s.settings.paused = false; });
  const finish = (out: ReturnType<typeof resolveEncounter>) => {
    if (typeof out === 'string') toast(out, 'warn');
    else showResult(out.title, [out.text], out.won === undefined ? 'event' : out.won ? 'good' : 'bad');
    resume();
  };
  const choose = (id: string, fight: boolean) => {
    if (fight && v.foe) {
      openBattle({ enemy: v.foe, title: v.title, onDone: (r) => finish(act((s) => withPreset(r, () => resolveEncounter(s, id)))) });
      return;
    }
    finish(act((s) => resolveEncounter(s, id)));
  };
  return (
    <Modal kind="event">
      <div className="row" style={{ gap: 10, alignItems: 'center' }}>
        {v.foe?.sectId ? <Emblem sectId={v.foe.sectId} size={36} /> : <Icon name="travel" size={22} />}
        <h2 style={{ margin: 0 }}>{v.title}</h2>
      </div>
      <p>{v.text}</p>
      {v.foe && <p className="small muted">상대: {v.foe.alias ? `「${v.foe.alias}」 ` : ''}{v.foe.name} · {personRealm(v.foe)}</p>}
      <div className="stack" style={{ marginTop: 8 }}>
        {v.choices.map((c) => (
          <button key={c.id} className={`btn ${c.fight ? 'seal' : ''}`} style={{ textAlign: 'left', whiteSpace: 'normal' }} disabled={!!c.blocked} onClick={() => choose(c.id, c.fight)}>
            <div>{c.fight && <Icon name="swords" size={14} />} {c.label}</div>
            <div className="small" style={{ opacity: 0.8 }}>{c.blocked ?? c.desc}</div>
          </button>
        ))}
      </div>
    </Modal>
  );
}
