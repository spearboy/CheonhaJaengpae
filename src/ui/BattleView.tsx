// 전투 화면: 자동 재생, '개입'을 누르면 수동 전투(공격·아이템·회피·방어)
import { useEffect, useRef, useState } from 'react';
import { BATTLE_ITEMS, type Battle, type BattleEvent, type BattleResult } from '../core/combat';
import { startBattle } from '../core/game';
import { battleLines, repOf, seedOf, ultimateShout } from '../core/dialogue';
import { monthOf } from '../core/rules';
import type { Fighter, Person } from '../core/types';
import { asset } from './assets';
import { Bar, Modal, personRealm, sectName, weaponLabel } from './common';
import { getGame } from './store';

export interface BattleRequest {
  enemy: Person;
  title: string;
  lethal?: boolean;
  allowManual?: boolean;
  self?: Fighter; // 플레이어 대신 쓸 전투 인물 (무한의 탑 특수 조건 등)
  onDone: (r: BattleResult) => void;
}

type Menu = 'root' | 'attack' | 'item';

export function BattleView({ req }: { req: BattleRequest }) {
  const g = getGame()!;
  // 렌더 중에는 갱신 신호를 보내지 않도록 직접 만든다 (시드 난수만 소비)
  const [b] = useState<Battle>(() => startBattle(g, req.enemy, req.self));
  const [lines] = useState(() => battleLines(req.enemy, g.player, repOf(g.player, g.world.top10.includes('player'), monthOf(g.world.day)), g.world.top10, seedOf(req.enemy.id + g.world.day)));
  const [, setTick] = useState(0);
  const [manual, setManual] = useState(false);
  const [awaiting, setAwaiting] = useState(false);
  const [menu, setMenu] = useState<Menu>('root');
  const [speed, setSpeed] = useState(1);
  const [hitSide, setHitSide] = useState<0 | 1 | null>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const finished = b.done;

  const rerender = () => setTick((t) => t + 1);
  const flash = (ev: BattleEvent | undefined) => {
    if (ev && ev.dmg > 0) { setHitSide(ev.side === 0 ? 1 : 0); setTimeout(() => setHitSide(null), 260); }
  };

  // 한 수 진행
  const step = () => {
    if (b.done || awaiting) return;
    const i = b.next();
    if (i === null) { rerender(); return; }
    if (i === 0 && manual) { setAwaiting(true); setMenu('root'); rerender(); return; }
    const { action, allout } = b.auto(i);
    b.act(i, action, allout);
    flash(b.events[b.events.length - 1]);
    rerender();
  };

  useEffect(() => {
    if (finished || awaiting) return;
    const t = setTimeout(step, 750 / speed);
    return () => clearTimeout(t);
  });
  useEffect(() => { logRef.current?.scrollTo({ top: logRef.current.scrollHeight }); });

  const doManual = (fn: () => void) => {
    fn();
    flash(b.events[b.events.length - 1]);
    setAwaiting(false);
    setMenu('root');
    rerender();
  };
  const skip = () => {
    setManual(false);
    if (awaiting) { const { action } = b.auto(0); b.act(0, action); setAwaiting(false); }
    while (!b.done) { const i = b.next(); if (i === null) break; const { action, allout } = b.auto(i); b.act(i, action, allout); }
    rerender();
  };

  const me = g.player, foe = req.enemy;
  const S = b.S;
  const name = (side: 0 | 1) => (side === 0 ? me.name : foe.name);
  const portrait = (p: Person, side: 0 | 1) => (side === 1 && p.role === 'beast' ? null : asset(side === 0 ? 'portrait-player' : `portrait-${p.sectId ? 'sect' : 'wanderer'}`));

  return (
    <Modal kind={req.lethal ? 'bad' : 'event'} wide>
      <div className="battle">
        <div className="between">
          <h2>{req.title}</h2>
          {req.lethal && <span className="seal-mark">생사결</span>}
        </div>
        <div className="fighters">
          {([0, 1] as const).map((side) => {
            const p = side === 0 ? me : foe;
            const img = portrait(p, side);
            return (
              <div key={side} className={`fighter ${hitSide === side ? 'hit' : ''}`} style={{ order: side === 0 ? 0 : 2 }}>
                <div className="portrait" style={{ backgroundImage: img ? `url(${img})` : undefined }} />
                <div className="name">{p.name}</div>
                <div className="muted small">{sectName(p.sectId)} · {personRealm(p)}</div>
                <div className="muted small">{weaponLabel(p.weapon)}</div>
                <Bar value={S[side].hp} max={b.maxHp[side]} kind={side === 1 ? 'red' : undefined} label="생명력" />
                <div className="small">{Math.max(0, Math.round(S[side].hp))} / {Math.round(b.maxHp[side])}</div>
              </div>
            );
          })}
          <div className="vs" style={{ order: 1 }}>對</div>
        </div>

        <div className="card" style={{ marginBottom: 0 }}>
          <p className="small"><b>{foe.name}</b>: “{lines.open}”</p>
          {lines.speaker !== 'beast' && <p className="small"><b>{me.name}</b>: “{lines.reply}”</p>}
          {finished && <p className="small" style={{ color: b.winner === 0 ? 'var(--jade)' : 'var(--seal)' }}><b>{foe.name}</b>: “{b.winner === 0 ? lines.foeLose : lines.foeWin}”</p>}
        </div>
        <div className="blog" ref={logRef} aria-live="polite">
          {b.events.map((e, k) => <LogLine key={k} e={e} name={name} />)}
          {!b.events.length && <span className="muted">서로 기세를 살핀다…</span>}
        </div>

        {finished ? (
          <div className="stack">
            <h3 style={{ textAlign: 'center', color: b.winner === 0 ? 'var(--jade)' : 'var(--seal)' }}>{b.winner === 0 ? '승리' : req.lethal ? '패배… 목숨이 다했다' : '패배'}</h3>
            <button className="btn block" onClick={() => req.onDone(b.result())}>확인</button>
          </div>
        ) : awaiting ? (
          <ManualMenu b={b} menu={menu} setMenu={setMenu} doManual={doManual} />
        ) : (
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <div className="seg" style={{ flex: 'none' }}>
              {[1, 2, 4].map((v) => <button key={v} className={speed === v ? 'on' : ''} onClick={() => setSpeed(v)}>×{v}</button>)}
            </div>
            <div className="row">
              {req.allowManual !== false && <button className={`btn sm ${manual ? 'seal' : 'ghost'}`} onClick={() => setManual(!manual)}>{manual ? '수동 전투 중' : '개입'}</button>}
              <button className="btn sm ghost" onClick={skip}>결과 보기</button>
            </div>
          </div>
        )}
        {manual && !awaiting && !finished && <p className="muted small">내 차례가 오면 행동을 고른다.</p>}
      </div>
    </Modal>
  );
}

