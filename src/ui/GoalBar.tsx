// 화면 위쪽 '지금의 목표' 줄: 한평생의 막(core/act.ts)과 그 막의 목표·진척을 늘 보여 준다
import { useEffect, useState } from 'react';
import { ACT_NAME, actOf, actView, type ActId } from '../core/act';
import type { GameState } from '../core/types';
import type { TabId } from './Game';
import { Bar } from './common';
import { Icon } from './Icon';
import { showResult, ui } from './store';

const TAB_NAME: Record<TabId, string> = { world: '강호', quest: '의뢰', train: '수련', sect: '문파', char: '인물' };

export function GoalBar({ g, tab, go }: { g: GameState; tab: TabId; go: (t: TabId) => void }) {
  const v = actView(g);
  const [open, setOpen] = useState(false);
  return (
    <section className={`card goal-bar act-${v.act}`} aria-label="지금의 목표">
      <button className="goal-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="goal-act">{v.name}</span>
        <b className="goal-text">{v.goal}</b>
        {v.progress && <span className="goal-num small">{v.progress.label ?? `${v.progress.cur}/${v.progress.max}`}</span>}
        <Icon name="info" size={14} />
      </button>
      {v.progress && <Bar value={v.progress.cur} max={Math.max(1, v.progress.max)} kind="gold" label={v.progress.unit} />}
      {open && (
        <div className="goal-how">
          <p className="small">{v.how}</p>
          {tab !== v.tab && <button className="btn sm" onClick={() => go(v.tab)}>{TAB_NAME[v.tab]} 탭으로</button>}
        </div>
      )}
    </section>
  );
}

const ACT_OPEN: Partial<Record<ActId, string[]>> = {
  1: ['문파의 제자가 되었다. 이제부터 1막, 성장이다.', '의뢰와 문파 임무로 문파 명성을 쌓아 핵심 제자, 장로급으로 오른다. 계율을 어기면 파문될 수 있다.'],
  2: ['장로급에 올랐다. 2막, 계승이 열렸다.', '우두머리 자리가 비거나 우두머리가 늙으면 후계 1순위에게 자리가 돌아온다. 장로들보다 경지를 높여 두자. 사파·마교·새외 문파라면 힘으로 빼앗을 수도 있다.'],
  3: ['문파의 우두머리가 되었다. 3막, 쟁패가 열렸다.', '문파 탭에서 다른 문파를 공성해 복속시키고, 천하를 하나로 모은다. 남은 수명이 곧 남은 시간이다.'],
};

/** 막이 오르면 한 번 알린다. 옛 저장은 지금 막을 본 것으로 친다 */
export function useActAnnounce(g: GameState) {
  const a = actOf(g);
  useEffect(() => {
    const p = g.player;
    if (p.actSeen === undefined) { p.actSeen = a; return; }
    if (a === 4 || a <= p.actSeen) { if (a < p.actSeen && a !== 4) p.actSeen = a; return; }
    if (ui.modal || ui.battle) return; // 다른 창이 닫힌 뒤에 알린다
    p.actSeen = a;
    const body = ACT_OPEN[a];
    if (body) showResult(ACT_NAME[a], body, 'good');
  });
}
