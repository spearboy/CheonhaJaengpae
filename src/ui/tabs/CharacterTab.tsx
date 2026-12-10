import { useState } from 'react';
import { WEAPON_TYPES, LEGEND } from '../../data/weapons';
import { STAGE_NAMES, TAG_NAMES, codeOf, nextThreshold } from '../../core/discipline';
import { ENDINGS } from '../../core/endings';
import {
  CONSTITUTIONS, ORIGINS, PLAYER_ID, age, challenge, challengeLeader, conquer, duelNeedFame, equip, rejoinStatus, sellWeapon, startRejoin, strongestOf, withPreset,
  type FightOutcome,
} from '../../core/game';
import { becomeDisciple, learnFromMaster } from '../../core/meta';
import type { CondDo, CondWhen, Person, Tag } from '../../core/types';
import {
  ALIGN_NAMES, ART, BODY, GENDER_NAMES, SECT, SECTS, SPECIAL_NAMES, STAT_NAMES, agingCoef, effectiveLifespan, fmtMoney, gradeLabel, realmName,
} from '../uiRules';
import { Emblem, Modal, artName, personRealm, sectName, weaponLabel } from '../common';
import { act, openBattle, refresh, showResult, skipBusy, toast, tryAct, useGame } from '../store';

type Sub = 'me' | 'sect' | 'top' | 'gear' | 'rivals';

