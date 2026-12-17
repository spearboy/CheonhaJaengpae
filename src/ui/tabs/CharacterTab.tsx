import { useState } from 'react';
import './CharacterTab.css';
import { WEAPON_TYPES, LEGEND } from '../../data/weapons';
import { STAGE_NAMES, TAG_NAMES, codeOf, nextThreshold } from '../../core/discipline';
import { ENDINGS } from '../../core/endings';
import {
  HOW_NAME, ORIGINS, PLAYER_ID, age, challenge, challengeLeader, duelNeedFame, sectHead, equip, rejoinStatus, sellWeapon, startRejoin, strongestOf, withPreset,
  type FightOutcome,
} from '../../core/game';
import { becomeDisciple, learnFromMaster } from '../../core/meta';
import { constitutionView } from '../../core/constitution';
import { SIGNATURES, avatarText } from '../../core/signature';
import { nameWithAlias } from '../../core/names';
import type { CondDo, CondWhen, Person, Tag } from '../../core/types';
import {
  ALIGN_NAMES, ART, GENDER_NAMES, isMindSlot, SECT, SECTS, SPECIAL_NAMES, STAT_NAMES, agingCoef, effectiveLifespan, fmtMoney, gradeLabel, leaderTitle, realmIndex, realmName,
} from '../uiRules';
import { Bar, Emblem, Hint, IconStat, Modal, artName, personRealm, sectName, weaponLabel } from '../common';
import { asset } from '../assets';
import { StatRadar } from '../StatRadar';
import { Chip, FAMILY_ICON, Icon, STAT_ICON } from '../Icon';
import { act, openBattle, refresh, showResult, skipBusy, toast, tryAct, useGame } from '../store';
import { startSiege } from '../siege';
import { RecordTab } from './RecordTab';

type Sub = 'me' | 'top' | 'rivals' | 'record';

/** 인물 탭: 나(능력치·칭호), 천하의 고수들, 생애 기록. 문파 일은 문파 탭, 장비·무공 배치는 수련 탭에 있다 */
export function CharacterTab({ onExit }: { onExit: () => void }) {
  const [sub, setSub] = useState<Sub>('me');
  return (
    <>
      <div className="subtabs">
        {([['me', '내 캐릭터'], ['top', '천하십대고수'], ['rivals', '최강자 도전'], ['record', '생애 기록']] as [Sub, string][]).map(([id, n]) => (
          <button key={id} className={sub === id ? 'on' : ''} onClick={() => setSub(id)}>{n}</button>
        ))}
      </div>
      {sub === 'me' && <Me />}
      {sub === 'top' && <Top10 />}
      {sub === 'rivals' && <Rivals />}
      {sub === 'record' && <RecordTab onExit={onExit} />}
    </>
  );
}

