// 게임 본 화면: 상단 막대, 시간 루프, 하단 탭, 알림·전투 모달
import { useEffect, useRef, useState } from 'react';
import { codeOf, judge, nextThreshold } from '../core/discipline';
import { age, isInjured } from '../core/game';
import { DAYS_PER_MONTH, SECT, effectiveLifespan, fmtDate, fmtMoney, monthOf } from '../core/rules';
import { REAL_SECONDS_PER_DAY, skipUntil, stepDay } from '../core/sim';
import type { GameState } from '../core/types';
import { BattleView } from './BattleView';
import { Modal, personRealm } from './common';
import { act, closeResult, refresh, saveNow, toast, toasts, ui, useGame } from './store';
import { SettingsScreen } from './SettingsScreen';
import { CharacterTab } from './tabs/CharacterTab';
import { QuestTab } from './tabs/QuestTab';
import { RecordTab } from './tabs/RecordTab';
import { TrainingTab } from './tabs/TrainingTab';
import { WorldTab } from './tabs/WorldTab';

const TABS = [
  { id: 'world', name: '강호', glyph: '江' },
  { id: 'quest', name: '의뢰', glyph: '依' },
  { id: 'train', name: '수련', glyph: '修' },
  { id: 'char', name: '인물', glyph: '人' },
  { id: 'record', name: '기록', glyph: '錄' },
] as const;
export type TabId = (typeof TABS)[number]['id'];

const SPEEDS = [1, 3, 6, 12, 18];

export function GameScreen({ onExit }: { onExit: () => void }) {
  const g = useGame();
  // 게임이 비워지면 (캐릭터 선택으로 돌아갈 때 등) 타이틀로
  useEffect(() => { if (!g) onExit(); }, [g, onExit]);
  if (!g) return null;
  return <GameView g={g} onExit={onExit} />;
}

function GameView({ g, onExit }: { g: GameState; onExit: () => void }) {
  const [tab, setTab] = useState<TabId>('world');
  const [settings, setSettings] = useState(false);
  const [skip, setSkip] = useState(false);
  useClock(g, settings || skip);
  const notice = g.notices.find((n) => n.pause);

  return (
    <div className="app paper-bg">
      <TopBar g={g} onSettings={() => setSettings(true)} onSkip={() => setSkip(true)} />
      <main className="main">
        {tab === 'world' && <WorldTab go={setTab} />}
        {tab === 'quest' && <QuestTab />}
        {tab === 'train' && <TrainingTab />}
        {tab === 'char' && <CharacterTab />}
        {tab === 'record' && <RecordTab onExit={onExit} />}
      </main>
      <nav className="tabs" aria-label="주 메뉴">
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)} aria-current={tab === t.id}>
            <span className="glyph">{t.glyph}</span>{t.name}
          </button>
        ))}
      </nav>
      <div className="toasts">{toasts.map((t) => <div key={t.id} className={`toast ${t.kind}`}>{t.text}</div>)}</div>
      {ui.battle && <BattleView req={ui.battle} />}
      {settings && <SettingsScreen onClose={() => setSettings(false)} onExit={onExit} />}
      {skip && <SkipMenu g={g} onClose={() => setSkip(false)} />}
      {!ui.battle && ui.modal && (
        <Modal kind={ui.modal.kind} onClose={closeResult}>
          <h2>{ui.modal.title}</h2>
          {ui.modal.body.map((b, i) => <p key={i}>{b}</p>)}
          <button className="btn block" style={{ marginTop: 10 }} onClick={closeResult}>확인</button>
        </Modal>
      )}
      {!ui.battle && !ui.modal && notice && (
        <Modal kind={notice.kind === 'event' ? 'event' : notice.kind} onClose={() => dismiss(notice.id)}>
          <h2>{notice.title}</h2>
          <p>{notice.body}</p>
          <button className="btn block" style={{ marginTop: 10 }} onClick={() => dismiss(notice.id)}>확인</button>
        </Modal>
      )}
    </div>
  );
}

function dismiss(id: number) {
  act((s) => {
    s.notices = s.notices.filter((n) => n.id !== id);
    if (!s.notices.some((n) => n.pause) && !ui.userPaused) s.settings.paused = false;
  });
}