function LogLine({ e, name }: { e: BattleEvent; name: (s: 0 | 1) => string }) {
  const who = name(e.side);
  const cls = `${e.side === 0 ? 'me' : 'foe'} ${e.tier === 'ultimate' ? 'ult' : e.tier === 'finisher' ? 'fin' : ''} ${e.miss ? 'miss' : ''}`;
  const mv = e.move ? <span className="move-name">「{e.move}」</span> : null;
  let text;
  if (e.tier === 'stance') text = <>{who}이(가) {e.art}를 취했다 ({e.note})</>;
  else if (e.tier === 'mind') text = <>{who}의 {e.art}가 극성에 달한다 — {mv} 호신강기!</>;
  else if (e.tier === 'step') text = <>{who}이(가) {e.art}의 비기 {mv}를 펼친다</>;
  else if (e.dmg < 0) text = <>{who}이(가) {e.art}(으)로 생명력 {-e.dmg} 회복</>;
  else if (e.miss) text = <>{who}의 {e.art} {mv} — 빗나감{e.note ? ` (${e.note})` : ''}</>;
  else if (e.art === '독' || e.art === '주작의 불꽃') text = <>{e.art}이 {name(e.side === 0 ? 1 : 0)}을(를) 태운다: {e.dmg}</>;
  else text = <>{e.tier === 'ultimate' && e.move ? <>{who}: “{ultimateShout(e.move, e.dmg)}” </> : null}{who}의 {e.art} {mv}{e.tier === 'ultimate' ? ' (비기)' : e.tier === 'finisher' ? ' (절초)' : ''} → {e.dmg}{e.crit ? ' 치명!' : ''}{e.note ? ` · ${e.note}` : ''}</>;
  return <div className={cls}>{text}</div>;
}

