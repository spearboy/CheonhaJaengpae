// 전투 화면: 기본은 수동 전투(공격·아이템·회피·방어), 버튼 하나로 자동 전투로 바꾼다
import { Fragment, Suspense, lazy, useEffect, useRef, useState } from 'react';
import { BATTLE_ITEMS, type BattleEvent, type BattleResult } from '../core/combat';
import type { MoveInfo } from '../core/moves';
import { startBattle, startMelee } from '../core/game';
import { Melee, type Fightable, type MeleeEvent } from '../core/melee';
import { battleLines, repOf, seedOf, ultimateShout } from '../core/dialogue';
import { BarkDirector, playerVoice, voiceOf, type Bark } from '../core/barks';
import { ART, SECT, monthOf, realmIndex } from '../core/rules';
import type { Fighter, Person } from '../core/types';
import { asset } from './assets';
import type { Look } from './Stage3D';
import type { FxReq } from './three/fx';
import { Icon } from './Icon';
import { GROUP_COLOR, Bar, Hint, Modal, personRealm, sectName, weaponLabel } from './common';
import { getGame } from './store';
import { isGuideDone } from '../core/guide';
import { LoadGuard } from './LoadGuard';
import { isMuted, setMuted, sfx } from './sfx';
import { SIGNATURES, avatarText } from '../core/signature';

const Stage3D = lazy(() => import('./Stage3D'));
const ActionBattle = lazy(() => import('./ActionBattle'));
/** 액션 전투는 마우스가 있는 넓은 화면에서만 */
export const canAction = () => typeof window !== 'undefined' && window.matchMedia('(pointer: fine)').matches && window.innerWidth >= 900;
const ART_BY_NAME = new Map(Object.values(ART).map((a) => [a.name, a]));
/** 천마강림을 받아들일 때의 외침 */
const AVATAR_SHOUT = ['하늘의 마(魔)가 이 몸에 강림한다!', '천마께서 내려오신다. 엎드려라!', '천마강림. 이제부터는 하늘도 나를 막지 못한다!'];

/** 약한 상대 자동 전투 (설정, 기본 켜짐) */
export const autoWeakOn = (g: { settings: { autoWeak?: boolean } }) => g.settings.autoWeak !== false;
/** 싸움에 걸린 것: 지면 무엇을 잃는가 */
export const stakesOf = (req: { stakes?: string; lethal?: boolean }) => req.stakes ?? (req.lethal ? '걸린 것: 목숨. 지면 죽는다' : '지면 중상으로 몇 달을 앓는다 (그동안에도 나이는 든다)');

export interface BattleRequest {
  enemy: Person;
  /** 다대일: 상대 무리 (첫째가 enemy). 둘 이상이면 다대일 전투 */
  enemies?: Person[];
  title: string;
  lethal?: boolean;
  /** 싸움에 걸린 것 한 줄 (없으면 생사결 여부로 정한다) */
  stakes?: string;
  allowManual?: boolean;
  self?: Fighter; // 플레이어 대신 쓸 전투 인물 (무한의 탑 특수 조건 등)
  hp0?: number; // 연전: 이 체력으로 시작
  onDone: (r: BattleResult) => void;
}

type Menu = 'root' | 'attack' | 'item';
interface Pop { id: number; side: 0 | 1; text: string; kind: string }
type Pick = { slot: 0 | 1; move: MoveInfo };

