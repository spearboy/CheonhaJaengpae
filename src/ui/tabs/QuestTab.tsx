import { useState } from 'react';
import { REGION } from '../../data/world';
import { TAG_NAMES, codeOf, judge } from '../../core/discipline';
import { abandonQuest, acceptQuest, isBusy, isInjured, questEnemy, resolveQuest, withPreset, type QuestResult } from '../../core/game';
import { DIFF_NAMES, QUEST_NAMES, TWIST_CHOICES, difficultyOf } from '../../core/quests';
import { boardOf, eventBoard } from '../../core/sim';
import type { GameState, Quest, QuestChoice, Tag } from '../../core/types';
import { SECT, fmtMoney, realmName } from '../uiRules';
import { Modal } from '../common';
import { clientLine, seedOf } from '../../core/dialogue';
import { act, openBattle, showResult, skipBusy, toast, tryAct, useGame } from '../store';

const DIFF_COLOR = ['', 'var(--jade)', 'var(--ink-2)', 'var(--gold)', 'var(--seal)'];

export function QuestTab() {
  const g = useGame()!;
  const p = g.player;
  const [open, setOpen] = useState<Quest | null>(null);
  const board = boardOf(g, p.regionId); // 렌더 중 생성: 갱신 신호를 보내지 않는다
  const events = eventBoard(g);
  return (
    <>
      {p.activeQuests.length > 0 && (
        <div className="section">
          <h3>맡은 의뢰 ({p.activeQuests.length}/5)</h3>
          {p.activeQuests.map((q) => <QuestCard key={q.id} q={q} onOpen={() => setOpen(q)} mine />)}
        </div>
      )}
      {events.length > 0 && (
        <div className="section">
          <h3>강호 대사</h3>
          {events.map((q) => <QuestCard key={q.id} q={q} onOpen={() => { tryAct((s) => acceptQuest(s, q)); setOpen(q); }} />)}
        </div>
      )}
      <div className="section">
        <h3>{REGION[p.regionId].name} 의뢰판</h3>
        <p className="muted small">매달 새로 붙는다. 기한이 지나면 일은 저절로 흘러가고 소문으로 남는다.</p>
        {board.map((q) => <QuestCard key={q.id} q={q} onOpen={() => setOpen(q)} />)}
      </div>
      {open && <QuestModal q={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function QuestCard({ q, onOpen, mine }: { q: Quest; onOpen: () => void; mine?: boolean }) {
  const g = useGame()!;
  const d = difficultyOf(g.player.stage, q.enemyStage);
  const daysLeft = Math.max(0, q.deadline - g.world.day);
  return (
    <div className="card click" onClick={onOpen} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onOpen()}>
      <div className="between">
        <span className="title">{q.title}</span>
        <span className="small" style={{ color: DIFF_COLOR[d] }}>{DIFF_NAMES[d]}</span>
      </div>
      <div className="muted small">{QUEST_NAMES[q.type]} · 은자 {q.silver}냥 · 명성 {q.fame} · 기한 {Math.ceil(daysLeft / 30)}개월{mine && q.regionId !== g.player.regionId ? ` · ${REGION[q.regionId]?.name}` : ''}</div>
    </div>
  );
}

/** 선택지가 지금 문파에서 어떻게 받아들여질지 */
function choiceVerdict(g: GameState, c: QuestChoice): { text: string; color: string } | null {
  const m = g.player.membership;
  const tags = Object.entries(c.tags).filter(([, n]) => n) as [Tag, number][];
  if (!tags.length) return null;
  if (!m) return { text: tags.map(([t, n]) => `${TAG_NAMES[t]}+${n}`).join(' '), color: 'var(--ink-3)' };
  const code = codeOf(SECT[m.sectId]);
  const after = { ...m.tags };
  for (const [t, n] of tags) after[t] = (after[t] ?? 0) + n;
  const before = judge(code, m.tags), now = judge(code, after);
  const tagText = tags.map(([t, n]) => `${TAG_NAMES[t]}+${n}`).join(' ');
  if (now.stage > before.stage) return { text: `${tagText} → ${now.instant ? '즉시 파문' : ['', '경고', '근신', '파문'][now.stage]}!`, color: 'var(--seal)' };
  if (tags.some(([t]) => t in code.forbidden)) return { text: `${tagText} (계율 금지 행동)`, color: 'var(--gold)' };
  if (tags.some(([t]) => code.encouraged.includes(t))) return { text: `${tagText} (문파가 장려함)`, color: 'var(--jade)' };
  return { text: tagText, color: 'var(--ink-3)' };
}

function QuestModal({ q, onClose }: { q: Quest; onClose: () => void }) {
  const g = useGame()!;
  const p = g.player;
  const mine = p.activeQuests.some((x) => x.id === q.id);
  const [twist, setTwist] = useState(false);
  const choices = twist ? TWIST_CHOICES : q.choices;
  const busy = isBusy(g);

  const finish = (res: QuestResult | string, title: string) => {
    if (typeof res === 'string') { toast(res, 'warn'); return; }
    if (res.twist) { setTwist(true); return; }
    onClose();
    showResult(title, res.text, res.success ? 'good' : 'bad');
    skipBusy();
  };

  const choose = (idx: number) => {
    const c = choices[idx];
    if (c.fight && isInjured(g)) { toast('부상 중이라 싸울 수 없다', 'warn'); return; }
    if (c.fight && q.eventId !== 'tournament') {
      const enemy = act((s) => questEnemy(s, q));
      const lethal = c.lethal || difficultyOf(p.stage, q.enemyStage) === 4;
      if (lethal && !confirm(`생사결이다. 지면 죽는다. ${enemy.name}(${realmName(enemy.stage)})과(와) 싸우겠는가?`)) return;
      openBattle({
        enemy, title: q.title, lethal,
        onDone: (r) => finish(act((s) => withPreset(r, () => resolveQuest(s, q.id, idx, twist))), q.title),
      });
      return;
    }
    finish(act((s) => resolveQuest(s, q.id, idx, twist)), q.title);
  };

  return (
    <Modal onClose={onClose} kind={q.type === 'event' ? 'event' : undefined}>
      <h2>{q.title}</h2>
      <p className="muted small">의뢰인: {q.client} · {REGION[q.regionId]?.name} · 소요 약 {q.days}일 · 보상 {fmtMoney(q.silver)}</p>
      {!twist && q.type !== 'event' && q.type !== 'legend' && <p className="small" style={{ marginTop: 8 }}><b>{q.client}</b>: “{clientLine(q.type, seedOf(q.id))}”</p>}
      <p style={{ margin: '10px 0' }}>{twist ? '산적들은 굶주린 농민이었다. 어떻게 하겠는가?' : q.text}</p>
      <p className="small">상대: {realmName(q.enemyStage)} 안팎 · <span style={{ color: DIFF_COLOR[difficultyOf(p.stage, q.enemyStage)] }}>{DIFF_NAMES[difficultyOf(p.stage, q.enemyStage)]}</span></p>
      {!mine ? (
        <div className="row" style={{ marginTop: 10 }}>
          <button className="btn" onClick={() => { const r = act((s) => acceptQuest(s, q)); if (r) toast(r, 'warn'); }}>의뢰를 맡는다</button>
          <button className="btn ghost" onClick={onClose}>닫기</button>
        </div>
      ) : (
        <div className="stack" style={{ marginTop: 10 }}>
          {q.regionId !== p.regionId && q.type !== 'mission' && q.type !== 'event' && q.type !== 'legend' && <p className="small" style={{ color: 'var(--gold)' }}>{REGION[q.regionId].name}의 의뢰다. 그곳에 가야 해결할 수 있다.</p>}
          {choices.map((c, i) => {
            const v = choiceVerdict(g, c);
            const away = q.regionId !== p.regionId && !['mission', 'event', 'legend'].includes(q.type);
            return (
              <button key={i} className="btn ghost" style={{ textAlign: 'left' }} disabled={busy || away} onClick={() => choose(i)}>
                <div>{c.text}{c.fight ? ' ⚔' : ''}{c.check ? ` (${{ int: '지식', agi: '민첩', luck: '행운' }[c.check]} 판정)` : ''}</div>
                {v && <div className="small" style={{ color: v.color }}>{v.text}</div>}
              </button>
            );
          })}
          {busy && <p className="muted small">지금은 다른 일을 하고 있다.</p>}
          <div className="row">
            <button className="btn sm ghost" onClick={onClose}>나중에</button>
            <button className="btn sm ghost" onClick={() => { act((s) => abandonQuest(s, q.id)); onClose(); }}>포기</button>
          </div>
        </div>
      )}
    </Modal>
  );
}
