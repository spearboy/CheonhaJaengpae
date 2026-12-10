import { useState } from 'react';
import { natureConflict } from '../../core/combat';
import { ITEMS, descend, isInjured, learnArt, learnInfo, unlockOf, useItem } from '../../core/game';
import { moveStats } from '../../core/moves';
import { endSeclusion, startSeclusion } from '../../core/sim';
import type { Player } from '../../core/types';
import {
  ART, FAMILY_NAMES, affinity, MASTERY_MONTHS, NATURE_NAMES, SECT, STAGE_MONTHS, STAT_NAMES, artsOfSect, enlightenChance, gradeLabel, masteryCap, masteryName, realmIndex,
  realmName, statCap, tierOf,
} from '../uiRules';
import { Bar, Modal } from '../common';
import { fastForward, refresh, tryAct, useGame } from '../store';

const FOCUS: [Player['trainingFocus'], string, string][] = [
  ['inner', '내공', '내공·지식이 빨리 오른다'],
  ['body', '외공', '체력·근력이 빨리 오른다'],
  ['agility', '경공', '민첩이 빨리 오른다'],
  ['mastery', '무공 연마', '연마 대상 무공의 숙련이 1.6배 빨라진다'],
  ['study', '독서', '지식이 빨리 오른다 (깨달음 확률·숙련 속도)'],
];

export function TrainingTab() {
  const g = useGame()!;
  const p = g.player;
  const [learn, setLearn] = useState<string | null>(null);
  const realm = realmIndex(p.stage);
  const cap = statCap(p.stage);
  const monthsLeft = Math.max(0, Math.ceil((1 - p.enlightenProgress) * STAGE_MONTHS[realm]));
  const sectArts = p.membership ? artsOfSect(p.membership.sectId) : [];
  const usable = p.items.filter((i) => ['qipill', 'greatpill', 'salve'].includes(i.id) && i.count > 0);
  return (
    <>
      <div className="section">
        <h3>경지</h3>
        <div className="card">
          <div className="between"><span className="title">{realmName(p.stage, p.sectId ? SECT[p.sectId].name : null)}</span><span className="muted small">내부 {p.stage}/27단계</span></div>
          <Bar value={Math.min(1, p.enlightenProgress)} max={1} kind="gold" label="다음 단계까지" />
          <div className="muted small">
            {p.stage >= 27 ? '더 오를 곳이 없다.' : p.breakthroughReady
              ? `벽에 닿았다. 매달 깨달음 확률 ${(enlightenChance(p.stats.int, p.stage) * 100).toFixed(1)}% (지식이 높을수록 유리)`
              : `수련만 하면 약 ${monthsLeft}개월 (재능 ${p.talent}, 심법 배율 반영 전)`}
          </div>
          {isInjured(g) && <div className="small" style={{ color: 'var(--seal)' }}>부상 중이라 수련이 멈췄다.</div>}
        </div>
      </div>

      <div className="section">
        <h3>수련 방향</h3>
        <div className="seg">
          {FOCUS.map(([id, n, d]) => <button key={id} className={p.trainingFocus === id ? 'on' : ''} title={d} onClick={() => { p.trainingFocus = id; refresh(); }}>{n}</button>)}
        </div>
        <p className="muted small">{FOCUS.find((f) => f[0] === p.trainingFocus)![2]}. 일이 없을 때 매달 수련한다. 이동·의뢰 중에는 3분의 1만 오른다.</p>
        <div className="row" style={{ marginTop: 6 }}>
          <span className="small">폐관수련 (수련 효율 1.2배, 그동안 다른 일을 못 한다):</span>
          {[3, 6, 12, 36].map((m) => <button key={m} className="btn sm ghost" disabled={!!p.seclusion}
            onClick={() => { if (tryAct((s) => startSeclusion(s, m)) === null) fastForward((s) => !s.player.seclusion, (m + 1) * 30); }}>{m}개월</button>)}
        </div>
        {p.seclusion && (
          <div className="card between" style={{ marginTop: 6 }}>
            <span className="small">폐관 중 · {p.seclusion.untilMonth - Math.floor(g.world.day / 30)}개월 남음</span>
            <span className="row">
              <button className="btn sm" onClick={() => fastForward((s) => !s.player.seclusion, (p.seclusion!.untilMonth - Math.floor(g.world.day / 30) + 1) * 30)}>이어서 수련</button>
              <button className="btn sm ghost" onClick={() => tryAct(endSeclusion)}>출관</button>
            </span>
          </div>
        )}
      </div>

      <div className="section">
        <h3>능력치 (상한 {Math.round(cap)})</h3>
        <div className="grid2">
          {(['con', 'str', 'agi', 'int', 'qi', 'luck'] as const).map((k) => (
            <div key={k} className="card" style={{ marginBottom: 0 }}>
              <div className="between small"><span>{STAT_NAMES[k]}</span><b>{Math.round(p.stats[k])}</b></div>
              {k !== 'luck' && <Bar value={p.stats[k]} max={cap} />}
            </div>
          ))}
        </div>
      </div>

      {usable.length > 0 && (
        <div className="section">
          <h3>영약·약</h3>
          {usable.map((i) => (
            <div key={i.id} className="card between">
              <span><b>{ITEMS[i.id].name}</b> ×{i.count} <span className="muted small">{ITEMS[i.id].desc}</span></span>
              <button className="btn sm" onClick={() => tryAct((s) => useItem(s, i.id))}>쓴다</button>
            </div>
          ))}
        </div>
      )}

      <div className="section">
        <h3>익힌 무공</h3>
        {p.arts.map((k) => {
          const a = ART[k.artId];
          if (!a) return null;
          const mcap = masteryCap(a, p.stage);
          return (
            <div key={k.artId} className="card">
              <div className="between">
                <span><b>{a.name}</b> <span className="muted small">{FAMILY_NAMES[a.family]} · {gradeLabel(a)} · {a.natures.map((n) => NATURE_NAMES[n]).join('')}</span> <AffTag v={affinity(p.gender, a)} /></span>
                <button className={`btn sm ${p.masteryTarget === k.artId ? 'jade' : 'ghost'}`} onClick={() => { p.masteryTarget = k.artId; refresh(); }}>{p.masteryTarget === k.artId ? '연마 중' : '연마'}</button>
              </div>
              <Bar value={k.mastery} max={100} label="숙련도" />
              <div className="muted small">{masteryName(k.mastery)} {Math.floor(k.mastery)}/100{mcap < 100 ? ` · 지금 경지로는 ${mcap}까지` : ''} · 극성까지 지식 100 기준 {MASTERY_MONTHS[tierOf(a)] / 12}년</div>
              {a.family !== 'mind' && a.family !== 'movement' && <div className="small">초식: {moveStats(a, k.mastery).map((m) => `${m.name}${m.tier === 'ultimate' ? '(비기)' : m.tier === 'finisher' ? '(절초)' : ''}`).join(' · ')}</div>}
            </div>
          );
        })}
        {!p.arts.length && <p className="muted">아직 익힌 무공이 없다. 문파에 들거나 무관에서 잡기를 배운다.</p>}
      </div>

      {p.membership && (
        <div className="section">
          <h3>{SECT[p.membership.sectId].name}의 무공 (문파 명성 {p.membership.sectFame})</h3>
          {sectArts.filter((a) => !p.arts.some((k) => k.artId === a.id)).map((a) => {
            const info = learnInfo(g, a.id);
            return (
              <div key={a.id} className="card">
                <div className="between">
                  <span><b>{a.name}</b> <span className="muted small">{FAMILY_NAMES[a.family]} · {gradeLabel(a)} · 명성 {unlockOf(a)}{a.grade === 'secret' ? ' · 장로급' : ''}</span> <AffTag v={affinity(p.gender, a)} /></span>
                  <button className="btn sm" disabled={!info.ok} onClick={() => setLearn(a.id)}>전수</button>
                </div>
                <div className="small">{a.desc}</div>
                {!info.ok && <div className="muted small">{info.reason}</div>}
                {info.conflict && <div className="small" style={{ color: 'var(--seal)' }}>상반 심법: 성공 {Math.round(info.conflict.chance * 100)}%, 실패하면 주화입마</div>}
              </div>
            );
          })}
          <div className="card" style={{ marginTop: 10 }}>
            <div className="between">
              <span className="small">{p.membership.learnedCore ? '핵심 무공을 배워 스스로 떠날 수 없다.' : '아직 핵심 무공을 배우지 않아 하산할 수 있다.'}</span>
              <button className="btn sm ghost" disabled={p.membership.learnedCore} onClick={() => { if (confirm('하산하면 문파 명성이 사라진다. 떠나겠는가?')) tryAct(descend); }}>하산</button>
            </div>
          </div>
        </div>
      )}
      {learn && <LearnConfirm artId={learn} onClose={() => setLearn(null)} />}
    </>
  );
}