export function BattleView({ req }: { req: BattleRequest }) {
  const g = getGame()!;
  // 렌더 중에는 갱신 신호를 보내지 않도록 직접 만든다 (시드 난수만 소비)
  const group = req.enemies && req.enemies.length > 1 ? req.enemies : null;
  const [b] = useState<Fightable>(() => (group ? startMelee(g, group, req.hp0) : startBattle(g, req.enemy, req.self, req.hp0)));
  const melee = b instanceof Melee ? b : null;
  const [lines] = useState(() => battleLines(req.enemy, g.player, repOf(g.player, g.world.top10.includes('player'), monthOf(g.world.day)), g.world.top10, seedOf(req.enemy.id + g.world.day)));
  // 전투 중 외침: 절초·비기·빈사·회피 등에서 양쪽이 한마디씩 한다
  const [barks] = useState(() => new BarkDirector([playerVoice(g.player), voiceOf(req.enemy, g.world.top10)], [g.player.name, req.enemy.name], b.maxHp, seedOf(req.enemy.id + g.world.day + 'bark')));
  const [barkLog] = useState(() => new Map<number, Bark[]>()); // 기록 번호 → 그때 한 말
  const [says, setSays] = useState<[{ id: number; text: string } | null, { id: number; text: string } | null]>([null, null]);
  const [, setTick] = useState(0);
  // 약한 상대(모두 내 경지보다 아래)는 설정에 따라 자동으로 치른다. 턴제가 기준, 자동은 잔챙이용
  const [weakAuto] = useState(() => req.allowManual !== true && autoWeakOn(g) && !req.lethal && (group ?? [req.enemy]).every((x) => realmIndex(x.stage) < realmIndex(g.player.stage)));
  const [manual, setManual] = useState(() => req.allowManual !== false && g.settings.battleMode !== 'auto' && !weakAuto);
  const [action, setAction] = useState(() => req.allowManual !== false && g.settings.battleMode === 'action' && canAction() && !weakAuto);
  const [awaiting, setAwaiting] = useState(false);
  const [menu, setMenu] = useState<Menu>('root');
  const [speed, setSpeed] = useState(1);
  const [hitSide, setHitSide] = useState<0 | 1 | null>(null);
  const [anim, setAnim] = useState<[string, string]>(['', '']);
  const [pops, setPops] = useState<Pop[]>([]);
  const [shake, setShake] = useState('');
  const [cutin, setCutin] = useState<{ side: 0 | 1; move: string; art: string; shout: string; kind?: 'sig' | 'demon' } | null>(null);
  const [pick, setPick] = useState<Pick | null>(null);
  const [mute, setMute] = useState(isMuted());
  const [use3d, setUse3d] = useState(true);
  const fxQueue = useRef<FxReq[]>([]);
  const anchors = useRef<[HTMLDivElement | null, HTMLDivElement | null]>([null, null]);
  const [looks] = useState<[Look, Look]>(() => [lookOf(g.player, g.player.gender), lookOf(req.enemy, seedOf(req.enemy.id) % 3 === 0 ? 'f' : 'm')]);
  const logRef = useRef<HTMLDivElement>(null);
  const seen = useRef(0);
  const busy = useRef(0); // 연출이 끝나는 시각: 그 전에는 다음 수를 두지 않는다
  const popId = useRef(0);
  const ended = useRef(false);
  const finished = b.done;

  const rerender = () => setTick((t) => t + 1);
  const later = (ms: number, fn: () => void) => setTimeout(fn, ms / speed);
  const pop = (side: 0 | 1, text: string, kind: string, delay = 0) => {
    const id = ++popId.current;
    later(delay, () => setPops((ps) => [...ps, { id, side, text, kind }]));
    later(delay + 1100, () => setPops((ps) => ps.filter((x) => x.id !== id)));
  };
  const speak = (side: 0 | 1, text: string, delay = 0) => {
    const id = ++popId.current;
    const set = (v: { id: number; text: string } | null) => setSays((x) => { if (!v && x[side]?.id !== id) return x; const n: typeof x = [x[0], x[1]]; n[side] = v; return n; });
    later(delay, () => set({ id, text }));
    later(delay + 1500 + text.length * 40, () => set(null));
  };
  const quake = (k: string, delay = 0) => { later(delay, () => setShake(k)); later(delay + 400, () => setShake('')); };
  // 인물 동작: 내딛기·맞기·피하기 등 (CSS 애니메이션 이름)
  const move = (side: 0 | 1, a: string, delay: number, dur: number) => {
    const set = (v: string) => setAnim((x) => { const n: [string, string] = [x[0], x[1]]; n[side] = v; return n; });
    later(delay, () => set(a));
    later(delay + dur, () => set(''));
  };

  // 새로 생긴 전투 기록을 연출로 바꾼다 (렌더 뒤에 실행)
  const play = (e: BattleEvent, k: number) => {
    const foe = (e.side === 0 ? 1 : 0) as 0 | 1;
    const said = melee && (e as MeleeEvent).foe > 0 ? [] : barks.react(e); // 다대일에서는 우두머리만 말한다
    if (said.length) barkLog.set(k, said);
    const shout = said.find((x) => x.side === e.side && (x.sit === 'ultimate' || x.sit === 'finisher'));
    // 외침은 바로, 맞는 쪽 반응은 맞는 순간에 (비기 앞에서 숨 고르는 반응은 외침 직후)
    const hitAt = e.tier === 'ultimate' ? 1400 : 180;
    for (const x of said) if (x !== shout) speak(x.side, x.text, x.sit === 'foeUlt' ? 950 : x.side === e.side && (x.sit === 'heal' || x.sit === 'mind' || x.sit === 'step') ? 0 : hitAt);
    if (shout && shout.sit === 'finisher') speak(shout.side, shout.text, 0);
    if (e.tier === 'avatar') {
      if (e.note === 'end') { pop(e.side, '강림이 걷혔다', 'info'); return; }
      const text = AVATAR_SHOUT[(k + e.side) % AVATAR_SHOUT.length];
      busy.current = Math.max(busy.current, performance.now() + 1500 / speed);
      setCutin({ side: e.side, move: '天魔降臨', art: '천마강림', shout: text, kind: 'demon' }); sfx.gong(); later(1300, () => setCutin(null));
      move(e.side, 'charge', 0, 1300);
      later(150, () => fxQueue.current.push({ side: e.side, family: 'mind', natures: ['demonic'], tier: 'avatar', art: '천마강림' }));
      quake('shake-l', 500);
      return;
    }
    if (e.tier === 'signature') {
      const sigShout = barks.shout(e.side, 'ultimate', e.move ?? '', undefined).find((x) => x.side === e.side);
      if (sigShout) barkLog.set(k, [...(barkLog.get(k) ?? []), sigShout]);
      const self = e.dmg <= 0 && !e.miss && (e.note === 'heal' || e.note === '진갑');
      busy.current = Math.max(busy.current, performance.now() + (self ? 1500 : 2200) / speed);
      setCutin({ side: e.side, move: e.move ?? '', art: `${e.art} 전용기`, shout: sigShout?.text ?? ultimateShout(e.move ?? '', e.dmg), kind: 'sig' }); sfx.gong(); later(1000, () => setCutin(null));
      move(e.side, 'charge', 0, 1000);
      const a0 = b.S[e.side].d.arts[0].art; // 전용기는 주 무공으로 펼친다
      const req: FxReq = { side: e.side, family: a0.family, natures: a0.natures, tier: 'signature', miss: e.miss, crit: e.crit, move: e.move, art: e.art };
      if (self) {
        later(1000, () => { fxQueue.current.push({ ...req, family: 'mind' }); move(e.side, 'glow', 0, 800); sfx.heal(); });
        if (e.dmg < 0) pop(e.side, `+${-e.dmg}`, 'heal', 1100);
        pop(e.side, e.note === '진갑' ? '진갑' : '회복', 'info', 1250);
        return;
      }
      const d = 1500;
      move(e.side, 'lunge big', d - 500, 800);
      later(d - 500, () => fxQueue.current.push(req));
      if (e.miss) { move(foe, 'dodge', d - 40, 420); pop(foe, '빗나감', 'miss', d); later(d, () => sfx.miss()); return; }
      later(d, () => { setHitSide(foe); setTimeout(() => setHitSide(null), 300); if (e.crit) sfx.crit(); else sfx.hit(true); });
      move(foe, 'hurt big', d, 420);
      pop(foe, `${e.crit ? '치명 ' : ''}${e.dmg}`, 'ult', d);
      if (e.note) pop(foe, e.note, 'info', d + 150);
      quake('shake-l', d);
      return;
    }
    if (e.tier === 'stance') { pop(e.side, e.art, 'info'); sfx.block(); move(e.side, e.art.startsWith('회피') ? 'ready' : 'guard', 0, 600); return; }
    if (e.dmg < 0) { pop(e.side, `+${-e.dmg}`, 'heal'); sfx.heal(); move(e.side, 'glow', 0, 700); return; }
    if (e.tier === 'mind' || e.tier === 'step') { pop(e.side, e.move ?? e.art, 'info'); sfx.block(); move(e.side, 'glow', 0, 700); return; }
    const ult = e.tier === 'ultimate';
    const dot = !e.tier && (e.art === '독' || e.art === '주작의 불꽃' || e.art === '출혈'); // 독·화상은 몸을 움직이지 않는다
    // 비기: 외침·기 모으기 0.9초 → 0.8초짜리 큰 동작, 0.5초째에 맞는다. 보통: 0.42초 동작, 0.18초째에 맞는다
    const lead = ult ? 500 : 180;
    const d = (ult ? 900 : 0) + (dot ? 0 : lead);
    busy.current = Math.max(busy.current, performance.now() + (d + (ult ? 450 : 250)) / speed);
    if (ult && e.move) { setCutin({ side: e.side, move: e.move, art: e.art, shout: shout?.text ?? ultimateShout(e.move, e.dmg) }); sfx.gong(); later(900, () => setCutin(null)); move(e.side, 'charge', 0, 900); }
    if (!dot) move(e.side, ult ? 'lunge big' : 'lunge', d - lead, ult ? 800 : 420);
    const art = ART_BY_NAME.get(e.art);
    const family: FxReq['family'] = dot ? 'poison' : e.tier === 'item' ? 'item' : art?.family ?? 'fist';
    later(dot ? d : d - lead, () => fxQueue.current.push({ side: e.side, family, natures: art?.natures ?? (e.art === '주작의 불꽃' ? ['yang'] : []), tier: e.tier, miss: e.miss, crit: e.crit, move: e.move, art: e.art }));
    if (e.miss) move(foe, 'dodge', d - 40, 420);
    else if (e.dmg > 0) move(foe, e.crit || ult ? 'hurt big' : 'hurt', d, 420);
    if (e.miss) { pop(foe, e.note?.includes('피함') ? '회피' : '빗나감', 'miss', d); later(d, () => sfx.miss()); return; }
    if (e.dmg === 0) { if (e.note) pop(foe, e.note, 'info', d); return; }
    const heavy = !!e.crit || e.tier === 'finisher' || ult;
    later(d, () => {
      setHitSide(foe); setTimeout(() => setHitSide(null), 300);
      if (e.note === '막아냄') sfx.block();
      if (e.crit) sfx.crit(); else sfx.hit(heavy);
    });
    pop(foe, `${e.crit ? '치명 ' : ''}${e.dmg}`, ult ? 'ult' : e.crit ? 'crit' : e.tier === 'finisher' ? 'fin' : 'dmg', d);
    if (e.note && e.note !== '막아냄' && e.note !== '전력') pop(foe, e.note, 'info', d + 150);
    if (heavy) quake(ult || e.crit ? 'shake-l' : 'shake-s', d);
  };
  useEffect(() => {
    if (action) seen.current = b.events.length; // 액션 전투는 스스로 연출한다
    while (seen.current < b.events.length) { const k = seen.current++; play(b.events[k], k); }
    if (b.done && !ended.current) { ended.current = true; later(cutin ? 1300 : 300, () => sfx.end(b.winner === 0)); }
  });

  // 한 수 진행
  const step = () => {
    if (b.done || awaiting || cutin) return;
    const i = b.next();
    if (i === null) { rerender(); return; }
    if (i === 0 && manual) { setAwaiting(true); setMenu('root'); rerender(); return; }
    const { action, allout } = b.auto(i);
    b.act(i, action, allout);
    rerender();
  };

  useEffect(() => {
    if (finished || awaiting || cutin || action) return;
    const t = setTimeout(step, Math.max(750 / speed, busy.current - performance.now()));
    return () => clearTimeout(t);
  });
  useEffect(() => { logRef.current?.scrollTo({ top: logRef.current.scrollHeight }); });

  const doManual = (fn: () => void) => {
    fn();
    setAwaiting(false);
    setPick(null);
    setMenu('root');
    rerender();
  };
  const toAuto = () => {
    setManual(false);
    if (awaiting) { const { action, allout } = b.auto(0); b.act(0, action, allout); setAwaiting(false); setPick(null); }
    rerender();
  };
  const skip = () => {
    setManual(false);
    if (awaiting) { const { action } = b.auto(0); b.act(0, action); setAwaiting(false); }
    while (!b.done) { const i = b.next(); if (i === null) break; const { action, allout } = b.auto(i); b.act(i, action, allout); }
    seen.current = b.events.length; // 넘긴 수는 연출하지 않는다
    setCutin(null);
    rerender();
  };

  const me = g.player;
  // 다대일이면 1번 쪽은 지금 차례인(또는 노리는) 적
  const foe = group && melee ? group[melee.frontIdx] : req.enemy;
  const S = b.S;
  const name = (side: 0 | 1, e?: BattleEvent) => (side === 0 ? me.name : group && e && 'foe' in e ? group[(e as MeleeEvent).foe].name : foe.name);
  const sprite = (p: Person, side: 0 | 1) => asset(side === 0 ? 'fighter-player' : p.role === 'beast' ? 'fighter-beast' : `fighter-${p.sectId ? 'sect' : 'wanderer'}`);
  const bg = asset('battle-bg');
  const portrait = (p: Person, side: 0 | 1) => (side === 1 && p.role === 'beast' ? null : asset(side === 0 ? 'portrait-player' : `portrait-${p.sectId ? 'sect' : 'wanderer'}`));

  return (
    <Modal kind={req.lethal ? 'bad' : 'event'} full>
      {action && !finished && (
        <LoadGuard onFail={() => { setAction(false); setManual(true); rerender(); }}>
        <Suspense fallback={<div className="action" />}>
          <ActionBattle b={b} looks={group ? [looks[0], ...group.map((p, k) => (k === 0 ? looks[1] : lookOf(p, seedOf(p.id) % 3 === 0 ? 'f' : 'm')))] : looks} names={[me.name, ...(group ?? [foe]).map((p) => p.name)]} barks={barks} lines={lines}
            onEnd={() => { seen.current = b.events.length; setAction(false); rerender(); }}
            onTurnMode={() => { seen.current = b.events.length; setAction(false); setManual(true); rerender(); }} />
        </Suspense>
        </LoadGuard>
      )}
      <div className={`battle ${shake} ${awaiting ? 'choosing' : ''}`}>
        <div className="between">
          <div className="battle-head"><h2>{req.title}</h2><span className={`stakes small${req.lethal ? ' lethal' : ''}`}>{stakesOf(req)}{weakAuto && ' · 약한 상대라 자동으로 싸운다'}</span></div>
          <span className="row">
            {req.lethal && <span className="seal-mark">생사결</span>}
            <button className="btn sm ghost" aria-label={mute ? '소리 켜기' : '소리 끄기'} onClick={() => { setMuted(!mute); setMute(!mute); }}>{mute ? '🔇' : '🔊'}</button>
          </span>
        </div>
        <div className="stage" style={{ ['--spd' as string]: speed, backgroundImage: bg ? `url(${bg})` : undefined }}>
          {use3d && (
            <LoadGuard onFail={() => setUse3d(false)}>
            <Suspense fallback={null}>
              <Stage3D looks={looks} anim={anim} speed={speed} anchors={anchors.current} fxQueue={fxQueue} onFail={() => setUse3d(false)} aura={[S[0].avatar > 0, S[1].avatar > 0]}
                ko={[finished && !cutin && b.winner !== 0, finished && !cutin && b.winner !== 1]} />
            </Suspense>
            </LoadGuard>
          )}
          {([1, 0] as const).map((side) => {
            const p = side === 0 ? me : foe;
            const img = sprite(p, side);
            const pic = img ?? portrait(p, side);
            const ko = finished && !cutin && b.winner !== side;
            return (
              <Fragment key={side}>
                {!use3d && <div className={`plat p${side}`} />}
                <div ref={(el) => { anchors.current[side] = el; }} className={`sprite s${side} ${use3d ? 'anchor' : `${anim[side]} ${ko ? 'ko' : ''}`} ${hitSide === side ? 'hit' : ''} ${p.role === 'beast' ? 'beast' : ''}`}>
                  {!use3d && <div className="bob">
                    {img ? <img src={img} alt={p.name} draggable={false} />
                      : <div className="token" style={{ backgroundImage: pic ? `url(${pic})` : undefined }}>{!pic && <span>{p.role === 'beast' ? '虎' : '人'}</span>}</div>}
                  </div>}
                  {hitSide === side && <svg className="slash" viewBox="0 0 100 100" aria-hidden="true"><path d="M8 88 Q 50 52 94 8" /></svg>}
                  {pops.filter((x) => x.side === side).map((x) => <span key={x.id} className={`pop ${x.kind}`}>{x.text}</span>)}
                  {says[side] && <span key={says[side]!.id} className={`say s${side}`}>{says[side]!.text}</span>}
                </div>
                <div className={`hud h${side}`}>
                  <div className="between"><b className="name">{p.name}{S[side].avatar > 0 && <span className="chip seal avatar-chip" title={S[side].d.avatar ? avatarText(S[side].d.avatar!.mastery) : ''}>천마강림 {S[side].avatar - 1 > 0 ? `${S[side].avatar - 1}차례` : '마지막'}</span>}</b><span className="small muted">{personRealm(p)}</span></div>
                  <div className="small muted hud-sub">{'alias' in p && p.alias ? `「${p.alias}」 · ` : ''}{sectName(p.sectId)} · {weaponLabel(p.weapon)}</div>
                  <Bar value={S[side].hp} max={b.maxHp[side]} kind={side === 1 ? 'red' : undefined} label="생명력" />
                  <div className="small hp">{Math.max(0, Math.round(S[side].hp))} / {Math.round(b.maxHp[side])}</div>
                </div>
              </Fragment>
            );
          })}
          {cutin && (
            <div className={`cutin ${cutin.side === 0 ? 'me' : 'foe'} ${cutin.kind ?? ''}`} role="status">
              <div className="cutin-who">{name(cutin.side)} · {cutin.art}</div>
              <div className="cutin-move">{cutin.move}</div>
              <div className="cutin-shout">“{cutin.shout}”</div>
            </div>
          )}
          {finished && !cutin && <div className={`stamp ${b.winner === 0 ? 'win' : 'lose'}`}>{b.winner === 0 ? '勝' : '敗'}</div>}
        </div>

        {group && melee && (
          <div className="roster" role="group" aria-label="상대 무리">
            <span className="small muted">1 대 {group.length} · 다대일 보정 받는 중</span>
            {group.map((p, k) => {
              const fb = melee.fights[k], out = fb.S[1].hp <= 0;
              return (
                <button key={p.id} className={`roster-foe ${melee.target === k ? 'on' : ''} ${out ? 'out' : ''}`} disabled={out || finished}
                  title={out ? '쓰러짐' : '이 적을 노린다'} onClick={() => { melee.setTarget(k); rerender(); }}>
                  <b>{p.name}</b>
                  <Bar value={Math.max(0, fb.S[1].hp)} max={fb.maxHp[1]} kind="red" />
                </button>
              );
            })}
          </div>
        )}
        <div className="card" style={{ marginBottom: 0 }}>
          <p className="small"><b>{req.enemy.name}</b>: “{lines.open}”</p>
          {lines.speaker !== 'beast' && <p className="small"><b>{me.name}</b>: “{lines.reply}”</p>}
          {finished && <p className="small" style={{ color: b.winner === 0 ? 'var(--jade)' : 'var(--seal)' }}><b>{req.enemy.name}</b>: “{b.winner === 0 ? lines.foeLose : lines.foeWin}”</p>}
        </div>
        <div className="blog" ref={logRef} aria-live="polite">
          {b.events.map((e, k) => <LogLine key={k} e={e} name={name} said={barkLog.get(k)} />)}
          {!b.events.length && <span className="muted">서로 기세를 살핀다…</span>}
        </div>

        <div className={`bctl ${hasSpecial(b) ? 'sp' : ''}`}>
        {finished ? (
          <div className="stack">
            <h3 style={{ textAlign: 'center', color: b.winner === 0 ? 'var(--jade)' : 'var(--seal)' }}>{b.winner === 0 ? '승리' : req.lethal ? '패배… 목숨이 다했다' : '패배'}</h3>
            <button className="btn block" onClick={() => req.onDone(b.result())}>확인</button>
          </div>
        ) : awaiting && pick ? (
          <FocusBar tier={pick.move.tier} onDone={(focus) => { sfx.focus(focus); doManual(() => b.act(0, { type: 'attack', slot: pick.slot, move: pick.move, focus })); }} />
        ) : awaiting ? (
          <ManualMenu b={b} menu={menu} setMenu={setMenu} doManual={doManual} onPick={setPick} onAuto={toAuto} onAction={req.allowManual !== false && canAction() ? () => { setAwaiting(false); setAction(true); } : undefined} />
        ) : (
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <div className="seg" style={{ flex: 'none' }}>
              {[1, 2, 4].map((v) => <button key={v} className={speed === v ? 'on' : ''} onClick={() => setSpeed(v)}>×{v}</button>)}
            </div>
            <div className="row">
              {req.allowManual !== false && canAction() && <button className="btn sm ghost" onClick={() => setAction(true)}>액션 전투로</button>}
              {req.allowManual !== false && <button className="btn sm ghost" onClick={() => setManual(!manual)}>{manual ? '자동 전투로' : '수동 전투로'}</button>}
              <button className="btn sm ghost" onClick={skip}>결과 보기</button>
            </div>
          </div>
        )}
        {manual && !awaiting && !finished && <p className="muted small">내 차례가 오면 행동을 고른다.</p>}
        </div>
      </div>
    </Modal>
  );
}

