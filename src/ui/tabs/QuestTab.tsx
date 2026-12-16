import { useState } from 'react';
import { REGION } from '../../data/world';
import { TAG_NAMES, codeOf, judge } from '../../core/discipline';
import { ROUND_NAMES, abandonQuest, acceptQuest, isBusy, isInjured, nextRoundHp, questEnemy, questHorde, resolveQuest, tournamentBracket, withPreset, type QuestResult } from '../../core/game';
import type { BattleResult } from '../../core/combat';
import { DIFF_NAMES, QUEST_NAMES, TWIST_CHOICES, difficultyOf } from '../../core/quests';
import { boardOf, eventBoard } from '../../core/sim';
import type { GameState, Quest, QuestChoice, Tag } from '../../core/types';
import { SECT, fmtMoney, realmName } from '../uiRules';
import { Hint, Modal } from '../common';
import { Chip, Icon } from '../Icon';
import './QuestTab.css';
import { clientLine, seedOf } from '../../core/dialogue';
import { act, openBattle, showResult, skipBusy, toast, tryAct, useGame } from '../store';
import { ask } from '../dialog';

const DIFF_COLOR = ['', 'var(--jade)', 'var(--ink-2)', 'var(--gold)', 'var(--seal)'];
const TYPE_ICON: Record<Quest['type'], string> = {
  subdue: 'swords', escort: 'travel', relief: 'heal', intel: 'eye', bounty: 'skull', duel: 'sword', explore: 'map',
  mediate: 'people', contract: 'scroll', cult: 'poison', mission: 'sect', event: 'fame', rejoin: 'exit', legend: 'crown', affair: 'crown',
};
/** 난이도: 칼 1~4개 */
const Diff = ({ d }: { d: number }) => (
  <span className="q-diff" style={{ color: DIFF_COLOR[d] }} title={DIFF_NAMES[d]} aria-label={`난이도 ${DIFF_NAMES[d]}`}>
    {Array.from({ length: d }, (_, i) => <Icon key={i} name={d === 4 ? 'skull' : 'sword'} size={13} />)}
  </span>
);

