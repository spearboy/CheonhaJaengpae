// 승리 뒤 처분: 쓰러진 상대를 어떻게 대할지 고른다. 고를 때까지 닫을 수 없다 (시간이 멈춘다)
import { aftermathFoe, aftermathOptions, resolveAftermath, type Fate } from '../core/aftermath';
import { SECT } from '../core/rules';
import type { GameState } from '../core/types';
import { Emblem, Modal, personRealm } from './common';
import { Icon } from './Icon';
import { act, showResult, toast, ui } from './store';

const LEAD: Record<string, string> = {
  duel: '비무가 끝났다. 강호의 눈이 그대의 다음 행동을 지켜본다.',
  lethal: '생사를 건 싸움이었다. 쓰러진 상대의 목숨이 그대 손에 달렸다.',
  fight: '상대가 무릎을 꿇었다. 어떻게 할 것인가.',
  usurp: '자리를 다툰 상대가 쓰러졌다. 문도들이 숨을 죽이고 지켜본다.',
  conquer: '그 문파의 우두머리가 그대 앞에 쓰러졌다.',
};

const ICON: Record<Fate, string> = { respect: 'heart', spare: 'wind', humiliate: 'fame', sever: 'injury', cripple: 'qi', capture: 'lock', exile: 'exit', kill: 'skull' };

export function AftermathModal({ g }: { g: GameState }) {
  const a = g.player.aftermath;
  const foe = a && aftermathFoe(g, a);
  if (!a || !foe) return null;
  const opts = aftermathOptions(g);
  const choose = (id: Fate) => {
    const out = act((s) => resolveAftermath(s, id));
    if (typeof out === 'string') { toast(out, 'warn'); return; }
    showResult(out.title, [out.text], id === 'respect' || id === 'spare' ? 'good' : id === 'capture' || id === 'exile' ? 'event' : 'bad');
    act((s) => { if (!s.notices.some((n) => n.pause) && !s.player.succession && !s.player.encounter && !s.player.aftermath && !ui.userPaused) s.settings.paused = false; });
  };
  return (
    <Modal kind="event">
      <div className="row" style={{ gap: 10, alignItems: 'center' }}>
        {foe.sectId ? <Emblem sectId={foe.sectId} size={36} /> : <Icon name="swords" size={22} />}
        <h2 style={{ margin: 0 }}>{a.title}: 승부 뒤</h2>
      </div>
      <p>{LEAD[a.kind]}{a.group && a.group > 1 ? ` 졸개 ${a.group - 1}명이 우두머리만 바라본다.` : ''}</p>
      <p className="small muted">
        쓰러진 상대: {foe.alias ? `「${foe.alias}」 ` : ''}{foe.name} · {personRealm(foe)}{foe.sectId ? ` · ${SECT[foe.sectId].name}` : ''}
      </p>
      <div className="stack aftermath-choices" style={{ marginTop: 8 }}>
        {opts.map((c) => (
          <button key={c.id} className={`btn ${c.tone === 'bad' ? 'ghost harsh' : c.tone === 'plain' ? 'ghost' : ''}`} style={{ textAlign: 'left', whiteSpace: 'normal' }} onClick={() => choose(c.id)}>
            <div><Icon name={ICON[c.id]} size={14} /> {c.label}</div>
            <div className="small" style={{ opacity: 0.8 }}>{c.desc}</div>
          </button>
        ))}
      </div>
      <p className="small muted" style={{ marginTop: 8 }}>성향·명성·문파 관계 변화와 원한·은혜가 생길 확률은 설계 추정치다.</p>
    </Modal>
  );
}