function LogLine({ e, name, said }: { e: BattleEvent; name: (s: 0 | 1, e?: BattleEvent) => string; said?: Bark[] }) {
  const who = name(e.side, e);
  const cls = `${e.side === 0 ? 'me' : 'foe'} ${e.tier === 'ultimate' || e.tier === 'signature' || e.tier === 'avatar' ? 'ult' : e.tier === 'finisher' ? 'fin' : ''} ${e.miss ? 'miss' : ''}`;
  const mv = e.move ? <span className="move-name">「{e.move}」</span> : null;
  let text;
  if (e.tier === 'stance') text = <>{who}이(가) {e.art}를 취했다 ({e.note})</>;
  else if (e.tier === 'mind') text = <>{who}의 {e.art}가 극성에 달한다 — {mv} 호신강기!</>;
  else if (e.tier === 'step') text = <>{who}이(가) {e.art}의 비기 {mv}를 펼친다</>;
  else if (e.tier === 'avatar') text = e.note === 'end' ? <>{who}의 몸에서 천마의 기운이 걷혔다</> : <>{who}이(가) <b>천마강림</b>! 하늘의 마가 강림한 듯한 기세가 몸을 감싼다</>;
  else if (e.tier === 'signature' && e.dmg <= 0 && !e.miss) text = <>{who}이(가) {e.art}의 전용기 {mv}를 펼친다{e.dmg < 0 ? ` · 생명력 ${-e.dmg} 회복` : ''}</>;
  else if (e.tier === 'signature' && e.miss) text = <>{who}의 {e.art} 전용기 {mv} — 빗나감</>;
  else if (e.tier === 'signature') text = <>{who}의 {e.art} 전용기 {mv} → {e.dmg}{e.crit ? ' 치명!' : ''}{e.note ? ` · ${e.note}` : ''}</>;
  else if (e.dmg < 0) text = <>{who}이(가) {e.art}(으)로 생명력 {-e.dmg} 회복</>;
  else if (e.miss) text = <>{who}의 {e.art} {mv} — 빗나감{e.note ? ` (${e.note})` : ''}</>;
  else if (e.art === '출혈') text = <>{name(e.side === 0 ? 1 : 0, e)}의 상처에서 피가 흐른다: {e.dmg}</>;
  else if (e.art === '독' || e.art === '주작의 불꽃') text = <>{e.art}이 {name(e.side === 0 ? 1 : 0, e)}을(를) 태운다: {e.dmg}</>;
  else text = <>{e.tier === 'ultimate' && e.move && !said?.some((x) => x.sit === 'ultimate') ? <>{who}: “{ultimateShout(e.move, e.dmg)}” </> : null}{who}의 {e.art} {mv}{e.tier === 'ultimate' ? ' (비기)' : e.tier === 'finisher' ? ' (절초)' : ''} → {e.dmg}{e.crit ? ' 치명!' : ''}{e.note ? ` · ${e.note}` : ''}</>;
  if (!said?.length) return <div className={cls}>{text}</div>;
  // 외침은 기록 앞에, 반응은 뒤에
  const pre = said.filter((x) => x.sit === 'ultimate' || x.sit === 'finisher' || x.sit === 'foeUlt');
  const post = said.filter((x) => !pre.includes(x));
  const say = (x: Bark, n: number) => <div key={n} className={`say-line ${x.side === 0 ? 'me' : 'foe'}`}>{name(x.side, e)}: “{x.text}”</div>;
  return <>{pre.map(say)}<div className={cls}>{text}</div>{post.map((x, n) => say(x, n + 10))}</>;
}

