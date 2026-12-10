import { useState } from 'react';
import { GRADE_NAMES, WEAPON_TYPES } from '../../data/weapons';
import { REGION, REGIONS } from '../../data/world';
import { EVENT } from '../../core/events';
import {
  ITEMS, buyItem, buyWeapon, healAtDoctor, isInjured, joinCheck, joinSect, learnArt, learnInfo, rejoinStatus, route, shopStock, travel, weaponPrice,
} from '../../core/game';
import { ALIGN_NAMES, MISC_ARTS, SECT, SECTS, curMonthOf, fmtMoney, gradeLabel } from '../uiRules';
import { asset } from '../assets';
import { reaction, repOf, seedOf } from '../../core/dialogue';
import { Emblem } from '../common';
import { fastForward, tryAct, useGame } from '../store';
import type { TabId } from '../Game';

type Sub = 'map' | 'here' | 'shop' | 'sects';

export function WorldTab({ go }: { go: (t: TabId) => void }) {
  const g = useGame()!;
  const [sub, setSub] = useState<Sub>('map');
  return (
    <>
      <div className="subtabs">
        {([['map', '세계 지도'], ['here', '이 지역'], ['shop', '저잣거리'], ['sects', '문파 일람']] as [Sub, string][]).map(([id, n]) => (
          <button key={id} className={sub === id ? 'on' : ''} onClick={() => setSub(id)}>{n}</button>
        ))}
      </div>
      {sub === 'map' && <MapView />}
      {sub === 'here' && <Here go={go} />}
      {sub === 'shop' && <Shop />}
      {sub === 'sects' && <SectList />}
      {g.world.events.length > 0 && (
        <div className="section">
          <h3>진행 중인 강호 대사</h3>
          {g.world.events.map((e) => (
            <div key={e.uid} className="card">
              <div className="title">{EVENT[e.id].name}</div>
              <div className="muted small">{REGION[e.regionId ?? '']?.name ?? ''} · {Math.max(0, e.endMonth - curMonthOf(g))}개월 남음{e.joined ? ' · 참여함' : ''}</div>
            </div>
          ))}
          <button className="btn sm ghost" onClick={() => go('quest')}>참여하러 가기</button>
        </div>
      )}
    </>
  );
}

function MapView() {
  const g = useGame()!;
  const p = g.player;
  const [sel, setSel] = useState<string | null>(null);
  const r = sel ? route(p, p.regionId, sel, curMonthOf(g)) : null;
  const path = new Set(r?.path ?? []);
  const bg = asset('map');
  const eventRegions = new Set(g.world.events.map((e) => e.regionId));
  const travelPath = p.travel ? new Set(p.travel.path) : null;
  return (
    <div className="section">
      <div className="worldmap" style={{ backgroundImage: bg ? `url(${bg})` : undefined }}>
        <svg viewBox="-4 -4 108 108" role="img" aria-label="세계 지도">
          {REGIONS.flatMap((a) => Object.entries(a.links).filter(([b]) => a.id < b).map(([b, d]) => {
            const B = REGION[b];
            const on = path.has(a.id) && path.has(b);
            const tr = travelPath?.has(a.id) && travelPath.has(b);
            return (
              <g key={a.id + b}>
                <line x1={a.x} y1={a.y} x2={B.x} y2={B.y} stroke={on ? 'var(--seal)' : tr ? 'var(--gold)' : 'var(--ink-3)'} strokeWidth={on || tr ? 0.7 : 0.3} strokeDasharray={a.outland || B.outland ? '1 0.8' : undefined} />
                <text x={(a.x + B.x) / 2} y={(a.y + B.y) / 2} fontSize="2.2" fill="var(--ink-3)" textAnchor="middle">{d}</text>
              </g>
            );
          }))}
          {REGIONS.map((x) => {
            const here = x.id === p.regionId;
            return (
              <g key={x.id} className="region-dot" onClick={() => setSel(x.id)} role="button" aria-label={x.name}>
                <circle cx={x.x} cy={x.y} r={here ? 2.6 : 1.8} fill={here ? 'var(--seal)' : sel === x.id ? 'var(--gold)' : x.outland ? 'var(--paper-3)' : 'var(--paper)'} stroke="var(--ink)" strokeWidth="0.4" />
                {eventRegions.has(x.id) && <circle cx={x.x} cy={x.y} r={3.6} fill="none" stroke="var(--seal)" strokeWidth="0.4" strokeDasharray="0.8 0.6" />}
                <text x={x.x} y={x.y - 3}>{x.name}</text>
              </g>
            );
          })}
        </svg>
      </div>
      {sel && (
        <div className="card" style={{ marginTop: 8 }}>
          <div className="between">
            <div>
              <div className="title">{REGION[sel].name}{REGION[sel].outland ? ' (새외)' : ''}</div>
              <div className="muted small">{REGION[sel].feature}</div>
              <div className="small">{REGION[sel].sects.join(' · ') || '알려진 문파 없음'}</div>
              {g.world.wanderingRegion === sel && <div className="small" style={{ color: 'var(--jade)' }}>소요파가 올해 이곳에 머문다는 소문이 있다</div>}
            </div>
            {sel !== p.regionId && r && (
              <button className="btn" disabled={!!p.travel} onClick={() => { if (tryAct((s) => travel(s, sel)) === null) fastForward((s) => !s.player.travel, r.days + 2); setSel(null); }}>
                {r.days}일 여정
              </button>
            )}
          </div>
          {r && r.path.length > 2 && <div className="muted small">경로: {r.path.map((id) => REGION[id].name).join(' → ')}</div>}
        </div>
      )}
      <p className="muted small">말 기준 일수. 경공이 있으면 빨라지고, 장강·대운하·바닷길은 배로 간다. 겨울에는 새외 길이 느려진다.</p>
    </div>
  );
}

