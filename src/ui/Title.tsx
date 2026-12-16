// 타이틀: 슬롯 선택, 새 인물 만들기, 후속 세계
import { useEffect, useRef, useState } from 'react';
import { REGION } from '../data/world';
import { constitutionView } from '../core/constitution';
import { ORIGINS, joinSect, rollConstitution } from '../core/game';
import { SEQUEL_YEARS, deleteSlot, hallList, importSaveText, loadGame, newGame, newSequel, realmUnified, saveGame, sequelSectState, slotList, type HallEntry, type SlotMeta } from '../core/meta';
import { Rng } from '../core/rng';
import type { GameState, Player } from '../core/types';
import { sectRegion } from '../core/worldgen';
import { ALIGN_NAMES, SECTS, realmName } from './uiRules';
import { asset } from './assets';
import { Emblem, Hint } from './common';
import { Chip, Icon } from './Icon';
import './Title.css';
import { saveErrorText, saveNow, setGame, toast } from './store';
import { ENDINGS } from '../core/endings';
import { ask, askChoice } from './dialog';
import { CloudPanel } from './CloudPanel';
import { cloud, flushCloud, syncNow, useCloud } from '../cloud/cloud';
import type { Conflict } from '../cloud/sync';

const whenText = (ms: number) => ms ? new Date(ms).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' }) : '시각 모름';
function conflictSide(c: Conflict, side: 'local' | 'remote') {
  const s = side === 'local' ? c.local : c.remote;
  const at = whenText(side === 'local' ? c.localAt : c.remoteAt);
  if (!s) return `(지움) · ${at}`;
  if (c.key === 'cj-hall') return `기록 ${s.count ?? 0}개 · ${at} 저장`;
  const min = Math.round((s.playMs ?? 0) / 60_000);
  const hours = s.playMs === undefined ? '' : ` · 플레이 ${min < 60 ? `${min}분` : `${Math.floor(min / 60)}시간 ${min % 60}분`}`;
  return `${s.name ?? '?'} · ${s.stage !== undefined ? realmName(s.stage) : '?'} · ${s.age ?? '?'}세 · ${s.date ?? ''}${hours} · ${at} 저장`;
}
/** 이 기기와 클라우드가 따로 바뀐 저장. 어느 쪽을 쓸지 묻는다 */
async function askConflict(c: Conflict): Promise<'local' | 'remote' | null> {
  const what = c.key === 'cj-hall' ? '명예의 전당' : `${Number(c.key.slice(-1)) + 1}번 슬롯`;
  const r = await askChoice(`${what}이 이 브라우저와 클라우드에서 따로 바뀌었다. 고르지 않은 쪽은 사라진다.\n\n[이 브라우저]\n${conflictSide(c, 'local')}\n\n[클라우드]\n${conflictSide(c, 'remote')}`,
    { title: '어느 저장을 쓸까', ok: '클라우드 것 쓰기', cancel: '이 브라우저 것 쓰기', icon: 'save' });
  return r === null ? null : r ? 'remote' : 'local';
}

const HIDDEN_START = ['천외천', '무명곡', '황실무고'];
/** 후속 세계에서 문파가 처한 형편 (그대로 시작하는 문파는 지역을 보여 준다) */
const SECT_FATE: Record<ReturnType<typeof sequelSectState>, string | null> = { free: null, lord: '원본의 문파', vassal: '휘하 문파', sealed: '봉문', remnant: '명맥만 남음' };
const ORIGIN_ICON: Record<string, string> = { commoner: 'user', clan: 'sect', orphan: 'luck', merchant: 'coin' };