function LearnConfirm({ artId, onClose }: { artId: string; onClose: () => void }) {
  const g = useGame()!;
  const a = ART[artId];
  const info = learnInfo(g, artId);
  const minds = g.player.arts.map((k) => ART[k.artId]).filter((x) => x?.family === 'mind' && natureConflict(x.natures, a.natures));
  return (
    <Modal onClose={onClose} kind={info.conflict ? 'warn' : undefined}>
      <h2>{a.name} 전수</h2>
      <p>{a.desc}</p>
      <p className="small">{FAMILY_NAMES[a.family]} · {gradeLabel(a)} · 위력 {a.power} · 배우는 데 한 달</p>
      {info.closesDescent && <p className="small" style={{ color: 'var(--gold)' }}>핵심 무공이다. 배우면 다시는 스스로 문파를 떠날 수 없다. 떠나는 길은 파문뿐이다.</p>}
      {info.conflict && <p className="small" style={{ color: 'var(--seal)' }}>{minds.map((m) => m.name).join(', ')}과(와) 성질이 상반된다. 성공 확률 {Math.round(info.conflict.chance * 100)}%. 실패하면 주화입마(내상·경지 하락·내공 상실)를 겪는다. 판정은 이미 정해져 있어 다시 불러와도 바뀌지 않는다.</p>}
      <div className="row" style={{ marginTop: 10 }}>
        <button className="btn seal" onClick={() => { tryAct((s) => learnArt(s, artId)); onClose(); }}>배운다</button>
        <button className="btn ghost" onClick={onClose}>그만둔다</button>
      </div>
    </Modal>
  );
}

/** 성별 친화 표시 */
function AffTag({ v }: { v: number }) {
  if (v === 1) return null;
  return <span className="small" style={{ color: v > 1 ? 'var(--jade)' : 'var(--seal)' }} title="성별에 따른 숙련 속도">{v > 1 ? ' · 친화 ×1.25' : ' · 상극 ×0.85'}</span>;
}
