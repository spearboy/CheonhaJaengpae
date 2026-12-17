import { useState } from 'react';
import { natureConflict } from '../../core/combat';
import { avatarText } from '../../core/signature';
import { ITEMS, descend, isInjured, learnArt, learnInfo, unlockOf, consumeItem } from '../../core/game';
import { markGuide } from '../../core/guide';
import { moveStats } from '../../core/moves';
import { endSeclusion, startSeclusion } from '../../core/sim';
import type { Player } from '../../core/types';
import {
  ART, FAMILY_NAMES, affinity, MASTERY_MONTHS, NATURE_NAMES, SECT, STAGE_MONTHS, STAT_NAMES, artsOfSect, enlightenChance, gradeLabel, masteryCap, masteryName, realmIndex,
  realmName, statCap, tierOf, TRAITS, leaderTitle,
} from '../uiRules';
import { Bar, Hint, IconStat, Modal } from '../common';
import { ArtCategoryBar } from '../ArtCategoryBar';
import { filterArts, validCategory, type ArtCategory } from '../../core/artCategory';
import { Chip, FAMILY_ICON, Icon, STAT_ICON } from '../Icon';
import './TrainingTab.css';
import { Gear } from './CharacterTab';
import { fastForward, refresh, tryAct, useGame } from '../store';
import { ask } from '../dialog';

const FOCUS: [Player['trainingFocus'], string, string, string][] = [
  ['inner', '내공', 'qi', '내공·지식이 빨리 오른다'],
  ['body', '외공', 'muscle', '체력·근력이 빨리 오른다'],
  ['agility', '경공', 'wind', '민첩이 빨리 오른다'],
  ['mastery', '연마', 'sword', '연마 대상 무공의 숙련이 1.6배 빨라진다'],
  ['study', '독서', 'book', '지식이 빨리 오른다 (깨달음 확률·숙련 속도)'],
];

/** 수련 탭: 수련(경지·수련 방향·폐관·무공 습득)과 싸울 채비(병기·무공 배치·조건 명령) */
export function TrainingTab() {
  const [sub, setSub] = useState<'train' | 'gear'>('train');
  return (
    <>
      <div className="subtabs">
        <button className={sub === 'train' ? 'on' : ''} onClick={() => setSub('train')}><Icon name="meditate" size={15} /> 수련</button>
        <button className={sub === 'gear' ? 'on' : ''} onClick={() => setSub('gear')}><Icon name="sword" size={15} /> 병기·무공 배치</button>
      </div>
      {sub === 'train' ? <Training /> : <Gear />}
    </>
  );
}