function Me() {
  const g = useGame()!;
  const p = g.player;
  const a = age(g);
  const life = effectiveLifespan(p);
  const start = 55 + p.agingShift;
  const rate = a >= start && !p.peakLock ? (0.01 + 0.001 * (a - start)) * agingCoef(p.stage) : 0;
  const con = constitutionView(p);
  return (
    <>
      <div className="section">
        <div className="card hero">
          <div className="hero-face" style={{ backgroundImage: asset('portrait-player') ? `url(${asset('portrait-player')})` : undefined }} />
          <div className="hero-main">
            <div className="hero-name">{p.name}{p.nickname && <span className="muted small"> 「{p.nickname}」</span>}</div>
            {p.mainTitle && <div className="small" style={{ color: 'var(--gold)' }}>{p.mainTitle}</div>}
            <div className="hero-realm">{personRealm(p)}</div>
          </div>
          {p.sectId && <Emblem sectId={p.sectId} size={40} />}
        </div>
        <div className="chips">
          <Chip icon="calendar" title="나이">{a}세{p.peakLock ? ` (몸 ${p.peakLock})` : ''}</Chip>
          <Chip icon="hourglass" title="수명">{life === Infinity ? '∞' : `~${life}세`}</Chip>
          <Chip icon="fame" tone="gold" title="재능">재능 {p.talent}</Chip>
          <Chip icon="user" title="출신·성별">{ORIGINS[p.origin].name} · {GENDER_NAMES[p.gender]}</Chip>
          {con && <Chip icon="qi" tone={con.revealedHidden ? 'gold' : undefined} title={con.revealedHidden ? `히든 체질 · ${con.desc}` : con.desc}>{con.name}</Chip>}
          <Chip icon="swords" tone={p.alignment >= 0 ? 'good' : 'warn'} title="정(+)/사(−)">정사 {Math.round(p.alignment)}</Chip>
          <Chip icon="fame" title="강호 명성">{p.fame}</Chip>
          <Chip icon="trophy" title="전적">{p.wins}승 {p.losses}패</Chip>
          {con && con.id !== 'none' && <Hint label="체질">{con.revealedHidden ? '히든 체질. ' : ''}{con.desc}</Hint>}
          <Hint label="노화">{p.peakLock ? '등선하여 늙지 않는다.' : a < start ? `${start}세부터 몸 능력치(체력·근력·민첩)가 줄기 시작한다.` : `해마다 체력·근력·민첩 −${(rate * 100).toFixed(2)}% (경지 계수 ${agingCoef(p.stage)})`}</Hint>
        </div>
      </div>
      <div className="section">
        <h3>능력치</h3>
        <StatRadar key={realmIndex(p.stage)} p={p} />
        <div className="grid2" style={{ marginTop: 8 }}>
          <IconStat icon={STAT_ICON.luck} label={STAT_NAMES.luck} value={Math.round(p.stats.luck)} tone="gold" />
          <p className="muted small" style={{ margin: 0, alignSelf: 'center' }}>행운은 경지 벽과 상관없다. 이동 중 기연·길에서 만나는 일·도박·소문·탐색에서 운이 따른다. 체력·근력·민첩은 나이가 들면 줄어든다.</p>
        </div>
        <div className="chips" style={{ marginTop: 8 }}>
          {(Object.keys(SPECIAL_NAMES) as (keyof typeof SPECIAL_NAMES)[]).map((k) => (
            <Chip key={k} icon={{ sense: 'eye', intuition: 'dart', aura: 'wind', alert: 'shield', bone: 'muscle' }[k]} title={{ sense: '치명타 확률·명중', intuition: '치명타 피해', aura: '회피', alert: '받는 치명타 확률 감소', bone: '받는 치명타 피해 감소' }[k]}>{SPECIAL_NAMES[k]} {Math.round(p.special[k])}</Chip>
          ))}
          <Hint label="특수 능력치">감각: 치명타 확률·명중 · 직감: 치명타 피해 · 기감: 회피 · 경계: 받는 치명타 확률 감소 · 강골: 받는 치명타 피해 감소</Hint>
        </div>
      </div>
      <div className="section">
        <h3>칭호 <Hint label="칭호">대표 칭호 하나만 내건다. 업적 칭호는 대표로 걸었을 때만 능력이 조금 오른다.</Hint></h3>
        {p.titles.length ? (
          <div className="row">{p.titles.map((t) => <button key={t} className={`btn sm ${p.mainTitle === t ? 'seal' : 'ghost'}`} onClick={() => { p.mainTitle = t; refresh(); }}>{t}</button>)}</div>
        ) : <p className="muted">아직 칭호가 없다.</p>}
      </div>
      {p.endings.length > 0 && (
        <div className="section">
          <h3>이룬 엔딩</h3>
          <div className="chips">{p.endings.map((e) => <Chip key={e} icon="trophy" tone="gold" title={ENDINGS[e].text}>{ENDINGS[e].name}</Chip>)}</div>
        </div>
      )}
    </>
  );
}

