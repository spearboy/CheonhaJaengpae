// 시험 화면 (/test): Blender로 만든 3D 소품을 하나씩 돌려 보고, 원하는 상대끼리 모의 전투를 붙여 본다.
// 여기서 만드는 게임 상태는 메모리에만 있다 (자동 저장을 끄고, 저장 슬롯을 건드리지 않는다).
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { LEGENDS, WEAPON_TYPES, type WeaponKind } from '../data/weapons';
import type { BattleResult } from '../core/combat';
import { newGame } from '../core/meta';
import { hideGuide } from '../core/guide';
import { addItem } from '../core/actions/equipment';
import { ageForStage, makePerson, newUid, teachLeaderArts } from '../core/people';
import { SECT, SECTS, realmName } from '../core/rules';
import { Rng } from '../core/rng';
import type { GameState, Person } from '../core/types';
import { createBody, type Body, type BodyState, type Mode } from './three/avatar';
import { kindOf } from './three/motion';
import { COMBOS, scenery } from './three/motion';
import { createStage, platform } from './three/render';
import { loadKit, type Kit } from './three/kit';
import { BattleView, canAction, type BattleRequest } from './BattleView';
import { GROUP_COLOR } from './common';
import { setGame, ui, useVersion } from './store';
import { AskHost, ToastHost } from './dialog';
import './TestPage.css';

const WEAPONS = Object.keys(WEAPON_TYPES) as WeaponKind[];
type Item = { id: string; label: string; group: string };
const ITEMS: Item[] = [
  { id: 'all', label: '모두 모아 보기', group: '한눈에' },
  { id: 'figure', label: '인물: 예전 도형 ↔ Blender', group: '한눈에' },
  { id: 'arena', label: '전투 무대 배경', group: '한눈에' },
  ...WEAPONS.map((w) => ({ id: `w_${w}`, label: WEAPON_TYPES[w].name, group: '병기' })),
  ...LEGENDS.map((l) => ({ id: `L_${l.id}`, label: l.name, group: '전설 병기' })),
  { id: 'hat', label: '삿갓', group: '장신구' },
  { id: 'pine_a', label: '소나무 1', group: '배경' },
  { id: 'pine_b', label: '소나무 2', group: '배경' },
  { id: 'rock_a', label: '바위 1', group: '배경' },
  { id: 'rock_b', label: '바위 2', group: '배경' },
  { id: 'rock_c', label: '바위 3', group: '배경' },
  { id: 'lantern', label: '석등', group: '배경' },
  { id: 'gate', label: '산문(패루)', group: '배경' },
];
const MODES: [Mode, string][] = [['idle', '서기'], ['run', '달리기'], ['attack', '공격'], ['block', '막기'], ['dash', '돌진'], ['jump', '도약'], ['charge', '기 모으기'], ['hurt', '맞음'], ['ko', '쓰러짐']];
const ROBES = Object.entries(GROUP_COLOR);
const FLAT = ['tonfa', 'gauntlet', 'shield'];
/** 소품 이름 → 병기 종류 (w_sword → sword, L_azure → sword) */
const kindOfItem = (id: string): WeaponKind | null => (id.startsWith('w_') ? (id.slice(2) as WeaponKind) : id.startsWith('L_') ? LEGENDS.find((l) => `L_${l.id}` === id)?.kind ?? null : null);
/** 소품 이름으로 복제 (간장막야는 한 쌍) */
const getItem = (kit: Kit, id: string): THREE.Object3D | null => {
  if (id !== 'L_ganjiang') return kit.get(id);
  const a = kit.get('L_ganjiang_a'), b = kit.get('L_ganjiang_b');
  if (!a || !b) return null;
  const g = new THREE.Group(); a.position.x = -0.09; b.position.x = 0.09; g.add(a, b);
  return g;
};

export default function TestPage() {
  const [tab, setTab] = useState<'models' | 'battle'>(() => (location.hash === '#battle' ? 'battle' : 'models'));
  useEffect(() => { history.replaceState(null, '', tab === 'battle' ? '#battle' : location.pathname); }, [tab]);
  return (
    <div className="testpage">
      <header className="tp-head">
        <b>시험장</b>
        <nav>
          <button className={tab === 'models' ? 'on' : ''} onClick={() => setTab('models')}>모델 보기</button>
          <button className={tab === 'battle' ? 'on' : ''} onClick={() => setTab('battle')}>모의 전투</button>
        </nav>
        <a href={import.meta.env.BASE_URL} className="muted small">게임으로 ↩</a>
      </header>
      {tab === 'models' ? <ModelViewer /> : <MockBattle />}
      <ToastHost />
      <AskHost />
    </div>
  );
}

