import { useState, type ReactNode } from 'react';
import { GRADE_NAMES, WEAPON_TYPES } from '../../data/weapons';
import { REGION, REGIONS } from '../../data/world';
import { EVENT } from '../../core/events';
import {
  ITEMS, buyItem, buyWeapon, healAtDoctor, isInjured, joinCheck, joinSect, learnArt, learnInfo, rejoinStatus, route, shopStock, travel, weaponPrice,
} from '../../core/game';
import { ALIGN_NAMES, MISC_ARTS, SECT, SECTS, curMonthOf, fmtMoney, gradeLabel } from '../uiRules';
import { asset } from '../assets';
import { reaction, repOf, seedOf } from '../../core/dialogue';
import { Emblem, Hint } from '../common';
import { Chip, FAMILY_ICON, Icon } from '../Icon';
import './WorldTab.css';
import { act, fastForward, showResult, skipBusy, toast, tryAct, useGame } from '../store';
import { LEISURE, leisure, leisurePenalty, type LeisureId } from '../../core/leisure';
import type { TabId } from '../Game';

type Sub = 'map' | 'here' | 'shop' | 'sects';

export function WorldTab({ go }: { go: (t: TabId) => void }) {
  const g = useGame()!;
  const [sub, setSub] = useState<Sub>('map');
  const events = g.world.events.length > 0 && (
    <div className="section">
      <h3>진행 중인 강호 대사</h3>
      {g.world.events.map((e) => (
        <div key={e.uid} className="card wt-item">
          <span className="icon-badge"><Icon name="swords" /></span>
          <div className="wt-main">
            <div className="title">{EVENT[e.id].name}</div>
            <div className="wt-chips">
              {e.regionId && <Chip icon="pin">{REGION[e.regionId]?.name}</Chip>}
              <Chip icon="clock">{Math.max(0, e.endMonth - curMonthOf(g))}개월</Chip>
              {e.joined && <Chip icon="check" tone="good">참여</Chip>}
            </div>
          </div>
        </div>
      ))}
      <button className="btn sm ghost" onClick={() => go('quest')}><Icon name="scroll" size={15} /> 의뢰판에서 참여</button>
    </div>
  );
  return (
    <>
      <div className="subtabs">
        {([['map', '지도', 'map'], ['here', '이 지역', 'pin'], ['shop', '저잣거리', 'shop'], ['sects', '문파', 'sect']] as [Sub, string, string][]).map(([id, n, ic]) => (
          <button key={id} className={sub === id ? 'on' : ''} onClick={() => setSub(id)}><Icon name={ic} size={15} /> {n}</button>
        ))}
      </div>
      {sub === 'map' && <MapView aside={events} />}
      {sub === 'here' && <Here go={go} />}
      {sub === 'shop' && <Shop />}
      {sub === 'sects' && <SectList />}
      {sub !== 'map' && events}
    </>
  );
}