/** 기세 판정: 움직이는 표식이 금빛 칸에 들어올 때 누르면 위력·명중이 오른다 */
function FocusBar({ tier, onDone }: { tier: MoveInfo['tier']; onDone: (f: 0 | 1 | 2) => void }) {
  const [zone] = useState(() => 0.25 + Math.random() * 0.5);
  const [result, setResult] = useState<0 | 1 | 2 | null>(null);
  const mark = useRef<HTMLDivElement>(null);
  const pos = useRef(0);
  const period = tier === 'ultimate' ? 700 : tier === 'finisher' ? 850 : 1000;
  const perfect = tier === 'ultimate' ? 0.035 : 0.05, good = 0.12;
  const done = useRef(false);
  const press = () => {
    if (done.current) return;
    done.current = true;
    const dist = Math.abs(pos.current - zone);
    const f: 0 | 1 | 2 = dist <= perfect ? 2 : dist <= good ? 1 : 0;
    setResult(f);
    setTimeout(() => onDone(f), 450);
  };
  useEffect(() => {
    const t0 = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const ph = ((t - t0) / period) % 2;
      pos.current = ph < 1 ? ph : 2 - ph;
      if (mark.current) mark.current.style.left = `${pos.current * 100}%`;
      if (t - t0 > period * 6) press(); // 망설이면 그냥 나간다
      else if (!done.current) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const key = (e: KeyboardEvent) => { if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); press(); } };
    window.addEventListener('keydown', key);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('keydown', key); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="stack">
      <div className="between"><b>기세를 모은다</b><span className="muted small">금빛 칸에서 누르기 (스페이스)</span></div>
      <button className="focusbar" onClick={press} aria-label="기세 판정">
        <span className="zone good" style={{ left: `${(zone - good) * 100}%`, width: `${good * 200}%` }} />
        <span className="zone perfect" style={{ left: `${(zone - perfect) * 100}%`, width: `${perfect * 200}%` }} />
        <div className="mark" ref={mark} />
      </button>
      <div className={`focus-result r${result ?? ''}`}>{result === 2 ? '기세 완벽! 위력 +15% · 명중 +15%' : result === 1 ? '기세 좋음 · 위력 +6% · 명중 +6%' : result === 0 ? '기세가 흩어졌다' : '\u00a0'}</div>
    </div>
  );
}