function Training() {
  const g = useGame()!;
  const p = g.player;
  const [learn, setLearn] = useState<string | null>(null);
  const [knownCat, setKnownCat] = useState<ArtCategory>('all');
  const [sectCat, setSectCat] = useState<ArtCategory>('all');
  const realm = realmIndex(p.stage);
  const cap = statCap(p.stage);
  const monthsLeft = Math.max(0, Math.ceil((1 - p.enlightenProgress) * STAGE_MONTHS[realm]));
  const sectArts = p.membership ? artsOfSect(p.membership.sectId) : [];
  const knownArts = p.arts.map((k) => ART[k.artId]).filter(Boolean);
  const kc = validCategory(knownArts, knownCat);
  const knownShown = new Set(filterArts(knownArts, { cat: kc }).map((a) => a.id));
  const unlearned = sectArts.filter((a) => !p.arts.some((k) => k.artId === a.id));
  const sc = validCategory(unlearned, sectCat);
  const sectShown = filterArts(unlearned, { cat: sc });
  const usable = p.items.filter((i) => ['qipill', 'greatpill', 'salve'].includes(i.id) && i.count > 0);
  const secLeft = p.seclusion ? p.seclusion.untilMonth - Math.floor(g.world.day / 30) : 0;
  return (
    <div className="tt">
      <div className="section">
        <div className="card realm-card">
          <div className="between"><span className="realm-name">{realmName(p.stage, p.sectId ? SECT[p.sectId].name : null)}</span><span className="muted small">{p.stage}/27</span></div>
          <Bar value={Math.min(1, p.enlightenProgress)} max={1} kind="gold" label="다음 단계까지" />
          <div className="row tt-chips">
            {p.stage >= 27 ? <Chip icon="crown" tone="gold">정점</Chip>
              : p.breakthroughReady ? <Chip icon="lock" tone="gold" title="벽: 매달 깨달음 판정">깨달음 {(enlightenChance(p.stats.int, p.stage) * 100).toFixed(1)}%/월</Chip>
              : <Chip icon="clock" title="수련만 할 때">약 {monthsLeft}개월</Chip>}
            <Chip icon="fame" title="재능">재능 {p.talent}</Chip>
            {isInjured(g) && <Chip icon="injury" tone="warn">부상: 수련 멈춤</Chip>}
            <Hint>다음 단계까지의 진행. 경지가 바뀌는 단계에서는 벽에 닿고, 매달 깨달음 확률(지식이 높을수록 유리)로 넘어선다. 남은 개월은 심법 배율 반영 전이다.</Hint>
          </div>
        </div>
      </div>

      <div className="section">
        <h3>수련 방향 <Hint>{FOCUS.find((f) => f[0] === p.trainingFocus)![3]}. 일이 없을 때 매달 수련한다. 이동·의뢰 중에는 3분의 1만 오른다.</Hint></h3>
        <div className="tiles tt-focus guide-zone" data-guide="focus">
          {FOCUS.map(([id, n, icon, d]) => (
            <button key={id} className={`tile ${p.trainingFocus === id ? 'on' : ''}`} title={d} aria-pressed={p.trainingFocus === id} onClick={() => { p.trainingFocus = id; markGuide(g, 'focus'); refresh(); }}>
              <Icon name={icon} size={22} />{n}
            </button>
          ))}
        </div>
      </div>

      <div className="section">
        <h3>폐관수련 <Hint>수련 효율 1.2배. 그동안 다른 일을 못 한다. 시작하면 끝날 때까지 시간을 넘긴다.</Hint></h3>
        {p.seclusion ? (
          <div className="card between tt-wrap">
            <Chip icon="meditate" tone="gold">폐관 중 · {secLeft}개월 남음</Chip>
            <span className="row">
              <button className="btn sm" onClick={() => fastForward((s) => !s.player.seclusion, (p.seclusion!.untilMonth - Math.floor(g.world.day / 30) + 1) * 30)}>이어서 수련</button>
              <button className="btn sm ghost" onClick={() => tryAct(endSeclusion)}>출관</button>
            </span>
          </div>
        ) : (
          <div className="tiles tt-sec">
            {[3, 6, 12, 36].map((m) => (
              <button key={m} className="tile" onClick={() => { if (tryAct((s) => startSeclusion(s, m)) === null) fastForward((s) => !s.player.seclusion, (m + 1) * 30); }}>
                <Icon name="meditate" size={20} />{m}개월
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="section">
        <h3>능력치 <span className="muted small">상한 {Math.round(cap)}</span></h3>
        <div className="grid2">
          {(['con', 'str', 'agi', 'int', 'qi', 'luck'] as const).map((k) => (
            <IconStat key={k} icon={STAT_ICON[k]} label={STAT_NAMES[k]} value={Math.round(p.stats[k])} max={k !== 'luck' ? { v: p.stats[k], of: cap } : undefined} tone={k === 'luck' ? 'gold' : undefined} />
          ))}
        </div>
      </div>

      {usable.length > 0 && (
        <div className="section">
          <h3>영약·약</h3>
          {usable.map((i) => (
            <div key={i.id} className="card art-card">
              <span className="icon-badge"><Icon name="heal" /></span>
              <div className="art-main">
                <div className="art-head"><b>{ITEMS[i.id].name}</b> <Chip icon="bag">×{i.count}</Chip> <Hint>{ITEMS[i.id].desc}</Hint></div>
              </div>
              <button className="btn sm" onClick={() => tryAct((s) => consumeItem(s, i.id))}>쓴다</button>
            </div>
          ))}
        </div>
      )}

      <div className="section">
        <h3>익힌 무공</h3>
        {knownArts.length > 3 && <ArtCategoryBar arts={knownArts} value={kc} onChange={setKnownCat} />}
        {p.arts.map((k) => {
          const a = ART[k.artId];
          if (!a || !knownShown.has(a.id)) return null;
          const mcap = masteryCap(a, p.stage);
          const on = p.masteryTarget === k.artId;
          return (
            <div key={k.artId} className={`card art-card ${on ? 'on' : ''}`}>
              <span className="icon-badge" title={FAMILY_NAMES[a.family]}><Icon name={FAMILY_ICON[a.family]} /></span>
              <div className="art-main">
                <div className="art-head">
                  <b>{a.name}</b>
                  <span className="chip">{gradeLabel(a)}</span>
                  {a.natures.length > 0 && <span className="chip">{a.natures.map((n) => NATURE_NAMES[n]).join('')}</span>}
                  {a.trait && <span className="chip trait" title={TRAITS[a.trait].desc}>{TRAITS[a.trait].name}</span>}
                  <AffTag v={affinity(p.gender, a)} />
                  <Hint>{FAMILY_NAMES[a.family]}. {a.desc}{a.trait ? ` · 특성 ${TRAITS[a.trait].name}: ${TRAITS[a.trait].desc}` : ''} · 극성까지 지식 100 기준 {MASTERY_MONTHS[tierOf(a)] / 12}년{mcap < 100 ? ` · 지금 경지로는 ${mcap}까지` : ''}</Hint>
                </div>
                <Bar value={k.mastery} max={100} label="숙련도" />
                <div className="muted small">{masteryName(k.mastery)} {Math.floor(k.mastery)}/{mcap}</div>
                {a.family !== 'mind' && a.family !== 'movement' && (
                  <div className="move-chips">
                    {moveStats(a, k.mastery).map((m) => <span key={m.name} className={`mchip ${m.tier}`}>{m.name}</span>)}
                  </div>
                )}
              </div>
              <button className={`btn sm ${on ? 'jade' : 'ghost'}`} aria-pressed={on} onClick={() => { p.masteryTarget = k.artId; refresh(); }}>{on ? '연마 중' : '연마'}</button>
            </div>
          );
        })}
        {!p.arts.length && <p className="muted small">익힌 무공이 없다. 문파 입문이나 무관에서 배운다.</p>}
      </div>

      {p.membership && (
        <div className="section">
          <h3>{SECT[p.membership.sectId].name} <Chip icon="fame" title="문파 명성">{p.membership.sectFame}</Chip></h3>
          {unlearned.length > 3 && <ArtCategoryBar arts={unlearned} value={sc} onChange={setSectCat} />}
          {sectShown.map((a) => {
            const info = learnInfo(g, a.id);
            return (
              <div key={a.id} className={`card art-card ${info.ok ? '' : 'locked'}`}>
                <span className="icon-badge" title={FAMILY_NAMES[a.family]}><Icon name={info.ok ? FAMILY_ICON[a.family] : 'lock'} /></span>
                <div className="art-main">
                  <div className="art-head">
                    <b>{a.name}</b>
                    <span className="chip">{gradeLabel(a)}</span>
                    <Chip icon="fame" title="필요 문파 명성">{unlockOf(a)}</Chip>
                    {a.leaderOnly ? <span className="chip seal">{leaderTitle(a.sectId)} 전용</span> : a.grade === 'secret' && <span className="chip gold">장로급</span>}
                    {a.requires && <span className="chip" title="먼저 익혀야 하는 무공">{ART[a.requires]?.name} 필요</span>}
                    {a.form && <span className="chip seal" title={avatarText(100)}>변신</span>}
                    {a.trait && <span className="chip trait" title={TRAITS[a.trait].desc}>{TRAITS[a.trait].name}</span>}
                    <AffTag v={affinity(p.gender, a)} />
                    <Hint>{FAMILY_NAMES[a.family]}. {a.desc}{a.trait ? ` · 특성 ${TRAITS[a.trait].name}: ${TRAITS[a.trait].desc}` : ''}</Hint>
                  </div>
                  {!info.ok && <div className="muted small">{info.reason}</div>}
                  {info.conflict && <div className="small" style={{ color: 'var(--seal)' }}>상반 심법 · 성공 {Math.round(info.conflict.chance * 100)}% · 실패 시 주화입마</div>}
                </div>
                <button className="btn sm" disabled={!info.ok} onClick={() => setLearn(a.id)}>전수</button>
              </div>
            );
          })}
          <div className="card between tt-wrap" style={{ marginTop: 10 }}>
            <Chip icon={p.membership.learnedCore ? 'lock' : 'exit'} tone={p.membership.learnedCore ? 'warn' : undefined}>{p.membership.learnedCore ? '하산 불가 (핵심 무공)' : '하산 가능'}</Chip>
            <button className="btn sm ghost" disabled={p.membership.learnedCore} onClick={async () => { if (await ask('하산하면 문파 명성이 사라진다. 떠나겠는가?', { title: '하산', ok: '하산한다', danger: true })) tryAct(descend); }}>하산</button>
          </div>
        </div>
      )}
      {learn && <LearnConfirm artId={learn} onClose={() => setLearn(null)} />}
    </div>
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
      {a.trait && <p className="small"><b>특성 {TRAITS[a.trait].name}</b>: {TRAITS[a.trait].desc}</p>}
      {a.form === 'avatar' && <p className="small" style={{ color: 'var(--seal)' }}>전투마다 한 번 쓸 수 있다. {avatarText(0)} (숙련도가 오를수록 공격 배율이 1.35배까지 오른다)</p>}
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
  return <span className={`chip ${v > 1 ? 'good' : 'warn'}`} title="성별에 따른 숙련 속도">{v > 1 ? '친화 ×1.25' : '상극 ×0.85'}</span>;
}