function ManualMenu({ b, menu, setMenu, doManual }: { b: Battle; menu: Menu; setMenu: (m: Menu) => void; doManual: (fn: () => void) => void }) {
  const items = Object.entries(b.S[0].items).filter(([, n]) => n > 0);
  if (menu === 'attack') {
    const opts = b.options(0);
    return (
      <div className="stack">
        <div className="between"><b>공격: 초식 선택</b><button className="btn sm ghost" onClick={() => setMenu('root')}>뒤로</button></div>
        <div className="movelist">
          {opts.map((o) => (
            <div key={o.slot} className="stack" style={{ gap: 3 }}>
              <div className="muted small">{o.art.name}</div>
              {o.moves.map((m) => (
                <button key={m.name} className="movebtn" disabled={!m.ready} onClick={() => doManual(() => b.act(0, { type: 'attack', slot: o.slot, move: m }))}>
                  <span className="move-name">{m.name}</span>
                  <span className={`tag ${m.tier}`}>{m.tier === 'move' ? '초식' : m.tier === 'finisher' ? '절초' : '비기'}</span>
                  <span className="small">위력 {m.power.toFixed(2)}×</span>
                  <span className="small">명중 {m.hit}% · 약 {m.dmg}</span>
                </button>
              ))}
            </div>
          ))}
        </div>
        <p className="muted small">절초는 쓰고 나면 두 차례 쉬어야 하고, 비기는 한 전투에 한 번뿐이다.</p>
      </div>
    );
  }
  if (menu === 'item') {
    return (
      <div className="stack">
        <div className="between"><b>아이템</b><button className="btn sm ghost" onClick={() => setMenu('root')}>뒤로</button></div>
        {items.length ? items.map(([id, n]) => (
          <button key={id} className="movebtn" style={{ gridTemplateColumns: '1fr auto' }} onClick={() => doManual(() => b.act(0, { type: 'item', id }))}>
            <span><b>{BATTLE_ITEMS[id].name}</b> <span className="muted small">{BATTLE_ITEMS[id].desc}</span></span><span>×{n}</span>
          </button>
        )) : <p className="muted">쓸 수 있는 아이템이 없다. 시장에서 금창약·비표·독분을 살 수 있다.</p>}
      </div>
    );
  }
  return (
    <div className="stack">
      <b>내 차례</b>
      <div className="actions4">
        <button className="btn" onClick={() => setMenu('attack')}>공격</button>
        <button className="btn ghost" onClick={() => setMenu('item')}>아이템{items.length ? ` (${items.reduce((s, [, n]) => s + n, 0)})` : ''}</button>
        <button className="btn ghost" title="민첩에 비례해 다음 공격을 피할 확률이 오른다" onClick={() => doManual(() => b.act(0, { type: 'evade' }))}>회피 {Math.round(b.stanceValue(0, 'evade'))}%</button>
        <button className="btn ghost" title="체력·내공에 비례해 다음 공격의 피해를 줄인다" onClick={() => doManual(() => b.act(0, { type: 'defend' }))}>방어 −{Math.round(b.stanceValue(0, 'defend'))}%</button>
      </div>
    </div>
  );
}