export function Title({ onStart }: { onStart: () => void }) {
  const [slots, setSlots] = useState<(SlotMeta | null)[]>([null, null, null]);
  const [hall, setHall] = useState<HallEntry[]>([]);
  const [mode, setMode] = useState<{ kind: 'new'; slot: number; sequel?: HallEntry } | { kind: 'sequel'; slot: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const importSlot = useRef(0);
  const reload = () => {
    slotList().then(setSlots, (e) => setErr(`저장 목록을 읽지 못했다: ${saveErrorText(e)}`));
    hallList().then(setHall, (e) => setErr(`명예의 전당을 읽지 못했다: ${saveErrorText(e)}`));
  };
  useEffect(reload, []);
  const { user } = useCloud();
  const userId = user?.id;
  const sync = async () => { await syncNow(askConflict); reload(); };
  // 로그인돼 있으면 (또는 방금 로그인하면) 클라우드와 맞춘다
  useEffect(() => { if (userId) void sync(); }, [userId]); // eslint-disable-line react-hooks/exhaustive-deps
  const bg = asset('title');
  const face = asset('portrait-player');

  const play = async (slot: number) => {
    if (cloud.user && cloud.status !== 'syncing') { await syncNow(askConflict); reload(); } // 다른 기기에서 그사이 진행했으면 받아 온다
    let g: GameState | null;
    try { g = await loadGame(slot); } catch (e) { setErr(`${slot + 1}번 슬롯을 불러오지 못했다: ${saveErrorText(e)}`); return; }
    if (!g) return;
    setGame(g);
    onStart();
  };

  if (mode?.kind === 'new') return <NewCharacter slot={mode.slot} sequel={mode.sequel} onCancel={() => setMode(null)} onDone={onStart} />;
  if (mode?.kind === 'sequel') {
    const eligible = hall.filter((h) => h.generation === 1 && h.endings.length > 0);
    return (
      <div className="title-screen">
        <h2>후속 세계</h2>
        <div className="chips"><Chip icon="hourglass">30년 뒤</Chip><Chip icon="people">원본이 NPC로</Chip><Hint>원본 인물의 엔딩 30년 뒤 세계에서 새 인물로 시작한다. 원본은 그 세계의 인물로 등장하고, 엔딩이 세계의 모습을 정한다.</Hint></div>
        <div className="stack slot" style={{ marginTop: 12 }}>
          {eligible.map((h) => (
            <button key={h.id} className="card click" style={{ textAlign: 'left' }} onClick={() => setMode({ kind: 'new', slot: mode.slot, sequel: h })}>
              <div className="title"><Icon name="trophy" size={16} /> {h.name}의 세계</div>
              <div className="chips"><Chip icon="qi">{realmName(h.stage)}</Chip>{h.endings.map((e) => <Chip key={e} icon="crown" tone="gold">{ENDINGS[e].name}</Chip>)}</div>
            </button>
          ))}
          {!eligible.length && <p className="muted">엔딩을 본 원본 인물을 명예의 전당에 올려야 후속 세계를 만들 수 있다.</p>}
          <button className="btn ghost" onClick={() => setMode(null)}>돌아가기</button>
        </div>
      </div>
    );
  }

  return (
    <div className="title-screen" style={{ backgroundImage: bg ? `url(${bg})` : undefined }}>
      <span className="seal-mark" style={{ marginBottom: 10 }}>天下爭霸</span>
      <h1>천하쟁패</h1>
      <div className="sub">신화가 되어라</div>
      <div className="stack slot">
        {slots.map((s, i) => (
          <div key={i} className={`card slot-card ${s ? '' : 'empty'}`}>
            {s ? (
              <>
                <div className="slot-face" style={{ backgroundImage: face ? `url(${face})` : undefined }}>{!face && <Icon name="user" size={22} />}</div>
                <div className="slot-info">
                  <div className="title">{s.name}</div>
                  <div className="chips">
                    <Chip icon="qi">{realmName(s.stage)}</Chip>
                    <Chip icon="user">{s.age}세</Chip>
                    <Chip icon="calendar">{s.date}</Chip>
                    {!s.alive && <Chip icon="skull" tone="warn">행보 끝</Chip>}
                  </div>
                </div>
                <div className="slot-acts">
                  <button className="btn" onClick={() => play(i)} aria-label="이어하기"><Icon name="play" size={15} /> 이어하기</button>
                  <button className="btn sm ghost" aria-label="삭제" title="삭제" onClick={async () => { if (await ask(`${s.name}의 저장을 지운다.${user ? ' 클라우드에서도 지워진다.' : ''} 되돌릴 수 없다.`, { title: '저장 지우기', ok: '지운다', danger: true })) { try { await deleteSlot(i); void flushCloud(); } catch (e) { setErr(`지우지 못했다: ${saveErrorText(e)}`); } reload(); } }}><Icon name="exit" size={15} /></button>
                </div>
              </>
            ) : (
              <>
                <div className="slot-face"><span className="slot-no">{i + 1}</span></div>
                <span className="slot-info muted">비어 있음</span>
                <div className="slot-acts">
                  <button className="btn seal" onClick={() => setMode({ kind: 'new', slot: i })}>+ 새 인물</button>
                  {hall.some((h) => h.generation === 1 && h.endings.length) && <button className="btn sm ghost" onClick={() => setMode({ kind: 'sequel', slot: i })}><Icon name="map" size={15} /> 후속</button>}
                  <button className="btn sm ghost" title="내보낸 세이브 파일을 이 슬롯에 불러온다" onClick={() => { importSlot.current = i; fileRef.current?.click(); }}>파일 불러오기</button>
                </div>
              </>
            )}
          </div>
        ))}
        {err && <p className="small" role="alert" style={{ color: 'var(--danger)', margin: 0 }}>{err}</p>}
        <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          try {
            const g = importSaveText(await f.text(), importSlot.current);
            await saveGame(g);
            void flushCloud();
            setErr(null);
            reload();
          } catch (x) { setErr(`세이브 파일을 불러오지 못했다: ${saveErrorText(x)}`); }
        }} />
        <CloudPanel onSync={() => void sync()} />
        <div className="chips title-foot"><Chip icon="trophy">명예의 전당 {hall.length}/10</Chip><Hint>{user ? '혼자 하는 무협 RPG. 저장은 이 브라우저와 클라우드에 함께 남는다.' : '혼자 하는 무협 RPG. 저장은 이 브라우저에 남는다. 로그인하면 클라우드에도 남는다.'}</Hint></div>
      </div>
    </div>
  );
}

