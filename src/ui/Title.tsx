// 타이틀: 슬롯 선택, 새 인물 만들기, 후속 세계
import { useEffect, useState } from 'react';
import { REGION } from '../data/world';
import { CONSTITUTIONS, ORIGINS, joinSect, rollConstitution } from '../core/game';
import { deleteSlot, hallList, loadGame, newGame, newSequel, saveGame, slotList, type HallEntry, type SlotMeta } from '../core/meta';
import { Rng } from '../core/rng';
import type { GameState, Player } from '../core/types';
import { sectRegion } from '../core/worldgen';
import { ALIGN_NAMES, SECTS, realmName } from './uiRules';
import { asset } from './assets';
import { Emblem } from './common';
import { setGame, toast } from './store';
import { ENDINGS } from '../core/endings';

const HIDDEN_START = ['천외천', '무명곡', '황실무고'];

export function Title({ onStart }: { onStart: () => void }) {
  const [slots, setSlots] = useState<(SlotMeta | null)[]>([null, null, null]);
  const [hall, setHall] = useState<HallEntry[]>([]);
  const [mode, setMode] = useState<{ kind: 'new'; slot: number; sequel?: HallEntry } | { kind: 'sequel'; slot: number } | null>(null);
  const reload = () => { slotList().then(setSlots); hallList().then(setHall); };
  useEffect(reload, []);
  const bg = asset('title');

  const play = async (slot: number) => {
    const g = await loadGame(slot);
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
        <p className="muted" style={{ maxWidth: 420 }}>원본 인물의 엔딩 30년 뒤 세계에서 새 인물로 시작한다. 원본은 그 세계의 인물로 등장하고, 엔딩이 세계의 모습을 정한다.</p>
        <div className="stack slot" style={{ marginTop: 12 }}>
          {eligible.map((h) => (
            <button key={h.id} className="card click" style={{ textAlign: 'left' }} onClick={() => setMode({ kind: 'new', slot: mode.slot, sequel: h })}>
              <div className="title">{h.name}의 세계</div>
              <div className="muted small">{realmName(h.stage)} · {h.endings.map((e) => ENDINGS[e].name).join(', ')}</div>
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
          <div key={i} className="card">
            {s ? (
              <div className="between">
                <div>
                  <div className="title">{s.name}</div>
                  <div className="muted small">{s.age}세 · {realmName(s.stage)} · {s.date}{s.alive ? '' : ' · 행보 끝'}</div>
                </div>
                <div className="row">
                  <button className="btn" onClick={() => play(i)}>이어하기</button>
                  <button className="btn sm ghost" onClick={async () => { if (confirm(`${s.name}의 저장을 지우겠는가? 되돌릴 수 없다.`)) { await deleteSlot(i); reload(); } }}>삭제</button>
                </div>
              </div>
            ) : (
              <div className="between">
                <span className="muted">{i + 1}번 슬롯 · 비어 있음</span>
                <div className="row">
                  <button className="btn seal" onClick={() => setMode({ kind: 'new', slot: i })}>새 인물</button>
                  {hall.some((h) => h.generation === 1 && h.endings.length) && <button className="btn sm ghost" onClick={() => setMode({ kind: 'sequel', slot: i })}>후속 세계</button>}
                </div>
              </div>
            )}
          </div>
        ))}
        <p className="muted small">명예의 전당 {hall.length}/10 · 혼자 하는 무협 RPG. 저장은 이 브라우저에 남는다.</p>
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
  const c = CONSTITUTIONS.find((x) => x.id === con)!;

  const start = async () => {
    const nm = name.trim();
    if (!nm) { toast('이름을 지어 주자', 'warn'); return; }
    let g: GameState;
    const region = sectId ? sectRegion(SECTS.find((s) => s.id === sectId)!.name) ?? 'henan' : 'henan';
    if (sequel) g = newSequel(sequel, slot, { name: nm, origin });
    else g = newGame(slot, { name: nm, origin, constitution: con, seed, regionId: region });
    g.player.constitution = con;
    g.player.gender = gender;
    if (sectId) {
      const sect = SECTS.find((s) => s.id === sectId)!;
      g.player.regionId = sect.name === '소요파' ? g.world.wanderingRegion : region;
      const err = joinSect(g, sectId);
      if (err) toast(err, 'warn');
    }
    await saveGame(g);
    setGame(g);
    onDone();
  };

  return (
    <div className="app paper-bg">
      <main className="main" style={{ paddingBottom: 24 }}>
        <h2 style={{ marginBottom: 6 }}>{sequel ? `${sequel.name}의 세계, 30년 뒤` : '새 인물'}</h2>
        <p className="muted small">열다섯 살, 강호에 첫발을 딛는다.</p>
        <div className="section">
          <h3>이름</h3>
          <input type="text" value={name} maxLength={8} onChange={(e) => setName(e.target.value)} placeholder="예: 청운" style={{ width: '100%' }} aria-label="이름" />
        </div>
        <div className="section">
          <h3>성별</h3>
          <div className="seg">
            <button className={gender === 'm' ? 'on' : ''} onClick={() => setGender('m')}>남</button>
            <button className={gender === 'f' ? 'on' : ''} onClick={() => setGender('f')}>여</button>
          </div>
          <p className="muted small">{gender === 'm' ? '양(陽)의 무공과 잘 맞는다. 양 성질 무공은 1.25배 빨리, 음 성질 무공은 0.85배로 익힌다.' : '음(陰)의 무공과 잘 맞는다. 음 성질 무공은 1.25배 빨리, 양 성질 무공은 0.85배로 익힌다.'}</p>
        </div>
        <div className="section">
          <h3>출신</h3>
          <div className="grid2">
            {(Object.keys(ORIGINS) as Player['origin'][]).map((o) => (
              <button key={o} className={`card click ${origin === o ? '' : ''}`} style={{ textAlign: 'left', borderColor: origin === o ? 'var(--seal)' : undefined, borderWidth: origin === o ? 2 : 1 }} onClick={() => setOrigin(o)}>
                <b>{ORIGINS[o].name}</b><div className="muted small">{ORIGINS[o].desc}</div>
              </button>
            ))}
          </div>
        </div>
        <div className="section">
          <h3>타고난 체질</h3>
          <div className="card between">
            <div><b>{c.name}</b><div className="muted small">{c.desc}</div></div>
            <button className="btn sm ghost" disabled={rolls <= 0} onClick={() => { setCon(rollConstitution(new Rng(seed + rolls * 7777))); setRolls(rolls - 1); }}>다시 ({rolls})</button>
          </div>
        </div>
        <div className="section">
          <h3>시작 문파</h3>
          <p className="muted small">고른 문파의 근거지에서 입문한 채로 시작한다. 무소속으로 시작하면 하남에서 출발한다.</p>
          <div className="seg" style={{ marginBottom: 8 }}>
            {['orthodox', 'unorthodox', 'demonic', 'neutral', 'outland', 'imperial'].map((x) => <button key={x} className={filter === x ? 'on' : ''} onClick={() => setFilter(x)}>{ALIGN_NAMES[x as keyof typeof ALIGN_NAMES]}</button>)}
          </div>
          <button className="card click" style={{ width: '100%', textAlign: 'left', borderColor: sectId === null ? 'var(--seal)' : undefined, borderWidth: sectId === null ? 2 : 1 }} onClick={() => setSectId(null)}>
            <b>무소속</b> <span className="muted small">떠돌이로 시작해 직접 문파를 찾아간다</span>
          </button>
          {SECTS.filter((s) => s.align === filter && !HIDDEN_START.includes(s.name)).map((s) => {
            const r = sectRegion(s.name);
            return (
              <button key={s.id} className="card click row" style={{ width: '100%', textAlign: 'left', borderColor: sectId === s.id ? 'var(--seal)' : undefined, borderWidth: sectId === s.id ? 2 : 1 }} onClick={() => setSectId(s.id)}>
                <Emblem sectId={s.id} size={36} />
                <div style={{ flex: 1 }}>
                  <div className="between"><b>{s.name}</b><span className="muted small">{r ? REGION[r].name : '떠돎'}</span></div>
                  <div className="small">{s.intro || s.desc}</div>
                  {s.fits && <div className="muted small">어울리는 플레이: {s.fits}</div>}
                </div>
              </button>
            );
          })}
        </div>
        <div className="row" style={{ position: 'sticky', bottom: 0, background: 'var(--paper)', padding: '10px 0' }}>
          <button className="btn seal" onClick={start}>강호로</button>
          <button className="btn ghost" onClick={onCancel}>돌아가기</button>
        </div>
      </main>
    </div>
  );
}