function Here({ go }: { go: (t: TabId) => void }) {
  const g = useGame()!;
  const p = g.player;
  const reg = REGION[p.regionId];
  const here = SECTS.filter((s) => reg.sects.includes(s.name) || (s.name === '소요파' && g.world.wanderingRegion === p.regionId) || (s.name === '무명곡' && p.secretFound.includes(s.id)) || (s.name === '천외천' && g.world.top10.includes('player')));
  const rumors = g.world.chronicle.filter((c) => !c.player).slice(0, 6);
  return (
    <>
      <div className="section">
        <h3>{reg.name}</h3>
        <p className="muted">{reg.feature}</p>
      </div>
      <div className="section">
        <h3>길에서 들리는 말</h3>
        {(() => {
          const rep = repOf(p, g.world.top10.includes('player'), curMonthOf(g));
          const seed = seedOf(p.regionId) + curMonthOf(g);
          return (
            <div className="card small">
              <p><span className="muted">양민</span> “{reaction(p, rep, 'civilian', seed)}”</p>
              <p><span className="muted">정파 무인</span> “{reaction(p, rep, 'orthodox', seed >> 2)}”</p>
              <p><span className="muted">사파 무인</span> “{reaction(p, rep, 'evil', seed >> 4)}”</p>
            </div>
          );
        })()}
      </div>
      <div className="section">
        <h3>이곳의 문파</h3>
        {here.map((s) => <SectCard key={s.id} sectId={s.id} go={go} />)}
        {!here.length && <p className="muted">이 지역에는 문파가 없다.</p>}
      </div>
      <div className="section">
        <h3>무관 (잡기)</h3>
        <p className="muted small">문파 밖에서 누구나 배울 수 있는 무공. 파문당해도 몰수되지 않는다.</p>
        {MISC_ARTS.map((a) => {
          const info = learnInfo(g, a.id);
          const known = p.arts.some((k) => k.artId === a.id);
          return (
            <div key={a.id} className="card between">
              <div><b>{a.name}</b> <span className="muted small">{gradeLabel(a)} · {a.desc}</span></div>
              {known ? <span className="muted small">익힘</span> : <button className="btn sm" disabled={!info.ok} title={info.reason} onClick={() => tryAct((s) => learnArt(s, a.id))}>은자 {info.cost}냥</button>}
            </div>
          );
        })}
      </div>
      <div className="section">
        <h3>소문</h3>
        {rumors.map((c, i) => <p key={i} className="small">· {c.text}</p>)}
      </div>
    </>
  );
}