export function CharacterTab() {
  const [sub, setSub] = useState<Sub>('me');
  return (
    <>
      <div className="subtabs">
        {([['me', '내 캐릭터'], ['sect', '문파·계율'], ['gear', '장비·무공 배치'], ['top', '천하십대고수'], ['rivals', '최강자 도전']] as [Sub, string][]).map(([id, n]) => (
          <button key={id} className={sub === id ? 'on' : ''} onClick={() => setSub(id)}>{n}</button>
        ))}
      </div>
      {sub === 'me' && <Me />}
      {sub === 'sect' && <SectView />}
      {sub === 'gear' && <Gear />}
      {sub === 'top' && <Top10 />}
      {sub === 'rivals' && <Rivals />}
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
  const con = CONSTITUTIONS.find((c) => c.id === p.constitution);
  return (
    <>
      <div className="section">
        <h3>{p.name}{p.mainTitle ? ` · ${p.mainTitle}` : ''}</h3>
        <table className="stats"><tbody>
          <tr><th>나이</th><td>{a}세{p.peakLock ? ` (몸은 ${p.peakLock}세에 멈춤)` : ''}</td><th>수명</th><td>{life === Infinity ? '끝이 없다' : `${life}세 무렵`}</td></tr>
          <tr><th>경지</th><td>{personRealm(p)}</td><th>재능</th><td>{p.talent}</td></tr>
          <tr><th>출신</th><td>{ORIGINS[p.origin].name} · {GENDER_NAMES[p.gender]}</td><th>체질</th><td title={con?.desc}>{con?.name}</td></tr>
          <tr><th>정/사</th><td>{Math.round(p.alignment)}</td><th>강호 명성</th><td>{p.fame}</td></tr>
          <tr><th>별호</th><td>{p.nickname ?? '없음'}</td><th>전적</th><td>{p.wins}승 {p.losses}패</td></tr>
          <tr><th>노화</th><td colSpan={3}>{p.peakLock ? '등선하여 늙지 않는다' : a < start ? `${start}세부터 몸 능력치가 줄기 시작한다` : `해마다 체력·근력·민첩 −${(rate * 100).toFixed(2)}% (경지 계수 ${agingCoef(p.stage)})`}</td></tr>
        </tbody></table>
      </div>
      <div className="section">
        <h3>능력치</h3>
        <table className="stats"><tbody>
          {(['con', 'str', 'agi', 'int', 'qi', 'luck'] as const).map((k) => <tr key={k}><th>{STAT_NAMES[k]}{BODY.includes(k) ? ' (노화)' : ''}</th><td className="num">{Math.round(p.stats[k])}</td></tr>)}
        </tbody></table>
        <table className="stats" style={{ marginTop: 8 }}><tbody>
          {(Object.keys(SPECIAL_NAMES) as (keyof typeof SPECIAL_NAMES)[]).map((k) => <tr key={k}><th>{SPECIAL_NAMES[k]}</th><td className="num">{Math.round(p.special[k])}</td><td className="muted small">{{ sense: '치명타 확률·명중', intuition: '치명타 피해', aura: '회피', alert: '받는 치명타 확률 감소', bone: '받는 치명타 피해 감소' }[k]}</td></tr>)}
        </tbody></table>
      </div>
      <div className="section">
        <h3>칭호</h3>
        {p.titles.length ? (
          <div className="row">{p.titles.map((t) => <button key={t} className={`btn sm ${p.mainTitle === t ? 'seal' : 'ghost'}`} onClick={() => { p.mainTitle = t; refresh(); }}>{t}</button>)}</div>
        ) : <p className="muted">아직 칭호가 없다.</p>}
        <p className="muted small">대표 칭호 하나만 내건다. 업적 칭호는 대표로 걸었을 때만 능력이 조금 오른다.</p>
      </div>
      {p.endings.length > 0 && (
        <div className="section">
          <h3>이룬 엔딩</h3>
          {p.endings.map((e) => <div key={e} className="card"><b>{ENDINGS[e].name}</b> <span className="muted small">{ENDINGS[e].text}</span></div>)}
        </div>
      )}
    </>
  );
}

function fightThen(title: string, enemy: Person, run: () => FightOutcome | string, lethal = false) {
  openBattle({
    enemy, title, lethal,
    onDone: (r) => {
      const out = act(() => withPreset(r, run));
      if (typeof out === 'string') toast(out, 'warn');
      else { showResult(title, [out.text], out.won ? 'good' : 'bad'); skipBusy(); }
    },
  });
}

function SectView() {
  const g = useGame()!;
  const p = g.player;
  const m = p.membership;
  const w = g.world;
  return (
    <>
      {m ? (
        <div className="section">
          <h3>{SECT[m.sectId].name}</h3>
          <div className="card row">
            <Emblem sectId={m.sectId} />
            <div>
              <div>{['제자', '핵심 제자', '장로급', '장문인'][m.rank]} · 문파 명성 {m.sectFame}/1000</div>
              <div className="muted small">{SECT[m.sectId].desc} · {ALIGN_NAMES[SECT[m.sectId].align]}</div>
              <div className="muted small">다음 문파 임무: {Math.max(0, m.missionMonth - Math.floor(w.day / 30))}개월 뒤 · 연속 거절 {m.missionRefused}</div>
            </div>
          </div>
          <Discipline />
          <div className="row" style={{ marginTop: 6 }}>
            {['unorthodox', 'demonic', 'outland'].includes(SECT[m.sectId].align) && m.rank < 3 && (() => {
              const lid = w.sects[m.sectId].leaderId;
              const leader = lid && lid !== PLAYER_ID ? w.people[lid] : null;
              return <button className="btn sm seal" disabled={m.sectFame < 600 || !leader} onClick={() => leader && fightThen('장문인 도전', leader, () => challengeLeader(g))}>장문인 자리에 도전 (명성 600)</button>;
            })()}
          </div>
        </div>
      ) : <div className="section"><h3>무소속</h3><p className="muted">강호 탭에서 그 지역 문파에 입문할 수 있다.</p></div>}

      {m?.rank === 3 && (
        <div className="section">
          <h3>복속 (천하통일)</h3>
          <p className="muted small">다른 문파의 장문인을 꺾으면 그 문파가 휘하에 든다. 세력 확장으로 기록되고 강호의 긴장이 오른다.</p>
          {SECTS.filter((s) => s.id !== m.sectId && !w.sects[s.id].destroyed).map((s) => {
            const st = w.sects[s.id];
            const leader = st.leaderId && st.leaderId !== PLAYER_ID ? w.people[st.leaderId] : strongestOf(g, s.id);
            return (
              <div key={s.id} className="card between">
                <span>{s.name} <span className="muted small">{leader ? `${leader.name} · ${personRealm(leader)}` : '주인 없음'}</span></span>
                {st.vassalOf === PLAYER_ID ? <span className="pill good">휘하</span> : <button className="btn sm" onClick={() => leader ? fightThen(`${s.name} 복속`, leader, () => conquer(g, s.id)) : tryAct((x) => { const r = conquer(x, s.id); return typeof r === 'string' ? r : null; })}>복속</button>}
              </div>
            );
          })}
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
      <div className="small"><b>장려</b>: {code.encouraged.map((t) => TAG_NAMES[t]).join(', ')}</div>
      <table className="stats" style={{ marginTop: 6 }}>
        <thead><tr><th>금지 행동</th><th>누적</th><th>경고/근신/파문/즉시</th><th>다음</th></tr></thead>
        <tbody>
          {(Object.entries(code.forbidden) as [Tag, (number | null)[]][]).map(([t, th]) => {
            const c = m.tags[t] ?? 0;
            const nt = nextThreshold(th as never, c);
            return (
              <tr key={t}>
                <td>{TAG_NAMES[t]}</td><td className="num">{c}</td><td className="small">{th.map((x) => x ?? '-').join(' / ')}</td>
                <td className="small" style={{ color: nt && nt.remain <= 1 ? 'var(--seal)' : undefined }}>{nt ? `${nt.label}까지 ${nt.remain}` : '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="muted small">현재 상태: {STAGE_NAMES[m.warnings] || '무사'}. 구휼·협행·중재 같은 공덕이 누적 수치를 조금씩 덜어 준다 (즉시 파문 기준은 지울 수 없다).</div>
    </div>
  );
}

const WHEN: [CondWhen, string][] = [['hp30', '생명력 30% 이하'], ['hp50', '생명력 50% 이하'], ['foeHp30', '상대 생명력 30% 이하'], ['start', '항상']];
const DO: [CondDo, string][] = [['recover', '운기조식 (회복)'], ['guard', '방어'], ['slot2', '두 번째 공격 무공'], ['allout', '전력 공격']];

function Gear() {
  const g = useGame()!;
  const p = g.player;
  const attackArts = p.arts.filter((k) => ART[k.artId] && !['mind', 'movement'].includes(ART[k.artId].family));
  const minds = p.arts.filter((k) => ART[k.artId]?.family === 'mind');
  const moves = p.arts.filter((k) => ART[k.artId]?.family === 'movement');
  const setSlot = (fn: () => void) => { fn(); refresh(); };
  const opt = (list: typeof p.arts) => list.map((k) => <option key={k.artId} value={k.artId}>{artName(k.artId)}</option>);
  return (
    <>
      <div className="section">
        <h3>무공 슬롯</h3>
        <div className="stack">
          {[0, 1].map((i) => (
            <label key={i} className="between">공격 {i + 1}
              <select value={p.loadout.attack[i] ?? ''} onChange={(e) => setSlot(() => { p.loadout.attack[i] = e.target.value || null; })}>
                <option value="">비움</option>{opt(attackArts)}
              </select>
            </label>
          ))}
          <label className="between">방어·경공<select value={p.loadout.move ?? ''} onChange={(e) => setSlot(() => { p.loadout.move = e.target.value || null; })}><option value="">비움</option>{opt(moves)}</select></label>
          <label className="between">심법<select value={p.loadout.mind ?? ''} onChange={(e) => setSlot(() => { p.loadout.mind = e.target.value || null; })}><option value="">비움</option>{opt(minds)}</select></label>
        </div>
      </div>
      <div className="section">
        <h3>조건 명령 (자동 전투, 위에서부터 먼저 맞는 것 하나)</h3>
        {[0, 1, 2].map((i) => {
          const c = p.loadout.conds[i];
          return (
            <div key={i} className="row" style={{ marginBottom: 4 }}>
              <select value={c?.when ?? ''} onChange={(e) => setSlot(() => { if (!e.target.value) p.loadout.conds.splice(i, 1); else p.loadout.conds[i] = { when: e.target.value as CondWhen, act: c?.act ?? 'recover' }; })}>
                <option value="">없음</option>{WHEN.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
              </select>
              {c && <select value={c.act} onChange={(e) => setSlot(() => { c.act = e.target.value as CondDo; })}>{DO.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select>}
            </div>
          );
        })}
      </div>
      <div className="section">
        <h3>병기</h3>
        <div className="card">
          <div className="between"><span>주 병기: <b>{weaponLabel(p.weapon)}</b></span>{p.weapon && <button className="btn sm ghost" onClick={() => tryAct((s) => equip(s, null, 'weapon'))}>내려놓기</button>}</div>
          <div className="between"><span>방패: <b>{weaponLabel(p.shield)}</b></span>{p.shield && <button className="btn sm ghost" onClick={() => tryAct((s) => equip(s, null, 'shield'))}>내려놓기</button>}</div>
          {p.weapon?.legendId && <div className="small" style={{ color: 'var(--seal)' }}>{LEGEND[p.weapon.legendId].effectText}{p.stage < LEGEND[p.weapon.legendId].reqStage ? ` (봉인: ${realmName(LEGEND[p.weapon.legendId].reqStage)}부터)` : ''}</div>}
          {p.weapon && p.loadout.attack[0] && !WEAPON_TYPES[p.weapon.kind].fits.includes(ART[p.loadout.attack[0]].family) && !p.weapon.legendId && <div className="small" style={{ color: 'var(--gold)' }}>지금 무공 계열과 맞지 않아 병기 효과가 없다.</div>}
        </div>
        {p.inventory.map((wpn) => (
          <div key={wpn.uid} className="card between">
            <span>{weaponLabel(wpn)}{wpn.fromSectId ? <span className="muted small"> · {sectName(wpn.fromSectId)} 하사</span> : ''}</span>
            <span className="row">
              <button className="btn sm" onClick={() => tryAct((s) => equip(s, wpn.uid, wpn.kind === 'shield' ? 'shield' : 'weapon'))}>든다</button>
              {!wpn.fromSectId && !wpn.legendId && <button className="btn sm ghost" onClick={() => tryAct((s) => sellWeapon(s, wpn.uid))}>판다</button>}
            </span>
          </div>
        ))}
        <p className="muted small">가진 돈 {fmtMoney(p.silver)}</p>
      </div>
    </>
  );
}

function Top10() {
  const g = useGame()!;
  const p = g.player;
  return (
    <div className="section">
      <h3>천하십대고수</h3>
      {g.world.top10.map((id, i) => {
        const x = id === PLAYER_ID ? p : g.world.people[id];
        if (!x) return null;
        const a = Math.floor((g.world.day / 30 - x.birthMonth) / 12) + 15;
        return (
          <div key={id} className="card between">
            <div className="row">
              <span className="brush" style={{ fontSize: '1.4rem', width: 28 }}>{i + 1}</span>
              <div>
                <b>{x.name}</b>{id === PLAYER_ID && ' (나)'} <span className="muted small">{sectName(x.sectId)} · {personRealm(x)} · {a}세 · {x.wins}승</span>
                {x.weapon?.legendId && <div className="small" style={{ color: 'var(--seal)' }}>{LEGEND[x.weapon.legendId].name}</div>}
              </div>
            </div>
            {id !== PLAYER_ID && <button className="btn sm" disabled={p.fame < duelNeedFame(i)} title={`강호 명성 ${duelNeedFame(i)} 필요`} onClick={() => fightThen(`비무: ${x.name}`, x, () => challenge(g, id))}>비무첩</button>}
          </div>
        );
      })}
      <p className="muted small">비무는 정식 겨루기라 계율 위반이 아니다. 지면 중상을 입는다. 순위는 매년 첫 달에 다시 매긴다.</p>
    </div>
  );
}

function Rivals() {
  const g = useGame()!;
  const p = g.player;
  const active = SECTS.filter((s) => !g.world.sects[s.id].destroyed);
  return (
    <div className="section">
      <h3>문파 최강자 ({p.beatStrongest.length}/{active.length})</h3>
      <p className="muted small">'천하제일고수' 엔딩: 자기 문파와 마교를 포함한 모든 문파의 최강자를 꺾고 생사경 이상. 명성 200 이상이면 비무첩을 보낼 수 있다.</p>
      {active.map((s) => {
        const top = strongestOf(g, s.id);
        const done = p.beatStrongest.includes(s.id);
        return (
          <div key={s.id} className="card between">
            <span>{s.name} <span className="muted small">{top ? `${top.name} · ${personRealm(top)}` : '없음'}</span></span>
            {done ? <span className="pill good">격파</span> : top && <button className="btn sm ghost" disabled={p.fame < 200} onClick={() => fightThen(`비무: ${top.name}`, top, () => challenge(g, top.id))}>도전</button>}
          </div>
        );
      })}
    </div>
  );
}
void Modal;