// ───────── 모델 보기 ─────────
interface FigOpts { weapon: string | null; gender: 'm' | 'f'; hat: boolean; robe: string; mode: Mode }

function ModelViewer() {
  const [sel, setSel] = useState('all');
  const [spin, setSpin] = useState(true);
  const [fig, setFig] = useState<FigOpts>({ weapon: 'sword', gender: 'm', hat: true, robe: ROBES[0][1], mode: 'idle' });
  const [names, setNames] = useState<string[] | null>(null);
  const [failed, setFailed] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<{ show: (id: string, f: FigOpts) => void; spin: boolean } | null>(null);

  useEffect(() => {
    const el = host.current!;
    const stage = createStage(el, { fov: 36, shadow: 9, groundR: 80, fog: [40, 120] });
    const { scene, cam, renderer } = stage;
    const ctl = new OrbitControls(cam, renderer.domElement);
    ctl.enableDamping = true; ctl.maxPolarAngle = Math.PI * 0.49;
    let content = new THREE.Group();
    scene.add(content);
    let bodies: { b: Body; plain: boolean }[] = [];
    let opts: FigOpts | null = null;
    let token = 0;
    const frame = (obj: THREE.Object3D, dir = new THREE.Vector3(0.55, 0.38, 1), pad = 1.35) => {
      const box = new THREE.Box3().setFromObject(obj);
      if (box.isEmpty()) return;
      const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
      const r = Math.max(s.x, s.y, s.z * 0.6);
      const d = (r / 2 / Math.tan((cam.fov * Math.PI) / 360)) * pad;
      ctl.target.copy(c);
      cam.position.copy(c).addScaledVector(dir.normalize(), d);
      cam.near = Math.max(0.01, d / 100); cam.far = d * 20; cam.updateProjectionMatrix();
    };
    /** 땅 위에 세운다 (병기는 날을 위로) */
    const stand = (o: THREE.Object3D, up = false) => {
      const g = new THREE.Group();
      if (up) o.rotation.z = Math.PI;
      g.add(o);
      const box = new THREE.Box3().setFromObject(g);
      o.position.y -= box.min.y - (up ? 0.05 : 0);
      return g;
    };
    const show = async (id: string, f: FigOpts) => {
      const my = ++token;
      opts = f;
      const kit = await loadKit();
      if (my !== token) return;
      if (!kit) { setFailed(true); return; }
      setNames(kit.names);
      scene.remove(content);
      content = new THREE.Group();
      scene.add(content);
      bodies = [];
      if (id === 'figure') {
        for (const [i, plain] of [[0, true], [1, false]] as const) {
          const lg = f.weapon?.startsWith('legend:') ? LEGENDS.find((l) => l.id === f.weapon!.slice(7)) : undefined;
          const wk = f.weapon === 'palm' ? null : lg ? lg.kind : (f.weapon as WeaponKind | null);
          const b = createBody({ gender: f.gender, robe: f.robe, weapon: wk, legend: lg?.id, beast: false, hat: f.hat, plain });
          b.root.position.set(i ? 1.1 : -1.1, 0, 0);
          b.root.rotation.y = i ? -0.35 : 0.35;
          const plat = platform(0.9, 1.0); plat.position.set(b.root.position.x, -0.02, 0);
          content.add(b.root, plat);
          bodies.push({ b, plain });
        }
        ctl.target.set(0, 1.15, 0);
        cam.position.set(0, 1.8, 6.2);
        return;
      }
      if (id === 'arena') {
        scenery(content);
        const pos = [new THREE.Vector3(-1.7, 0, 1.5), new THREE.Vector3(1.6, 0, -1.7)];
        pos.forEach((p, i) => {
          const b = createBody({ gender: i ? 'f' : 'm', robe: ROBES[i * 3][1], weapon: i ? 'spear' : 'sword', beast: false, hat: !!i });
          b.root.position.copy(p);
          const d = pos[1 - i].clone().sub(p);
          b.root.rotation.y = Math.atan2(d.x, d.z);
          const plat = platform(1.25, 1.4); plat.position.copy(p);
          content.add(plat, b.root);
          bodies.push({ b, plain: false });
        });
        ctl.target.set(1.2, 1.0, -1.0);
        cam.position.set(-2.7, 2.2, 6.6);
        return;
      }
      if (id === 'all') {
        const row = new THREE.Group();
        WEAPONS.forEach((w, i) => {
          const o = kit.get(`w_${w}`);
          if (!o) return;
          const s = stand(o, !FLAT.includes(w));
          s.position.set((i - (WEAPONS.length - 1) / 2) * 0.62, 0, 1.2);
          row.add(s);
        });
        LEGENDS.forEach((l, i) => {
          const o = getItem(kit, `L_${l.id}`);
          if (!o) return;
          const s = stand(o, !FLAT.includes(l.kind));
          s.position.set((i - (LEGENDS.length - 1) / 2) * 0.62, 0, 2.6);
          row.add(s);
        });
        const hat = kit.get('hat');
        if (hat) { const s = stand(hat); s.position.set(-5.2, 0, 1.2); row.add(s); }
        const props: [string, number, number, number][] = [['gate', 0, -6, 1], ['lantern', -4.2, -4.6, 1], ['lantern', 4.2, -4.6, 1], ['pine_a', -7.5, -3.5, 1], ['pine_b', 7.2, -3, 1], ['rock_a', -4.8, -1.2, 1], ['rock_b', 5, -1, 1], ['rock_c', 2.8, -2.6, 0.8]];
        for (const [n, x, z, sc] of props) { const o = kit.get(n); if (o) { o.position.set(x, 0, z); o.scale.setScalar(sc); row.add(o); } }
        content.add(row);
        frame(row, new THREE.Vector3(0, 0.45, 1), 1.05);
        return;
      }
      const o = getItem(kit, id);
      if (!o) return;
      const w = kindOfItem(id);
      const up = !!w && !FLAT.includes(w);
      const s = stand(o, up);
      content.add(s);
      frame(s, w ? new THREE.Vector3(0.25, 0.15, 1) : undefined, up ? 1.15 : 1.9);
    };
    api.current = { show: (id, f) => void show(id, f), spin: true };
    (window as unknown as { __tp: unknown }).__tp = { cam, ctl, bodies: () => bodies.map((x) => x.b) }; // 자동 확인용

    const clock = new THREE.Clock();
    let raf = 0, t = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, clock.getDelta()); t += dt;
      stage.resize(el.clientWidth, el.clientHeight);
      if (api.current?.spin && !bodies.length) content.rotation.y += dt * 0.35;
      for (const { b } of bodies) {
        const f = opts!;
        const wk = f.weapon === 'palm' ? null : f.weapon?.startsWith('legend:') ? LEGENDS.find((l) => l.id === f.weapon!.slice(7))?.kind ?? null : (f.weapon as WeaponKind | null);
        const kind = kindOf(f.weapon === 'palm' ? 'palm' : wk ? 'sword' : 'fist', wk);
        const k = (t * 0.7) % 1;
        const st: BodyState = f.mode === 'attack' ? { mode: 'attack', k, kind, step: Math.floor(t * 0.7) % COMBOS[kind].length, motion: COMBOS[kind][Math.floor(t * 0.7) % COMBOS[kind].length] } : { mode: f.mode, k, kind };
        b.set(st, dt, t);
      }
      ctl.update();
      stage.render();
    };
    loop();
    return () => { cancelAnimationFrame(raf); ctl.dispose(); stage.dispose(); };
  }, []);

  useEffect(() => { api.current?.show(sel, fig); }, [sel, fig]);
  useEffect(() => { if (api.current) api.current.spin = spin; }, [spin]);

  const groups = [...new Set(ITEMS.map((i) => i.group))];
  return (
    <div className="tp-models">
      <aside className="tp-list">
        {groups.map((g) => (
          <section key={g}>
            <h4>{g}</h4>
            {ITEMS.filter((i) => i.group === g).map((i) => (
              <button key={i.id} className={sel === i.id ? 'on' : ''} disabled={!!names && !['all', 'figure', 'arena'].includes(i.id) && !names.includes(i.id) && !names.includes(`${i.id}_a`)} onClick={() => setSel(i.id)}>{i.label}</button>
            ))}
          </section>
        ))}
        <p className="muted small">끌어서 돌리고, 휠·두 손가락으로 가까이 본다. 모델 원본: scripts/blender/build_models.py</p>
      </aside>
      <div className="tp-view">
        <div ref={host} className="tp-canvas" />
        {failed && <div className="tp-note">models/kit.glb를 읽지 못했다.</div>}
        <div className="tp-ctrl">
          {sel === 'figure' ? (
            <>
              <span className="muted small">왼쪽 예전 도형 · 오른쪽 Blender</span>
              <select value={fig.weapon ?? ''} onChange={(e) => setFig({ ...fig, weapon: e.target.value || null })}>
                <option value="">맨손 (권법)</option>
                <option value="palm">맨손 (장법)</option>
                {WEAPONS.map((w) => <option key={w} value={w}>{WEAPON_TYPES[w].name}</option>)}
                {LEGENDS.map((l) => <option key={l.id} value={`legend:${l.id}`}>전설: {l.name}</option>)}
              </select>
              <select value={fig.mode} onChange={(e) => setFig({ ...fig, mode: e.target.value as Mode })}>
                {MODES.map(([m, n]) => <option key={m} value={m}>{n}</option>)}
              </select>
              <select value={fig.robe} onChange={(e) => setFig({ ...fig, robe: e.target.value })}>
                {ROBES.map(([g, c]) => <option key={g} value={c}>{g}</option>)}
              </select>
              <label><input type="checkbox" checked={fig.gender === 'f'} onChange={(e) => setFig({ ...fig, gender: e.target.checked ? 'f' : 'm' })} /> 여자</label>
              <label><input type="checkbox" checked={fig.hat} onChange={(e) => setFig({ ...fig, hat: e.target.checked })} /> 삿갓</label>
            </>
          ) : sel !== 'arena' && (
            <label><input type="checkbox" checked={spin} onChange={(e) => setSpin(e.target.checked)} /> 천천히 돌리기</label>
          )}
        </div>
      </div>
    </div>
  );
}