export function QuestTab() {
  const g = useGame()!;
  const p = g.player;
  const [open, setOpen] = useState<Quest | null>(null);
  const board = boardOf(g, p.regionId); // 렌더 중 생성: 갱신 신호를 보내지 않는다
  const events = eventBoard(g);
  // 첫 플레이 가이드가 짚어 줄 의뢰: 의뢰판에서 가장 쉬운 것 (맡은 게 없으면 첫 싸움도 여기서 시작한다)
  const easiestOf = (qs: Quest[]) => qs.length ? qs.reduce((a, b) => (difficultyOf(p.stage, b.enemyStage) < difficultyOf(p.stage, a.enemyStage) ? b : a)) : null;
  const easiest = easiestOf(board);
  // 첫 싸움 단계: 싸움 선택지가 있는 맡은 의뢰가 없으면, 싸움이 붙는 의뢰 중 가장 쉬운 것을 짚는다
  const fightTarget = p.activeQuests.some((q) => q.choices.some((c) => c.fight)) ? null : easiestOf(board.filter((q) => q.choices.some((c) => c.fight)));
  const guideOf = (q: Quest) => [q === easiest && 'accept', q === fightTarget && 'fight'].filter(Boolean).join(' ') || undefined;
  return (
    <>
      {p.activeQuests.length > 0 && (
        <div className="section">
          <h3>맡은 의뢰 ({p.activeQuests.length}/5)</h3>
          {p.activeQuests.map((q) => <QuestCard key={q.id} q={q} onOpen={() => setOpen(q)} mine guide={q.choices.some((c) => c.fight) ? 'resolve fight' : 'resolve'} />)}
        </div>
      )}
      {events.length > 0 && (
        <div className="section">
          <h3>강호 대사</h3>
          {events.map((q) => <QuestCard key={q.id} q={q} onOpen={() => { tryAct((s) => acceptQuest(s, q)); setOpen(q); }} />)}
        </div>
      )}
      <div className="section">
        <h3><Icon name="pin" size={16} />{REGION[p.regionId].name} 의뢰판<Hint>매달 새로 붙는다. 기한이 지나면 일은 저절로 흘러가고 소문으로 남는다.</Hint></h3>
        {board.map((q) => <QuestCard key={q.id} q={q} onOpen={() => setOpen(q)} guide={guideOf(q)} />)}
      </div>
      {open && <QuestModal q={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function QuestCard({ q, onOpen, mine, guide }: { q: Quest; onOpen: () => void; mine?: boolean; guide?: string }) {
  const g = useGame()!;
  const d = difficultyOf(g.player.stage, q.enemyStage);
  const daysLeft = Math.max(0, q.deadline - g.world.day);
  return (
    <div className="card click q-card" data-guide={guide} onClick={onOpen} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onOpen()}>
      <span className="icon-badge" title={QUEST_NAMES[q.type]}><Icon name={TYPE_ICON[q.type] ?? 'scroll'} size={20} /></span>
      <div className="q-body">
        <div className="between"><span className="title q-title">{q.title}</span><Diff d={d} /></div>
        <div className="q-chips">
          <Chip icon="coin" tone="gold">{q.silver}냥</Chip>
          <Chip icon="fame">{q.fame}</Chip>
          {q.hordeSize && q.hordeSize > 1 && <Chip icon="people" tone="warn">다대일 {q.hordeSize}</Chip>}
          <Chip icon="clock" tone={daysLeft < 30 ? 'warn' : undefined}>{Math.ceil(daysLeft / 30)}개월</Chip>
          {mine && q.regionId !== g.player.regionId && <Chip icon="pin" tone="warn">{REGION[q.regionId]?.name}</Chip>}
        </div>
      </div>
    </div>
  );
}

/** 선택지가 지금 문파에서 어떻게 받아들여질지: 태그 목록 + 판정 + 색 */
function choiceVerdict(g: GameState, c: QuestChoice): { tags: string[]; note: string | null; tone?: 'warn' | 'good' | 'gold' } | null {
  const m = g.player.membership;
  const tags = Object.entries(c.tags).filter(([, n]) => n) as [Tag, number][];
  if (!tags.length) return null;
  const names = tags.map(([t, n]) => `${TAG_NAMES[t]}+${n}`);
  if (!m) return { tags: names, note: null };
  const code = codeOf(SECT[m.sectId]);
  const after = { ...m.tags };
  for (const [t, n] of tags) after[t] = (after[t] ?? 0) + n;
  const before = judge(code, m.tags), now = judge(code, after);
  if (now.stage > before.stage) return { tags: names, note: `${now.instant ? '즉시 파문' : ['', '경고', '근신', '파문'][now.stage]}!`, tone: 'warn' };
  if (tags.some(([t]) => t in code.forbidden)) return { tags: names, note: '계율 금지', tone: 'gold' };
  if (tags.some(([t]) => code.encouraged.includes(t))) return { tags: names, note: '문파 장려', tone: 'good' };
  return { tags: names, note: null };
}

function QuestModal({ q, onClose }: { q: Quest; onClose: () => void }) {
  const g = useGame()!;
  const p = g.player;
  const mine = p.activeQuests.some((x) => x.id === q.id);
  const [twist, setTwist] = useState(false);
  const choices = twist ? TWIST_CHOICES : q.choices;
  // 가이드가 '여기'를 붙일 싸움 선택지: 계율에 걸리지 않는 것을 먼저 고른다
  const fightIdx = choices.map((c, i) => (c.fight ? i : -1)).filter((i) => i >= 0);
  const firstFight = fightIdx.find((i) => !choiceVerdict(g, choices[i])?.tone) ?? fightIdx[0] ?? -1;
  const busy = isBusy(g);

  const finish = (res: QuestResult | string, title: string) => {
    if (typeof res === 'string') { toast(res, 'warn'); return; }
    if (res.twist) { setTwist(true); return; }
    onClose();
    showResult(title, res.text, res.success ? 'good' : 'bad');
    skipBusy();
  };

  const choose = async (idx: number) => {
    const c = choices[idx];
    if (c.fight && isInjured(g)) { toast('부상 중이라 싸울 수 없다', 'warn'); return; }
    if (c.fight && q.eventId !== 'tournament') {
      const enemy = act((s) => questEnemy(s, q));
      const horde = act((s) => questHorde(s, q)) ?? undefined;
      const lethal = c.lethal || difficultyOf(p.stage, q.enemyStage) === 4;
      if (lethal && !(await ask(`지면 죽는다. ${enemy.name}(${realmName(enemy.stage)})${horde ? ` 일당 ${horde.length}명` : ''}과(와) 싸우겠는가?`, { title: '생사결', ok: '싸운다', cancel: '물러난다', danger: true, icon: 'skull' }))) return;
      openBattle({
        enemy, enemies: horde, title: q.title, lethal,
        onDone: (r) => finish(act((s) => withPreset(r, () => resolveQuest(s, q.id, idx, twist))), q.title),
      });
      return;
    }
    if (c.fight && q.eventId === 'tournament' && p.regionId === 'henan') {
      // 무림대회: 예선·준결승·결승을 차례로 직접 싸운다. 이기면 체력 10%를 되찾고 다음 판으로
      const bracket = act((s) => tournamentBracket(s, q));
      const results: BattleResult[] = [];
      const round = (n: number, hp0?: number) => openBattle({
        enemy: bracket[n], title: `무림대회 ${ROUND_NAMES[n]}`, hp0,
        onDone: (r) => {
          results.push(r);
          if (r.winner === 0 && n < bracket.length - 1) {
            const next = nextRoundHp(r);
            toast(`${ROUND_NAMES[n]} 승리! 숨을 고른다 · 체력 ${Math.round(r.hpLeft[0])} → ${Math.round(next)}`, 'good');
            setTimeout(() => round(n + 1, next), 50);
          } else finish(act((s) => withPreset(results, () => resolveQuest(s, q.id, idx, twist))), q.title);
        },
      });
      round(0);
      return;
    }
    finish(act((s) => resolveQuest(s, q.id, idx, twist)), q.title);
  };

  return (
    <Modal onClose={onClose} kind={q.type === 'event' ? 'event' : undefined}>
      <div className="q-head">
        <span className="icon-badge"><Icon name={TYPE_ICON[q.type] ?? 'scroll'} size={22} /></span>
        <h2>{q.title}</h2>
      </div>
      <div className="q-chips">
        <Chip icon="user">{q.client}</Chip>
        <Chip icon="pin">{REGION[q.regionId]?.name}</Chip>
        <Chip icon="hourglass">{q.days}일</Chip>
        <Chip icon="coin" tone="gold">{fmtMoney(q.silver)}</Chip>
        <Chip icon="swords" title="상대 경지">{realmName(q.enemyStage)} <Diff d={difficultyOf(p.stage, q.enemyStage)} /></Chip>
        {q.hordeSize && q.hordeSize > 1 && <Chip icon="people" tone="warn" title="혼자서 여럿을 상대한다. 인원수만큼 생명력·공격력·속도를 보정받는다">다대일 {q.hordeSize}명</Chip>}
      </div>
      {!twist && q.type !== 'event' && q.type !== 'legend' && <p className="q-say"><b>{q.client}</b> “{clientLine(q.type, seedOf(q.id))}”</p>}
      <p className="q-text">{twist ? '산적들은 굶주린 농민이었다. 어떻게 하겠는가?' : q.text}</p>
      {!mine ? (
        <div className="row" style={{ marginTop: 10 }}>
          <button className="btn" data-guide="accept" onClick={() => { const r = act((s) => acceptQuest(s, q)); if (r) toast(r, 'warn'); }}>의뢰를 맡는다</button>
          <button className="btn ghost" onClick={onClose}>닫기</button>
        </div>
      ) : (
        <div className="stack" style={{ marginTop: 10 }}>
          {q.regionId !== p.regionId && q.type !== 'mission' && q.type !== 'affair' && q.type !== 'event' && q.type !== 'legend' && <Chip icon="pin" tone="warn">{REGION[q.regionId].name}에 가야 한다</Chip>}
          {choices.map((c, i) => {
            const v = choiceVerdict(g, c);
            const away = q.regionId !== p.regionId && !['mission', 'affair', 'event', 'legend'].includes(q.type);
            return (
              <button key={i} className={`q-choice ${c.fight ? 'fight' : ''}`} data-guide={c.fight ? 'resolve fight' : 'resolve'} data-guide-mark={[i === 0 && 'resolve', i === firstFight && 'fight'].filter(Boolean).join(' ') || undefined} disabled={busy || away} onClick={() => choose(i)}>
                <span className="q-choice-main">
                  {c.fight && <Icon name="swords" size={17} title="싸움" />}
                  <span>{c.text}</span>
                </span>
                {(v || c.check) && (
                  <span className="q-chips">
                    {c.check && <Chip icon={{ int: 'book', agi: 'wind', luck: 'luck' }[c.check]}>{{ int: '지식', agi: '민첩', luck: '행운' }[c.check]} 판정</Chip>}
                    {v?.tags.map((t) => <Chip key={t} icon="scroll" tone={v.tone}>{t}</Chip>)}
                    {v?.note && <Chip icon={v.tone === 'good' ? 'check' : 'skull'} tone={v.tone}>{v.note}</Chip>}
                  </span>
                )}
              </button>
            );
          })}
          {busy && <Chip icon="hourglass" tone="gold">다른 일을 하는 중</Chip>}
          <div className="row">
            <button className="btn sm ghost" onClick={onClose}>나중에</button>
            <button className="btn sm ghost" onClick={() => { act((s) => abandonQuest(s, q.id)); onClose(); }}>포기</button>
          </div>
        </div>
      )}
    </Modal>
  );
}