/** 실시간 시계: 1배에서 게임 하루 20초. 메뉴·모달·전투 중에는 멈춘다 */
function useClock(g: GameState, menuOpen: boolean) {
  const acc = useRef(0);
  const last = useRef(performance.now());
  useEffect(() => {
    const id = setInterval(() => {
      const now = performance.now();
      const dt = (now - last.current) / 1000;
      last.current = now;
      const s = g;
      s.playMs += dt * 1000;
      const halted = menuOpen || s.settings.paused || ui.userPaused || ui.battle || ui.modal || s.notices.some((n) => n.pause) || !s.player.alive || s.player.retired;
      if (halted) { acc.current = 0; return; }
      acc.current += (dt * s.settings.speed) / REAL_SECONDS_PER_DAY;
      let stepped = false;
      while (acc.current >= 1 && !s.settings.paused) { acc.current -= 1; stepDay(s); stepped = true; }
      // 일반 알림은 토스트로 흘린다
      const quiet = s.notices.filter((n) => !n.pause);
      if (quiet.length) { s.notices = s.notices.filter((n) => n.pause); quiet.slice(-3).forEach((n) => toast(`${n.title}: ${n.body}`, n.kind === 'bad' ? 'bad' : n.kind === 'warn' ? 'warn' : n.kind === 'good' ? 'good' : 'info')); }
      if (stepped || quiet.length) refresh();
      // 자동 저장 (기본 켜짐): 게임 시간 매달
      if (stepped && s.settings.autosave !== false && s.world.day % DAYS_PER_MONTH === 0) saveNow().catch(() => {});
    }, 200);
    return () => clearInterval(id);
  }, [g, menuOpen]);
}

function TopBar({ g, onSettings, onSkip }: { g: GameState; onSettings: () => void; onSkip: () => void }) {
  const p = g.player;
  const a = age(g);
  const life = effectiveLifespan(p);
  const old = a >= 55 + p.agingShift && !p.peakLock;
  const m = p.membership;
  let warn: string | null = null;
  if (m) {
    const code = codeOf(SECT[m.sectId]);
    const j = judge(code, m.tags);
    if (j.stage > 0) warn = ['', '경고', '근신'][j.stage] ?? null;
    else for (const [t, th] of Object.entries(code.forbidden)) {
      const nt = nextThreshold(th!, m.tags[t as keyof typeof m.tags] ?? 0);
      if (nt && nt.remain === 1 && (m.tags[t as keyof typeof m.tags] ?? 0) > 0) warn = '계율 주의';
    }
  }
  const paused = g.settings.paused || ui.userPaused;
  return (
    <header className="topbar">
      <div className="who">
        <b>{p.name}</b>
        <span className={old ? 'old' : ''}>{a}세</span>
        <span>{personRealm(p)}</span>
        {p.nickname && <span className="muted small">「{p.nickname}」</span>}
      </div>
      <div className="speed" role="group" aria-label="시간 배율">
        <button className={paused ? 'on' : ''} onClick={() => { ui.userPaused = !ui.userPaused; if (!ui.userPaused) g.settings.paused = false; refresh(); }} aria-label="일시정지">{paused ? '▶' : '❚❚'}</button>
        {SPEEDS.map((v) => <button key={v} className={g.settings.speed === v && !paused ? 'on' : ''} onClick={() => { g.settings.speed = v; ui.userPaused = false; g.settings.paused = false; refresh(); }}>{v}×</button>)}
        <button onClick={() => saveNow().then(() => toast('저장했다', 'good'))} title="저장하기" aria-label="저장하기">저장</button>
        <button onClick={onSkip} title="시간 넘기기" aria-label="시간 넘기기">⏩</button>
        <button onClick={onSettings} title="설정·도감" aria-label="설정">⚙</button>
      </div>
      <div className="status-row">
        <span className="date">{fmtDate(g.world.day, g.world.startYear)}</span>
        <span className="pill">{fmtMoney(p.silver)}</span>
        <span className="pill">명성 {p.fame}</span>
        {m ? <span className="pill">{SECT[m.sectId].name}</span> : <span className="pill">무소속</span>}
        {warn && <span className="pill warn">{warn}</span>}
        {isInjured(g) && <span className="pill warn">부상 ~{fmtDate((p.injuryUntil ?? 0) * DAYS_PER_MONTH, g.world.startYear).split(' ').slice(0, 2).join(' ')}</span>}
        {p.travel && <span className="pill gold">이동 중</span>}
        {p.seclusion && <span className="pill gold">폐관 중</span>}
        {g.world.day < p.busyUntilDay && !p.travel && <span className="pill gold">{p.busyLabel} ({p.busyUntilDay - g.world.day}일)</span>}
        {life !== Infinity && a >= life - 3 && <span className="pill warn">수명 {life}세</span>}
        {!p.alive && <span className="pill warn">사망</span>}
        {p.retired && <span className="pill">은거</span>}
        <span className="muted small">{monthOf(g.world.day) % 12 === 11 ? '경매철' : ''}</span>
      </div>
    </header>
  );
}