function NewCharacter({ slot, sequel, onCancel, onDone }: { slot: number; sequel?: HallEntry; onCancel: () => void; onDone: () => void }) {
  const [name, setName] = useState('');
  const [origin, setOrigin] = useState<Player['origin']>('commoner');
  const [gender, setGender] = useState<Player['gender']>('m');
  const [seed] = useState(() => (Date.now() ^ (Math.random() * 1e9)) >>> 0);
  const [rolls, setRolls] = useState(3);
  const [con, setCon] = useState(() => rollConstitution(new Rng(seed)));
  const [sectId, setSectId] = useState<string | null>(null);
  const [filter, setFilter] = useState('orthodox');
  const c = constitutionView({ constitution: con })!; // 히든 체질은 평범한 체질로 보인다
  const unified = !!sequel && realmUnified(sequel.realm);
  const fate = (id: string) => (sequel ? sequelSectState(sequel, id) : 'free');

  const start = async () => {
    const nm = name.trim();
    if (!nm) { toast('이름을 지어 주자', 'warn'); return; }
    let g: GameState;
    const region = sectId ? sectRegion(SECTS.find((s) => s.id === sectId)!.name) ?? 'henan' : 'henan';
    if (sequel) g = newSequel(sequel, slot, { name: nm, origin, constitution: con, sectId });
    else g = newGame(slot, { name: nm, origin, constitution: con, seed, regionId: region });
    g.player.gender = gender;
    if (sectId) {
      const sect = SECTS.find((s) => s.id === sectId)!;
      g.player.regionId = sect.name === '소요파' ? g.world.wanderingRegion : region;
      const err = joinSect(g, sectId);
      if (err) toast(err, 'warn');
    }
    setGame(g);
    await saveNow(); // 실패하면 게임 화면에서 저장 실패를 알린다
    onDone();
  };

  return (
    <div className="app paper-bg">
      <main className="main" style={{ paddingBottom: 24 }}>
        <h2 style={{ marginBottom: 6 }}>{sequel ? `${sequel.name}의 세계, 30년 뒤` : '새 인물'}</h2>
        <div className="chips"><Chip icon="user">15세</Chip><Chip icon="pin">강호 첫발</Chip>{sequel && <Chip icon="clock">{sequel.alive ? `${sequel.name} ${sequel.age + SEQUEL_YEARS}세` : `${sequel.name} 작고`}</Chip>}</div>
        {sequel && unified && <p className="muted small">{sequel.name}의 문파가 천하를 모두 손에 넣은 세계다. 다른 문파를 고르면 그 문파는 장문인과 제자 하나만 남은 채 다시 일어서는 데서 시작한다.</p>}
        {sequel && !sequel.realm && <p className="muted small">예전에 새긴 기록이라 강호 판도(봉문·복속)는 이어지지 않는다. 원본 세이브로 명예의 전당 기록을 다시 덮어쓰면 이어진다.</p>}
        <div className="section">
          <h3>이름</h3>
          <input type="text" value={name} maxLength={8} onChange={(e) => setName(e.target.value)} placeholder="예: 청운" style={{ width: '100%' }} aria-label="이름" />
        </div>
        <div className="section">
          <h3>성별<Hint>남자는 양(陽) 성질 무공을 1.25배 빨리, 음 성질 무공은 0.85배로 익힌다. 여자는 그 반대.</Hint></h3>
          <div className="tiles two">
            <button className={`tile big ${gender === 'm' ? 'on' : ''}`} aria-pressed={gender === 'm'} onClick={() => setGender('m')}><span className="glyph">陽</span><b>남</b><span className="sub">양 무공 ×1.25</span></button>
            <button className={`tile big ${gender === 'f' ? 'on' : ''}`} aria-pressed={gender === 'f'} onClick={() => setGender('f')}><span className="glyph">陰</span><b>여</b><span className="sub">음 무공 ×1.25</span></button>
          </div>
        </div>
        <div className="section">
          <h3>출신</h3>
          <div className="tiles four">
            {(Object.keys(ORIGINS) as Player['origin'][]).map((o) => (
              <button key={o} className={`tile ${origin === o ? 'on' : ''}`} aria-pressed={origin === o} onClick={() => setOrigin(o)}>
                <Icon name={ORIGIN_ICON[o]} size={24} /><b>{ORIGINS[o].name}</b>
              </button>
            ))}
          </div>
          <p className="muted small origin-desc">{ORIGINS[origin].desc}</p>
        </div>
        <div className="section">
          <h3>타고난 체질<Hint>드물게 겉으로는 평범해 보이는 숨은 체질을 타고나기도 한다. 때가 되면 드러난다.</Hint></h3>
          <div className="card con-card">
            <span className="icon-badge gold-badge"><Icon name="qi" size={22} /></span>
            <div className="con-body"><b>{c.name}</b><div className="muted small">{c.desc}</div></div>
            <button className="btn sm ghost" disabled={rolls <= 0} aria-label={`다시 굴리기, ${rolls}번 남음`} onClick={() => { setCon(rollConstitution(new Rng(seed + rolls * 7777))); setRolls(rolls - 1); }}><Icon name="luck" size={15} /> {rolls}</button>
          </div>
        </div>
        <div className="section">
          <h3>시작 문파<Hint>고른 문파의 근거지에서 입문한 채로 시작한다. 무소속으로 시작하면 하남에서 출발한다.</Hint></h3>
          <div className="seg" style={{ marginBottom: 8 }}>
            {['orthodox', 'unorthodox', 'demonic', 'neutral', 'outland', 'imperial'].map((x) => <button key={x} className={filter === x ? 'on' : ''} onClick={() => setFilter(x)}>{ALIGN_NAMES[x as keyof typeof ALIGN_NAMES]}</button>)}
          </div>
          <div className="tiles sect-tiles">
            <button className={`tile ${sectId === null ? 'on' : ''}`} aria-pressed={sectId === null} onClick={() => setSectId(null)}>
              <Emblem sectId={null} size={40} /><b>무소속</b><span className="sub">하남</span>
            </button>
            {SECTS.filter((s) => s.align === filter && !HIDDEN_START.includes(s.name)).map((s) => {
              const r = sectRegion(s.name);
              const f = fate(s.id);
              const tag = SECT_FATE[f];
              return (
                <button key={s.id} className={`tile ${sectId === s.id ? 'on' : ''}`} aria-pressed={sectId === s.id} disabled={f === 'sealed'} onClick={() => setSectId(s.id)}>
                  <Emblem sectId={s.id} size={40} /><b>{s.name}</b><span className="sub">{tag ?? (r ? REGION[r].name : '떠돎')}</span>
                </button>
              );
            })}
          </div>
          {(() => {
            const s = sectId ? SECTS.find((x) => x.id === sectId) : null;
            return <p className="muted small origin-desc">{s ? `${s.intro || s.desc}${s.fits ? ` · ${s.fits}` : ''}` : '떠돌이로 시작해 직접 문파를 찾아간다'}</p>;
          })()}
        </div>
        <div className="row" style={{ position: 'sticky', bottom: 0, background: 'var(--paper)', padding: '10px 0' }}>
          <button className="btn seal" onClick={start}><Icon name="arrow" size={15} /> 강호로</button>
          <button className="btn ghost" onClick={onCancel}>돌아가기</button>
        </div>
      </main>
    </div>
  );
}