// ───────── 모의 전투 ─────────
type Weap = 'auto' | 'none' | WeaponKind | `legend:${string}`;
interface Side { stage: number; sect: string; weapon: Weap; gender: 'm' | 'f'; leader: boolean }
const BEAST = 'beast';

function makeFighter(r: Rng, id: string, side: Side): Person {
  const beast = side.sect === BEAST;
  const sectId = beast || !side.sect ? null : side.sect;
  const role: Person['role'] = beast ? 'beast' : side.leader && sectId ? 'leader' : sectId ? 'disciple' : 'wanderer';
  const p = makePerson(r, id, { stage: side.stage, sectId, role, age: ageForStage(r, side.stage), month: 0, gender: beast ? 'm' : side.gender });
  if (beast) p.name = '산군(山君)';
  if (role === 'leader') teachLeaderArts(p);
  if (side.weapon === 'none') { p.weapon = null; p.shield = null; }
  else if (side.weapon.startsWith('legend:')) {
    const lg = LEGENDS.find((l) => l.id === side.weapon.slice(7));
    if (lg) p.weapon = { uid: newUid(r), kind: lg.kind, grade: 4, legendId: lg.id };
  } else if (side.weapon !== 'auto') {
    p.weapon = { uid: newUid(r), kind: side.weapon as WeaponKind, grade: 2 };
    if (side.weapon === 'shield') { p.shield = p.weapon; p.weapon = null; }
  }
  return p;
}