/** 시간 넘기기: 다음 일·부상 회복·도착·일 끝·폐관 끝·한 달·일 년. 중요한 알림이 뜨면 그 자리에서 멈춘다 */
function SkipMenu({ g, onClose }: { g: GameState; onClose: () => void }) {
  const p = g.player;
  const m = Math.floor(g.world.day / DAYS_PER_MONTH);
  const opts: { label: string; hint: string; done: (s: GameState) => boolean; max: number }[] = [];
  opts.push({ label: '다음 일이 생길 때까지', hint: '사건·습격·문파 임무·깨달음 같은 알림이 뜨면 멈춘다 (최대 1년)', done: () => false, max: 360 });
  if (isInjured(g)) opts.push({ label: '부상이 나을 때까지', hint: `약 ${(p.injuryUntil ?? m) - m}개월`, done: (s) => !isInjured(s), max: ((p.injuryUntil ?? m) - m + 1) * DAYS_PER_MONTH });
  if (p.travel) opts.push({ label: '도착할 때까지', hint: `${p.travel.arriveDay - g.world.day}일`, done: (s) => !s.player.travel, max: p.travel.arriveDay - g.world.day + 1 });
  if (!p.travel && g.world.day < p.busyUntilDay) opts.push({ label: `${p.busyLabel}이(가) 끝날 때까지`, hint: `${p.busyUntilDay - g.world.day}일`, done: (s) => s.world.day >= s.player.busyUntilDay, max: p.busyUntilDay - g.world.day });
  if (p.seclusion) opts.push({ label: '폐관이 끝날 때까지', hint: `${p.seclusion.untilMonth - m}개월`, done: (s) => !s.player.seclusion, max: (p.seclusion.untilMonth - m + 1) * DAYS_PER_MONTH });
  const target = (days: number) => { const end = g.world.day + days; return (s: GameState) => s.world.day >= end; };
  opts.push({ label: '한 달 뒤로', hint: '30일', done: target(DAYS_PER_MONTH), max: DAYS_PER_MONTH });
  opts.push({ label: '일 년 뒤로', hint: '360일', done: target(DAYS_PER_MONTH * 12), max: DAYS_PER_MONTH * 12 });

  const run = (o: (typeof opts)[number]) => {
    ui.userPaused = false;
    const n = act((s) => skipUntil(s, o.done, o.max));
    onClose();
    const stopped = g.notices.some((x) => x.pause);
    toast(n ? `${n}일이 흘렀다${stopped && !o.done(g) ? ' — 일이 생겨 멈췄다' : ''}` : '넘길 시간이 없다', 'info');
    if (g.settings.autosave !== false) saveNow().catch(() => {});
  };
  return (
    <Modal onClose={onClose}>
      <h2>시간 넘기기</h2>
      <p className="muted small">넘기는 동안에도 수련·노화·세상일은 그대로 흘러간다. 중요한 알림이 뜨면 그 자리에서 멈춘다.</p>
      <div className="stack" style={{ marginTop: 8 }}>
        {opts.map((o) => (
          <button key={o.label} className="btn ghost" style={{ textAlign: 'left', whiteSpace: 'normal' }} disabled={!p.alive || p.retired} onClick={() => run(o)}>
            <div>{o.label}</div><div className="muted small">{o.hint}</div>
          </button>
        ))}
        <button className="btn sm ghost" onClick={onClose}>닫기</button>
      </div>
    </Modal>
  );
}