export function SectCard({ sectId, go }: { sectId: string; go?: (t: TabId) => void }) {
  const g = useGame()!;
  const s = SECT[sectId];
  const st = g.world.sects[sectId];
  const leader = st.leaderId && st.leaderId !== 'player' ? g.world.people[st.leaderId] : null;
  const check = joinCheck(g, sectId);
  const member = g.player.membership?.sectId === sectId;
  const rj = rejoinStatus(g, sectId);
  return (
    <div className="card">
      <div className="row" style={{ alignItems: 'flex-start' }}>
        <Emblem sectId={sectId} />
        <div style={{ flex: 1 }}>
          <div className="between"><span className="title">{s.name}</span><span className="pill small">{ALIGN_NAMES[s.align]}</span></div>
          <div className="small">{s.intro || s.desc}</div>
          <div className="muted small">{s.fits && `어울리는 플레이: ${s.fits}`}</div>
          <div className="muted small">장문인: {st.leaderId === 'player' ? '그대' : leader ? `${leader.name}` : '공석'}{st.destroyed ? ' · 봉문' : ''}{s.title ? ` · 칭호 「${s.title}」` : ''}</div>
        </div>
      </div>
      {!member && !st.destroyed && (
        <div className="row" style={{ marginTop: 6 }}>
          <button className="btn sm seal" disabled={!check.ok} onClick={() => tryAct((x) => joinSect(x, sectId))}>입문</button>
          {!check.ok && <span className="muted small">{check.reason}</span>}
          {rj?.possible && go && <button className="btn sm ghost" onClick={() => go('char')}>재가입 ({rj.merit}/{rj.need})</button>}
        </div>
      )}
      {member && <div className="small" style={{ color: 'var(--jade)', marginTop: 4 }}>소속 문파</div>}
    </div>
  );
}

function Shop() {
  const g = useGame()!;
  const p = g.player;
  const stock = shopStock(g, p.regionId);
  const [kind, setKind] = useState<string>('all');
  const myFamilies = new Set(p.arts.map((k) => k.artId));
  void myFamilies;
  return (
    <>
      <div className="section">
        <h3>의원</h3>
        <div className="card between">
          <span>{isInjured(g) ? `부상이 ${(p.injuryUntil ?? 0) - curMonthOf(g)}개월 남았다` : '다친 데가 없다'}</span>
          <button className="btn sm" disabled={!isInjured(g)} onClick={() => tryAct(healAtDoctor, '치료를 받았다')}>치료 (월 15냥)</button>
        </div>
      </div>
      <div className="section">
        <h3>약방·잡화</h3>
        {Object.entries(ITEMS).filter(([, it]) => it.price > 0).map(([id, it]) => (
          <div key={id} className="card between">
            <div><b>{it.name}</b> <span className="muted small">{it.desc}</span></div>
            <button className="btn sm" disabled={p.silver < it.price} onClick={() => tryAct((s) => buyItem(s, id), `${it.name}을(를) 샀다`)}>{fmtMoney(it.price)}</button>
          </div>
        ))}
      </div>
      <div className="section">
        <h3>대장간</h3>
        <div className="row" style={{ marginBottom: 6 }}>
          <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="병기 종류">
            <option value="all">모든 병기</option>
            {Object.values(WEAPON_TYPES).map((w) => <option key={w.kind} value={w.kind}>{w.name}</option>)}
          </select>
          <span className="muted small">가진 돈 {fmtMoney(p.silver)}</span>
        </div>
        {stock.filter((w) => kind === 'all' || w.kind === kind).map((w, i) => {
          const t = WEAPON_TYPES[w.kind];
          const price = weaponPrice(w);
          return (
            <div key={i} className="card between">
              <div>
                <b>{GRADE_NAMES[w.grade]} {t.name}</b>
                <div className="muted small">{t.desc} · 맞는 무공: {t.fits.length ? t.fits.map((f) => ({ sword: '검법', blade: '도법', spear: '창·봉', fist: '권각', palm: '장·지', hidden: '암기', craft: '기예', formation: '진법' } as Record<string, string>)[f] ?? f).join('·') : '보조'}{t.twoHanded ? ' · 양손' : ''}</div>
              </div>
              <button className="btn sm" disabled={p.silver < price} onClick={() => tryAct((s) => buyWeapon(s, w.kind, w.grade))}>{fmtMoney(price)}</button>
            </div>
          );
        })}
      </div>
    </>
  );
}

function SectList() {
  const g = useGame()!;
  const [f, setF] = useState<string>('all');
  const groups = ['all', 'orthodox', 'unorthodox', 'demonic', 'neutral', 'outland', 'imperial'];
  return (
    <div className="section">
      <div className="seg" style={{ marginBottom: 8 }}>
        {groups.map((x) => <button key={x} className={f === x ? 'on' : ''} onClick={() => setF(x)}>{x === 'all' ? '전체' : ALIGN_NAMES[x as keyof typeof ALIGN_NAMES]}</button>)}
      </div>
      {SECTS.filter((s) => f === 'all' || s.align === f).map((s) => {
        const st = g.world.sects[s.id];
        return (
          <div key={s.id} className="card row">
            <Emblem sectId={s.id} size={36} />
            <div style={{ flex: 1 }}>
              <div className="between"><b>{s.name}</b><span className="muted small">{st.regionId ? REGION[st.regionId].name : '위치 불명'}{st.destroyed ? ' · 봉문' : ''}</span></div>
              <div className="muted small">{s.desc}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