function fightThen(title: string, enemy: Person, run: () => FightOutcome | string, lethal = false, stakes?: string) {
  openBattle({
    enemy, title, lethal, stakes,
    onDone: (r) => {
      const out = act(() => withPreset(r, run));
      if (typeof out === 'string') toast(out, 'warn');
      else { showResult(title, [out.text], out.won ? 'good' : 'bad'); skipBusy(); }
    },
  });
}

export function SectView() {
  const g = useGame()!;
  const p = g.player;
  const m = p.membership;
  const w = g.world;
  return (
    <>
      {m ? (
        <div className="section">
          <div className="card hero">
            <Emblem sectId={m.sectId} size={52} />
            <div className="hero-main">
              <div className="hero-name">{SECT[m.sectId].name} <Hint label="문파 설명">{SECT[m.sectId].desc}</Hint></div>
              <div className="chips">
                <Chip icon="crown" tone="gold">{['제자', '핵심 제자', '장로급', leaderTitle(m.sectId)][m.rank]}</Chip>
                <Chip icon="sect">{ALIGN_NAMES[SECT[m.sectId].align]}</Chip>
                <Chip icon="scroll" title="다음 문파 임무">{Math.max(0, m.missionMonth - Math.floor(w.day / 30))}개월 뒤{m.missionRefused ? ` · 거절 ${m.missionRefused}` : ''}</Chip>
              </div>
              <div className="small muted" style={{ marginTop: 4 }}>문파 명성 {m.sectFame}/1000</div>
              <Bar value={m.sectFame} max={1000} kind="gold" label="문파 명성" />
            </div>
          </div>
          <Discipline />
          <div className="row" style={{ marginTop: 6 }}>
            {['unorthodox', 'demonic', 'outland'].includes(SECT[m.sectId].align) && m.rank < 3 && (() => {
              const lid = w.sects[m.sectId].leaderId;
              const leader = lid && lid !== PLAYER_ID ? w.people[lid] : null;
              return <button className="btn sm seal" disabled={m.sectFame < 600 || !leader} onClick={() => leader && fightThen(`${leaderTitle(m.sectId)} 도전`, leader, () => challengeLeader(g), false, `이기면 ${leaderTitle(m.sectId)} 자리. 지면 중상`)}><Icon name="crown" size={15} /> {leaderTitle(m.sectId)} 도전 (명성 600)</button>;
            })()}
          </div>
        </div>
      ) : <div className="section"><div className="card hero"><Emblem sectId={null} size={52} /><div className="hero-main"><div className="hero-name">무소속</div><div className="muted small">아래 '이곳의 문파'에서 입문하거나, 다른 지역으로 떠나 그곳 문파에 든다</div></div></div></div>}

      {m?.rank === 3 && (
        <div className="section">
          <h3><Icon name="swords" size={16} /> 공성전 (천하통일) <Hint label="공성전">다른 문파의 산문을 깨고 문도들, 서열 3위, 서열 2위, 마지막으로 우두머리(장문인·교주·가주…)를 차례로 꺾는다. 이긴 판 사이에는 체력을 조금 되찾고 물러날 수도 있다. 우두머리를 꺾으면 그 문파를 복속(우두머리를 살려 두고 휘하로, 세력도에는 내 문파의 땅), 흡수(문도를 내 문파로), 봉문(문을 닫게 함) 중 하나로 처리한다. 강호의 긴장이 오른다.</Hint></h3>
          {SECTS.filter((s) => s.id !== m.sectId && !w.sects[s.id].destroyed).map((s) => {
            const st = w.sects[s.id];
            const leader = sectHead(g, s.id);
            return (
              <div key={s.id} className="card rank-row">
                <Emblem sectId={s.id} size={34} />
                <div className="rank-main"><b>{s.name}</b><div className="muted small">{leader ? `${nameWithAlias(leader)} · ${personRealm(leader)}` : '주인 없음'}</div></div>
                {st.vassalOf === PLAYER_ID ? <span className="pill good">휘하</span> : <button className="btn sm" onClick={() => startSiege(s.id)}><Icon name="swords" size={14} /> 공성</button>}
              </div>
            );
          })}
          {(() => {
            const done = SECTS.filter((s) => w.sects[s.id].conquest?.by === m.sectId);
            return done.length > 0 && (
              <div className="card" style={{ marginTop: 6 }}>
                <b className="small">정복 기록</b>
                <div className="chips" style={{ marginTop: 4 }}>
                  {done.map((s) => <Chip key={s.id} icon={w.sects[s.id].conquest!.how === 'seal' ? 'lock' : 'crown'} tone={w.sects[s.id].conquest!.how === 'seal' ? 'warn' : 'gold'}>{s.name} {HOW_NAME[w.sects[s.id].conquest!.how]}</Chip>)}
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {p.expulsions.length > 0 && (
        <div className="section">
          <h3>파문 기록</h3>
          {p.expulsions.map((e, i) => {
            const rj = rejoinStatus(g, e.sectId);
            const elder = Object.values(w.people).find((x) => x.alive && x.sectId === e.sectId && x.role === 'elder');
            return (
              <div key={i} className="card">
                <div>{SECT[e.sectId].name} · {TAG_NAMES[e.tag]} {e.count}회 · {e.permanent ? '영구 거부' : '재가입 가능'}</div>
                {rj?.possible && (
                  <div className="row" style={{ marginTop: 4 }}>
                    <span className="small">속죄 공덕 {rj.merit}/{rj.need}</span>
                    <button className="btn sm" disabled={rj.merit < rj.need || !elder} onClick={() => elder && fightThen('재가입 시련', elder, () => startRejoin(g, e.sectId, 'duel'))}>장로와 비무 (버티면 통과)</button>
                    <button className="btn sm ghost" disabled={rj.merit < rj.need} onClick={() => tryAct((s) => { const r = startRejoin(s, e.sectId, 'service'); return typeof r === 'string' && !r.includes('봉사') ? r : null; })}>문파 봉사 1년</button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {w.origin && (
        <div className="section">
          <h3>원본: {w.origin.name}</h3>
          {(() => {
            const o = w.people[w.origin.personId];
            if (!o) return null;
            return (
              <div className="card">
                <div>{o.name} · {o.alive ? `${personRealm(o)} · ${o.title ?? ''}` : '세상을 떠남'}</div>
                <div className="muted small">원본의 엔딩: {w.origin.endings.map((e) => ENDINGS[e].name).join(', ') || '없음'}</div>
                {p.masterId === o.id ? (
                  <div className="stack" style={{ marginTop: 6 }}>
                    <span className="small">사부의 무공 (해마다 하나씩 전수):</span>
                    {o.arts.filter((k) => !p.arts.some((x) => x.artId === k.artId)).map((k) => (
                      <button key={k.artId} className="btn sm ghost" onClick={() => tryAct((s) => learnFromMaster(s, k.artId))}>{artName(k.artId)} ({gradeLabel(ART[k.artId])})</button>
                    ))}
                  </div>
                ) : o.alive && <button className="btn sm" style={{ marginTop: 6 }} onClick={() => tryAct(becomeDisciple)}>사부로 모신다</button>}
              </div>
            );
          })()}
        </div>
      )}
    </>
  );
}

function Discipline() {
  const g = useGame()!;
  const m = g.player.membership!;
  const code = codeOf(SECT[m.sectId]);
  return (
    <div className="card">
      <div className="chips">
        <Chip icon={m.warnings ? 'skull' : 'check'} tone={m.warnings ? 'warn' : 'good'}>{STAGE_NAMES[m.warnings] || '무사'}</Chip>
        {code.encouraged.map((t) => <Chip key={t} icon="fame" tone="good" title="장려 행동">{TAG_NAMES[t]}</Chip>)}
        <Hint label="계율">금지 행동이 쌓이면 경고 → 근신 → 파문 순으로 벌을 받는다. 구휼·협행·중재 같은 공덕이 누적 수치를 조금씩 덜어 준다 (즉시 파문 기준은 지울 수 없다).</Hint>
      </div>
      <div className="stack" style={{ marginTop: 8, gap: 6 }}>
        {(Object.entries(code.forbidden) as [Tag, (number | null)[]][]).map(([t, th]) => {
          const c = m.tags[t] ?? 0;
          const nt = nextThreshold(th as never, c);
          const top = nt ? c + nt.remain : c;
          const danger = !!nt && nt.remain <= 1;
          return (
            <div key={t} className="rule">
              <div className="between small">
                <span><Icon name="lock" size={13} /> {TAG_NAMES[t]} <b>{c}</b></span>
                <span style={{ color: danger ? 'var(--seal)' : 'var(--ink-3)' }} title={`경고/근신/파문/즉시: ${th.map((x) => x ?? '-').join(' / ')}`}>{nt ? `${nt.label}까지 ${nt.remain}` : '—'}</span>
              </div>
              <Bar value={c} max={Math.max(1, top)} kind={danger ? 'red' : 'gold'} label={TAG_NAMES[t]} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

const WHEN: [CondWhen, string][] = [['hp30', '생명력 30% 이하'], ['hp50', '생명력 50% 이하'], ['foeHp30', '상대 생명력 30% 이하'], ['start', '항상']];
const DO: [CondDo, string][] = [['recover', '운기조식 (회복)'], ['guard', '방어'], ['slot2', '두 번째 공격 무공'], ['allout', '전력 공격']];

export function Gear() {
  const g = useGame()!;
  const p = g.player;
  const attackArts = p.arts.filter((k) => ART[k.artId] && !['mind', 'movement'].includes(ART[k.artId].family));
  const minds = p.arts.filter((k) => isMindSlot(ART[k.artId]));
  const moves = p.arts.filter((k) => ART[k.artId]?.family === 'movement');
  const setSlot = (fn: () => void) => { fn(); refresh(); };
  const opt = (list: typeof p.arts) => list.map((k) => <option key={k.artId} value={k.artId}>{artName(k.artId)}</option>);
  return (
    <>
      <div className="section">
        <h3>무공 배치</h3>
        <div className="slots">
          {([
            ['공격 1', 'swords', p.loadout.attack[0], attackArts, (v: string | null) => { p.loadout.attack[0] = v; }],
            ['공격 2', 'swords', p.loadout.attack[1], attackArts, (v: string | null) => { p.loadout.attack[1] = v; }],
            ['경공', 'wind', p.loadout.move, moves, (v: string | null) => { p.loadout.move = v; }],
            ['심법', 'qi', p.loadout.mind, minds, (v: string | null) => { p.loadout.mind = v; }],
          ] as const).map(([label, icon, cur, list, set]) => (
            <label key={label} className={`slot ${cur ? 'on' : ''}`}>
              <span className="icon-badge"><Icon name={cur ? FAMILY_ICON[ART[cur]?.family] ?? icon : icon} size={20} /></span>
              <span className="slot-body">
                <span className="muted small">{label}</span>
                <select value={cur ?? ''} onChange={(e) => setSlot(() => set(e.target.value || null))} aria-label={label}>
                  <option value="">비움</option>{opt(list)}
                </select>
              </span>
            </label>
          ))}
        </div>
      </div>
      {p.arts.filter((k) => ART[k.artId]?.form === 'avatar').map((k) => (
        <div key={k.artId} className="card avatar-card small"><b>{ART[k.artId].name}</b> · 칸에 두지 않아도 전투마다 한 번 쓸 수 있다. {avatarText(k.mastery)}</div>
      ))}
      <div className="section">
        <h3>조건 명령 <Hint label="조건 명령">자동 전투에서 위에서부터 먼저 맞는 것 하나를 따른다.</Hint></h3>
        {[0, 1, 2].map((i) => {
          const c = p.loadout.conds[i];
          return (
            <div key={i} className="row cond" style={{ marginBottom: 4 }}>
              <span className="cond-n">{i + 1}</span>
              <select value={c?.when ?? ''} onChange={(e) => setSlot(() => { if (!e.target.value) p.loadout.conds.splice(i, 1); else p.loadout.conds[i] = { when: e.target.value as CondWhen, act: c?.act ?? 'recover' }; })}>
                <option value="">없음</option>{WHEN.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
              </select>
              {c && <Icon name="arrow" size={15} />}
              {c && <select value={c.act} onChange={(e) => setSlot(() => { c.act = e.target.value as CondDo; })}>{DO.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select>}
            </div>
          );
        })}
      </div>
      <div className="section">
        <h3>병기</h3>
        <div className="card">
          <div className="between"><span className="row"><span className="icon-badge"><Icon name="sword" size={20} /></span><b>{weaponLabel(p.weapon)}</b></span>{p.weapon && <button className="btn sm ghost" onClick={() => tryAct((s) => equip(s, null, 'weapon'))}>내려놓기</button>}</div>
          <div className="between" style={{ marginTop: 6 }}><span className="row"><span className="icon-badge"><Icon name="shield" size={20} /></span><b>{weaponLabel(p.shield)}</b></span>{p.shield && <button className="btn sm ghost" onClick={() => tryAct((s) => equip(s, null, 'shield'))}>내려놓기</button>}</div>
          {p.weapon?.legendId && <div className="small" style={{ color: 'var(--seal)' }}>{LEGEND[p.weapon.legendId].effectText}{p.stage < LEGEND[p.weapon.legendId].reqStage ? ` (봉인: ${realmName(LEGEND[p.weapon.legendId].reqStage)}부터)` : ''}</div>}
          {[p.weapon, p.shield].filter((w) => w?.legendId && SIGNATURES[w.legendId]).slice(0, 1).map((w) => (
            <div key="sig" className="small sig-line">전용기 「{SIGNATURES[w!.legendId!].name}」 · 전투당 한 번: {SIGNATURES[w!.legendId!].desc}{p.stage < LEGEND[w!.legendId!].reqStage ? ' (봉인이 풀리면 쓸 수 있다)' : ''}</div>
          ))}
          {p.shield?.legendId && <div className="small" style={{ color: 'var(--seal)' }}>{LEGEND[p.shield.legendId].effectText}{p.stage < LEGEND[p.shield.legendId].reqStage ? ` (봉인: ${realmName(LEGEND[p.shield.legendId].reqStage)}부터)` : ''}</div>}
          {p.weapon && p.loadout.attack[0] && !WEAPON_TYPES[p.weapon.kind].fits.includes(ART[p.loadout.attack[0]].family) && !p.weapon.legendId && <div className="small" style={{ color: 'var(--gold)' }}>지금 무공 계열과 맞지 않아 병기 효과가 없다.</div>}
        </div>
        {p.inventory.map((wpn) => (
          <div key={wpn.uid} className="card between">
            <span className="row"><Icon name={wpn.kind === 'shield' ? 'shield' : 'sword'} size={16} />{weaponLabel(wpn)}{wpn.fromSectId ? <span className="muted small"> · {sectName(wpn.fromSectId)} 하사</span> : ''}</span>
            <span className="row">
              <button className="btn sm" onClick={() => tryAct((s) => equip(s, wpn.uid, wpn.kind === 'shield' ? 'shield' : 'weapon'))}>든다</button>
              {!wpn.fromSectId && !wpn.legendId && <button className="btn sm ghost" onClick={() => tryAct((s) => sellWeapon(s, wpn.uid))}>판다</button>}
            </span>
          </div>
        ))}
        <Chip icon="coin" tone="gold">{fmtMoney(p.silver)}</Chip>
      </div>
    </>
  );
}

function Top10() {
  const g = useGame()!;
  const p = g.player;
  return (
    <div className="section">
      <h3>천하십대고수 <Hint label="비무">비무는 정식 겨루기라 계율 위반이 아니다. 지면 중상을 입는다. 순위는 매년 첫 달에 다시 매긴다.</Hint></h3>
      {g.world.top10.map((id, i) => {
        const x = id === PLAYER_ID ? p : g.world.people[id];
        if (!x) return null;
        const a = Math.floor((g.world.day / 30 - x.birthMonth) / 12) + 15;
        return (
          <div key={id} className={`card rank-row ${id === PLAYER_ID ? 'me' : ''}`}>
            <span className={`rank-no r${i + 1}`}>{i + 1}</span>
            <Emblem sectId={x.sectId} size={32} />
            <div className="rank-main">
              <b>{x.name}</b>{(id === PLAYER_ID ? p.nickname : x.alias) && <span className="muted small"> 「{id === PLAYER_ID ? p.nickname : x.alias}」</span>}{id === PLAYER_ID && <span className="muted small"> (나)</span>}
              <div className="chips">
                <Chip icon="fame">{personRealm(x)}</Chip>
                <Chip icon="calendar">{a}세</Chip>
                <Chip icon="trophy">{x.wins}승</Chip>
                {x.weapon?.legendId && <Chip icon="sword" tone="warn">{LEGEND[x.weapon.legendId].name}</Chip>}
              </div>
            </div>
            {id !== PLAYER_ID && <button className="btn sm" disabled={p.fame < duelNeedFame(i)} title={`강호 명성 ${duelNeedFame(i)} 필요`} aria-label={`${x.name}에게 비무첩`} onClick={() => fightThen(`비무: ${x.name}`, x, () => challenge(g, id), false, `이기면 천하십대고수 ${i + 1}위. 지면 석 달 중상`)}><Icon name="swords" size={15} /></button>}
          </div>
        );
      })}
    </div>
  );
}

function Rivals() {
  const g = useGame()!;
  const p = g.player;
  const active = SECTS.filter((s) => !g.world.sects[s.id].destroyed);
  return (
    <div className="section">
      <h3>문파 최강자 <Hint label="천하제일고수">'천하제일고수' 엔딩: 자기 문파와 마교를 포함한 모든 문파의 최강자를 꺾고 생사경 이상. 명성 200 이상이면 비무첩을 보낼 수 있다.</Hint></h3>
      <div className="card" style={{ padding: '8px 12px' }}>
        <div className="between small"><span><Icon name="trophy" size={14} /> 격파</span><b>{p.beatStrongest.length}/{active.length}</b></div>
        <Bar value={p.beatStrongest.length} max={active.length} kind="gold" label="격파한 최강자" />
      </div>
      {active.map((s) => {
        const top = strongestOf(g, s.id);
        const done = p.beatStrongest.includes(s.id);
        return (
          <div key={s.id} className={`card rank-row ${done ? 'done' : ''}`}>
            <Emblem sectId={s.id} size={32} />
            <div className="rank-main"><b>{top ? top.name : '없음'}</b><div className="muted small">{s.name}{top ? ` · ${personRealm(top)}` : ''}</div></div>
            {done ? <Chip icon="check" tone="good">격파</Chip> : top && <button className="btn sm ghost" disabled={p.fame < 200} aria-label={`${top.name}에게 도전`} title="도전" onClick={() => fightThen(`비무: ${top.name}`, top, () => challenge(g, top.id), false, '이기면 그 문파 최강자 격파. 지면 석 달 중상')}><Icon name="swords" size={15} /></button>}
          </div>
        );
      })}
    </div>
  );
}
void Modal;