function ManualMenu({ b, menu, setMenu, doManual, onPick, onAuto, onAction }: { b: Fightable; menu: Menu; setMenu: (m: Menu) => void; doManual: (fn: () => void) => void; onPick: (p: Pick) => void; onAuto: () => void; onAction?: () => void }) {
  const items = Object.entries(b.S[0].items).filter(([, n]) => n > 0);
  const [artIdx, setArtIdx] = useState(0);
  // 한 전투에 한 번: 전설 병기 전용기, 천마강림 (다대일이면 지금 마주한 적에게)
  const front = b instanceof Melee ? b.fights[b.frontIdx] : b;
  const me0 = b.S[0];
  const legend = me0.d.legend;
  const sig = front.signatureOf(0);
  const canAv = front.canAvatar(0);
  const sigInfo = legend ? SIGNATURES[legend.id] : null;
  useEffect(() => {
    if (menu !== 'root') return;
    const key = (e: KeyboardEvent) => {
      if (e.key === '1') setMenu('attack');
      else if (e.key === '2') setMenu('item');
      else if (e.key === '3') doManual(() => b.act(0, { type: 'evade' }));
      else if (e.key === '4') doManual(() => b.act(0, { type: 'defend' }));
      else if (e.key === '5' && sig) doManual(() => b.act(0, { type: 'signature' }));
      else if (e.key === '6' && canAv) doManual(() => b.act(0, { type: 'avatar' }));
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  if (menu === 'attack') {
    const opts = b.options(0);
    const o = opts[Math.min(artIdx, opts.length - 1)];
    return (
      <div className="stack mpanel">
        <div className="mhead">
          <button className="btn sm ghost" onClick={() => setMenu('root')} aria-label="뒤로"><Icon name="back" size={15} /></button>
          {opts.length > 1 ? (
            <div className="seg mtabs">{opts.map((x, i) => <button key={x.slot} className={i === artIdx ? 'on' : ''} onClick={() => setArtIdx(i)}>{x.art.name}</button>)}</div>
          ) : <b className="mtitle">{o.art.name}</b>}
          <Hint>초식을 고르면 기세 판정이 나온다. 절초는 쓰고 나면 두 차례 쉬어야 하고, 비기는 한 전투에 한 번뿐이다.</Hint>
        </div>
        <div className="mstrip">
          {o.moves.map((m) => (
            <button key={m.name} className={`mcard ${m.tier}`} disabled={!m.ready} onClick={() => onPick({ slot: o.slot, move: m })}>
              <span className="mcard-tier">{m.tier === 'move' ? '초식' : m.tier === 'finisher' ? '절초' : '비기'}</span>
              <span className="move-name">{m.name}</span>
              <span className="mcard-stat"><Icon name="swords" size={12} />{m.power.toFixed(2)}× <Icon name="eye" size={12} />{m.hit}%</span>
              <span className="mcard-dmg">약 {m.dmg}</span>
            </button>
          ))}
        </div>
      </div>
    );
  }
  if (menu === 'item') {
    return (
      <div className="stack mpanel">
        <div className="mhead">
          <button className="btn sm ghost" onClick={() => setMenu('root')} aria-label="뒤로"><Icon name="back" size={15} /></button>
          <b className="mtitle">아이템</b>
        </div>
        {items.length ? (
          <div className="mstrip">
            {items.map(([id, n]) => (
              <button key={id} className="mcard" title={BATTLE_ITEMS[id].desc} onClick={() => doManual(() => b.act(0, { type: 'item', id }))}>
                <span className="mcard-tier">×{n}</span>
                <span className="move-name">{BATTLE_ITEMS[id].name}</span>
                <span className="mcard-dmg">{BATTLE_ITEMS[id].desc}</span>
              </button>
            ))}
          </div>
        ) : <p className="muted small">쓸 수 있는 아이템이 없다. 저잣거리에서 금창약·비표·독분을 산다.</p>}
      </div>
    );
  }
  return (
    <div className="stack">
      <div className="between"><b>내 차례</b><span className="row">{onAction && <button className="btn sm ghost" onClick={onAction}>액션 전투로</button>}<button className="btn sm ghost" onClick={onAuto}>자동 전투로</button></span></div>
      <IntentLine b={b} />
      <FirstFightTip />
      <div className="actions4">
        <button className="btn" onClick={() => setMenu('attack')}>공격 <kbd>1</kbd></button>
        <button className="btn ghost" onClick={() => setMenu('item')}>아이템{items.length ? ` (${items.reduce((s, [, n]) => s + n, 0)})` : ''} <kbd>2</kbd></button>
        <button className="btn ghost" title="민첩에 비례해 피할 확률이 오른다. 피하면 빈틈을 찔러 반격한다. 차례의 절반만 쓴다" onClick={() => doManual(() => b.act(0, { type: 'evade' }))}>회피 {Math.round(b.stanceValue(0, 'evade'))}% <kbd>3</kbd></button>
        <button className="btn ghost" title="체력·내공에 비례해 내 다음 차례까지 받는 피해를 줄인다. 절초·비기를 받아내면 먼저 움직인다. 차례의 절반만 쓴다" onClick={() => doManual(() => b.act(0, { type: 'defend' }))}>방어 −{Math.round(b.stanceValue(0, 'defend'))}% <kbd>4</kbd></button>
      </div>
      {(sigInfo || me0.d.avatar) && (
        <div className="actions-special">
          {sigInfo && legend && (
            <button className="btn sig" disabled={!sig} title={`${legend.name} 전용기 · 한 전투에 한 번. ${sigInfo.desc}`} onClick={() => doManual(() => b.act(0, { type: 'signature' }))}>
              <span className="mcard-tier">전용기</span> <span className="sp-name">「{sigInfo.name}」</span> {sig ? <kbd>5</kbd> : <span className="small">사용함</span>}
            </button>
          )}
          {me0.d.avatar && (
            <button className="btn demon" disabled={!canAv} title={`천마강림 · 한 전투에 한 번. ${avatarText(me0.d.avatar.mastery)}`} onClick={() => doManual(() => b.act(0, { type: 'avatar' }))}>
              <span className="mcard-tier">변신</span> <span className="sp-name">천마강림</span> {canAv ? <kbd>6</kbd> : <span className="small">{me0.avatar > 0 ? '강림 중' : '사용함'}</span>}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** 첫 플레이 가이드가 켜져 있고 아직 싸워 본 적이 없으면, 내 차례에 한 줄로 조작을 짚어 준다 */
function FirstFightTip() {
  const g = getGame();
  if (!g?.guide || g.guide.hidden || isGuideDone(g, 'fight')) return null;
  return (
    <p className="guide-fight small"><b>처음 싸움</b> · 공격 → 초식 고르기 → 금빛 칸에서 누르기. 상대가 절초·비기를 예고하면 방어·회피.</p>
  );
}

/** 전용기·천마강림 줄이 붙는지. 붙으면 조작칸을 한 줄만큼 키워 위쪽 선택지가 잘리지 않게 한다 */
function hasSpecial(b: Fightable): boolean {
  const d = b.S[0].d;
  return !!((d.legend && SIGNATURES[d.legend.id]) || d.avatar);
}

/** 상대가 다음에 쓰려는 수. 절초·비기는 방어로 받아내거나 회피로 흘려 반격할 때다 */
function IntentLine({ b }: { b: Fightable }) {
  const it = b.intent[1];
  if (!it) return null;
  const heavy = it.move.tier !== 'move';
  const label = it.move.tier === 'ultimate' ? '비기' : it.move.tier === 'finisher' ? '절초' : '초식';
  return (
    <div className={`intent ${heavy ? 'heavy' : ''}`}>
      <span className="muted small">상대의 기세</span> <b>{label} 「{it.move.name}」</b>{' '}
      <span className="small">위력 {it.move.power.toFixed(2)}× · 명중 {Math.round(it.move.acc * 100)}%</span>
      {heavy && <span className="small"> · 큰 수가 온다. 방어로 받아내거나 회피로 흘릴 때</span>}
    </div>
  );
}

/** 3D 인물 겉모습: 성별·세력 색·병기·삿갓 */
function lookOf(p: Person, gender: 'm' | 'f'): Look {
  const sect = p.sectId ? SECT[p.sectId] : null;
  return {
    gender,
    robe: sect ? GROUP_COLOR[sect.group] : p.id === 'player' ? '#c9b98f' : '#7a5a3a',
    weapon: p.weapon?.kind ?? null,
    legend: p.weapon?.legendId,
    beast: p.role === 'beast',
    hat: !sect && p.id !== 'player',
    mind: p.loadout.mind && ART[p.loadout.mind] ? { art: ART[p.loadout.mind].name, natures: ART[p.loadout.mind].natures } : undefined,
  };
}