function setupGame(me: Side, foes: Side[], mode: 'manual' | 'action' | 'auto', seed: number): { g: GameState; enemies: Person[] } {
  const g = newGame(9, { name: '시험 무인', origin: 'commoner', seed });
  hideGuide(g);
  g.settings.autosave = false; // 시험장은 저장하지 않는다
  g.settings.battleMode = mode;
  const r = new Rng(seed ^ 0x5bd1e995);
  const mine = makeFighter(r, 'tp-me', me);
  const p = g.player;
  Object.assign(p, { name: mine.name, gender: mine.gender ?? 'm', stage: mine.stage, stats: mine.stats, special: mine.special, arts: mine.arts, loadout: mine.loadout, weapon: mine.weapon, shield: mine.shield, sectId: mine.sectId, role: mine.role });
  for (const id of ['salve', 'qipill', 'dart', 'poison']) addItem(p, id, 3);
  const enemies = foes.map((f, i) => makeFighter(r, `tp-foe${i}`, f));
  return { g, enemies };
}

const SIDE0: Side = { stage: 10, sect: SECTS[0].id, weapon: 'auto', gender: 'm', leader: false };
const SIDE1: Side = { stage: 10, sect: SECTS[1]?.id ?? SECTS[0].id, weapon: 'auto', gender: 'm', leader: false };