/** 지도 + 지역 상세. 좁은 화면은 위아래로 쌓고, 넓은 화면(960px+)은 지도 옆에 상세 열을 둔다 */
function MapView({ aside }: { aside?: ReactNode }) {
  const g = useGame()!;
  const p = g.player;
  const [sel, setSel] = useState<string | null>(null);
  // 아무 곳도 고르지 않았을 때 넓은 화면의 상세 열에는 현재 위치를 보여 준다 (좁은 화면에서는 숨김)
  const shown = sel ?? p.regionId;
  const r = sel ? route(p, p.regionId, sel, curMonthOf(g)) : null;
  const path = new Set(r?.path ?? []);
  const bg = asset('map');
  const eventRegions = new Set(g.world.events.map((e) => e.regionId));
  const travelPath = p.travel ? new Set(p.travel.path) : null;
  return (
    <div className="section map-layout">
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
      <aside className="map-side" aria-label="지역 상세">
        <div className={`card wt-item map-detail${sel ? '' : ' idle'}`}>
          <span className="icon-badge"><Icon name="pin" /></span>
          <div className="wt-main">
            <div className="wt-head">
              <span className="title">{REGION[shown].name}</span>
              {REGION[shown].outland && <Chip icon="mountain">새외</Chip>}
              {shown === p.regionId && <Chip icon="user" tone="good">현재 위치</Chip>}
              <Hint label="지역 설명">{REGION[shown].feature}</Hint>
            </div>
            <div className="wt-chips">
              {REGION[shown].sects.length ? REGION[shown].sects.map((n) => <Chip key={n} icon="sect">{n}</Chip>) : <span className="muted small">문파 없음</span>}
              {g.world.wanderingRegion === shown && <Chip icon="eye" tone="good">소요파 소문</Chip>}
            </div>
            <p className="small map-feature">{REGION[shown].feature}</p>
            {r && r.path.length > 2 && <div className="wt-path small">{r.path.map((id, i) => <span key={id}>{i > 0 && <Icon name="arrow" size={12} />}{REGION[id].name}</span>)}</div>}
            {sel && sel !== p.regionId && r && (
              <button className="btn seal block" style={{ marginTop: 6 }} disabled={!!p.travel} onClick={() => { if (tryAct((s) => travel(s, sel)) === null) fastForward((s) => !s.player.travel, r.days + 2); setSel(null); }}>
                <Icon name="travel" size={16} /> 떠나기 · {r.days}일
              </button>
            )}
          </div>
        </div>
        {aside}
      </aside>
      <div className="wt-head muted small map-hint">지명을 눌러 이동<Hint label="이동 규칙">선 위 숫자는 말 기준 일수. 경공이 있으면 빨라지고, 장강·대운하·바닷길은 배로 간다. 겨울에는 새외 길이 느려진다.</Hint></div>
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
        <h3><Icon name="pin" /> {reg.name}<Hint label="지역 설명">{reg.feature}</Hint></h3>
      </div>
      <div className="section">
        <h3>길에서 들리는 말</h3>
        {(() => {
          const rep = repOf(p, g.world.top10.includes('player'), curMonthOf(g));
          const seed = seedOf(p.regionId) + curMonthOf(g);
          return (
            <div className="card small">
              {([['people', '양민', reaction(p, rep, 'civilian', seed, p.regionId)], ['shield', '정파', reaction(p, rep, 'orthodox', seed >> 2)], ['skull', '사파', reaction(p, rep, 'evil', seed >> 4)]] as const).map(([ic, who, line]) => (
                <div key={who} className="wt-say"><Chip icon={ic}>{who}</Chip><span>“{line}”</span></div>
              ))}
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
        <h3>무관 (잡기)<Hint>문파 밖에서 누구나 배울 수 있는 무공. 파문당해도 몰수되지 않는다.</Hint></h3>
        {MISC_ARTS.map((a) => {
          const info = learnInfo(g, a.id);
          const known = p.arts.some((k) => k.artId === a.id);
          return (
            <div key={a.id} className="card wt-item">
              <span className="icon-badge"><Icon name={FAMILY_ICON[a.family] ?? 'book'} /></span>
              <div className="wt-main">
                <div className="wt-head"><b>{a.name}</b><span className="muted small">{gradeLabel(a)}</span><Hint label="무공 설명">{a.desc}</Hint></div>
              </div>
              {known ? <Chip icon="check" tone="good">익힘</Chip> : <button className="btn sm" disabled={!info.ok} title={info.reason} onClick={() => tryAct((s) => learnArt(s, a.id))}><Icon name="coin" size={14} /> {info.cost}냥</button>}
            </div>
          );
        })}
      </div>
      <div className="section">
        <h3><Icon name="people" /> 놀기<Hint label="놀기 설명">돈과 시간을 쓰고 소문을 듣는다. 운이 좋으면 숨은 사건이 의뢰판에 붙는다(안 붙을 수도 있다). 불가 문파는 술·도박·기루를, 도가·정파·황실은 도박·기루를 꺼려 문파 명성과 강호 명성이 깎인다.</Hint></h3>
        <div className="tiles">
          {(Object.keys(LEISURE) as LeisureId[]).map((id) => {
            const L = LEISURE[id], pen = leisurePenalty(g, id);
            return (
              <button key={id} className="tile" title={L.desc} disabled={p.silver < L.cost} onClick={() => {
                const r = act((s) => leisure(s, id));
                if (typeof r === 'string') { toast(r, 'warn'); return; }
                showResult(L.name, r.text, r.good ? 'good' : undefined); skipBusy();
              }}>
                <Icon name={L.icon} size={22} />
                <b>{L.name}</b>
                <span className="sub">{L.cost}냥 · {L.days}일</span>
                {pen && <span className="sub" style={{ color: 'var(--seal)' }}>문파 명성 −{pen.sectFame}</span>}
              </button>
            );
          })}
        </div>
      </div>
      <div className="section">
        <h3>소문</h3>
        {rumors.map((c, i) => <div key={i} className="wt-say small"><Icon name="scroll" size={14} /><span>{c.text}</span></div>)}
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
      <div className="wt-item" style={{ alignItems: 'flex-start' }}>
        <Emblem sectId={sectId} />
        <div className="wt-main">
          <div className="wt-head"><span className="title">{s.name}</span><Hint label="문파 소개">{s.intro || s.desc}{s.fits && <><br />어울리는 플레이: {s.fits}</>}</Hint></div>
          <div className="wt-chips">
            <Chip icon="sect">{ALIGN_NAMES[s.align]}</Chip>
            <Chip icon="crown">{st.leaderId === 'player' ? '그대' : leader ? leader.name : '공석'}</Chip>
            {s.title && <Chip icon="fame" tone="gold">{s.title}</Chip>}
            {st.destroyed && <Chip icon="lock" tone="warn">봉문</Chip>}
          </div>
        </div>
      </div>
      {!member && !st.destroyed && (
        <div className="row" style={{ marginTop: 6 }}>
          <button className="btn sm seal" disabled={!check.ok} onClick={() => tryAct((x) => joinSect(x, sectId))}>입문</button>
          {!check.ok && <span className="muted small"><Icon name="lock" size={13} /> {check.reason}</span>}
          {rj?.possible && go && <button className="btn sm ghost" onClick={() => go('char')}>재가입 ({rj.merit}/{rj.need})</button>}
        </div>
      )}
      {member && <div style={{ marginTop: 6 }}><Chip icon="check" tone="good">소속 문파</Chip></div>}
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
        <div className="card wt-item">
          <span className="icon-badge"><Icon name="heal" /></span>
          <div className="wt-main">{isInjured(g) ? <Chip icon="injury" tone="warn">부상 {(p.injuryUntil ?? 0) - curMonthOf(g)}개월</Chip> : <Chip icon="check" tone="good">멀쩡함</Chip>}</div>
          <button className="btn sm" disabled={!isInjured(g)} onClick={() => tryAct(healAtDoctor, '치료를 받았다')}>치료 <Icon name="coin" size={14} /> 월 15냥</button>
        </div>
      </div>
      <div className="section">
        <h3>약방·잡화</h3>
        {Object.entries(ITEMS).filter(([, it]) => it.price > 0).map(([id, it]) => (
          <div key={id} className="card wt-item">
            <span className="icon-badge"><Icon name="bag" /></span>
            <div className="wt-main"><div className="wt-head"><b>{it.name}</b><Hint label="효과">{it.desc}</Hint></div></div>
            <button className="btn sm" disabled={p.silver < it.price} onClick={() => tryAct((s) => buyItem(s, id), `${it.name}을(를) 샀다`)}><Icon name="coin" size={14} /> {fmtMoney(it.price)}</button>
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
          <Chip icon="coin" tone="gold">{fmtMoney(p.silver)}</Chip>
        </div>
        {stock.filter((w) => kind === 'all' || w.kind === kind).map((w, i) => {
          const t = WEAPON_TYPES[w.kind];
          const price = weaponPrice(w);
          return (
            <div key={i} className="card wt-item">
              <span className="icon-badge"><Icon name={FAMILY_ICON[t.fits[0]] ?? 'shield'} /></span>
              <div className="wt-main">
                <div className="wt-head"><b>{GRADE_NAMES[w.grade]} {t.name}</b><Hint label="병기 설명">{t.desc}</Hint></div>
                <div className="wt-chips">
                  {t.fits.length ? t.fits.map((f) => <span key={f} className="wt-fit"><Icon name={FAMILY_ICON[f] ?? 'info'} size={14} />{({ sword: '검법', blade: '도법', spear: '창·봉', fist: '권각', palm: '장·지', hidden: '암기', craft: '기예', formation: '진법' } as Record<string, string>)[f] ?? f}</span>) : <span className="muted small">보조</span>}
                  {t.twoHanded && <Chip icon="swords">양손</Chip>}
                </div>
              </div>
              <button className="btn sm" disabled={p.silver < price} onClick={() => tryAct((s) => buyWeapon(s, w.kind, w.grade))}><Icon name="coin" size={14} /> {fmtMoney(price)}</button>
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
          <div key={s.id} className="card wt-item">
            <Emblem sectId={s.id} size={36} />
            <div className="wt-main">
              <div className="wt-head"><b>{s.name}</b><Hint label="문파 소개">{s.desc}</Hint></div>
              <div className="wt-chips">
                <Chip icon="pin">{st.regionId ? REGION[st.regionId].name : '위치 불명'}</Chip>
                {st.destroyed && <Chip icon="lock" tone="warn">봉문</Chip>}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