function SideForm({ title, v, set, foe }: { title: string; v: Side; set: (s: Side) => void; foe?: boolean }) {
  const sectName = v.sect && v.sect !== BEAST ? SECT[v.sect]?.name : null;
  return (
    <fieldset className="tp-side">
      <legend>{title}</legend>
      <label>문파
        <select value={v.sect} onChange={(e) => set({ ...v, sect: e.target.value, leader: false })}>
          <option value="">무소속 낭인</option>
          {SECTS.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          {foe && <option value={BEAST}>호랑이(산군)</option>}
        </select>
      </label>
      <label>경지
        <select value={v.stage} onChange={(e) => set({ ...v, stage: Number(e.target.value) })}>
          {Array.from({ length: 27 }, (_, i) => i + 1).map((s) => <option key={s} value={s}>{realmName(s, sectName)}{sectName && realmName(s, sectName) !== realmName(s) ? ` (${realmName(s)})` : ''}</option>)}
        </select>
      </label>
      {v.sect !== BEAST && (
        <>
          <label>병기
            <select value={v.weapon} onChange={(e) => set({ ...v, weapon: e.target.value as Weap })}>
              <option value="auto">무공에 맞춰 자동</option>
              <option value="none">맨손</option>
              {(Object.keys(WEAPON_TYPES) as WeaponKind[]).map((w) => <option key={w} value={w}>{WEAPON_TYPES[w].name}</option>)}
              {LEGENDS.map((l) => <option key={l.id} value={`legend:${l.id}`}>전설: {l.name}</option>)}
            </select>
          </label>
          <label>성별
            <select value={v.gender} onChange={(e) => set({ ...v, gender: e.target.value as 'm' | 'f' })}>
              <option value="m">남</option><option value="f">여</option>
            </select>
          </label>
          {v.sect && <label className="tp-check"><input type="checkbox" checked={v.leader} onChange={(e) => set({ ...v, leader: e.target.checked })} /> 우두머리 (전용 무공)</label>}
        </>
      )}
    </fieldset>
  );
}

function MockBattle() {
  useVersion();
  const [me, setMe] = useState<Side>(SIDE0);
  const [foe, setFoe] = useState<Side>(SIDE1);
  const [count, setCount] = useState(1);
  const [mode, setMode] = useState<'manual' | 'action' | 'auto'>(() => (canAction() ? 'action' : 'manual'));
  const [result, setResult] = useState<{ r: BattleResult; names: [string, string] } | null>(null);
  const [seed, setSeed] = useState(() => (Date.now() >>> 0));

  const start = (s = seed) => {
    const { g, enemies } = setupGame(me, Array.from({ length: count }, () => foe), mode, s);
    setGame(g);
    setResult(null);
    const req: BattleRequest = {
      enemy: enemies[0], enemies: enemies.length > 1 ? enemies : undefined, title: '모의 전투',
      onDone: (r) => { setResult({ r, names: [g.player.name, enemies.length > 1 ? `${enemies[0].name} 외 ${enemies.length - 1}명` : enemies[0].name] }); },
    };
    ui.battle = { ...req, onDone: (r) => { ui.battle = null; req.onDone(r); setGame(null); } };
    setGame(g);
  };
  const again = () => { const s = (seed * 1103515245 + 12345) >>> 0; setSeed(s); start(s); };

  return (
    <div className="tp-battle">
      <div className="tp-forms">
        <SideForm title="내 쪽" v={me} set={setMe} />
        <SideForm title="상대" v={foe} set={setFoe} foe />
      </div>
      <div className="tp-opts">
        <label>상대 수
          <select value={count} onChange={(e) => setCount(Number(e.target.value))}>
            {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n === 1 ? '1:1' : `1:${n} (다대일)`}</option>)}
          </select>
        </label>
        <label>방식
          <select value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
            <option value="manual">턴제 (직접 고르기)</option>
            <option value="action" disabled={!canAction()}>액션{canAction() ? '' : ' (마우스·넓은 화면 필요)'}</option>
            <option value="auto">자동</option>
          </select>
        </label>
        <button className="btn" onClick={() => start()}>전투 시작</button>
      </div>
      <p className="muted small">상대는 매번 새로 만든다(같은 문파·경지라도 무공과 능력치가 조금씩 다르다). 금창약·선단·비표·독분을 3개씩 들고 시작한다. 기록은 저장되지 않는다.</p>
      {result && (
        <div className={`tp-result ${result.r.winner === 0 ? 'win' : 'lose'}`}>
          <b>{result.r.winner === 0 ? '승리' : '패배'}</b>
          <span>{result.names[0]} 생명력 {Math.round(result.r.hpLeft[0])}/{Math.round(result.r.maxHp[0])} · {result.names[1]} {Math.round(result.r.hpLeft[1])}/{Math.round(result.r.maxHp[1])} · {result.r.turns}합</span>
          <button className="btn sm" onClick={again}>같은 조건으로 다시</button>
        </div>
      )}
      {ui.battle && <BattleView key={seed + (result ? 1 : 0)} req={ui.battle} />}
    </div>
  );
}
