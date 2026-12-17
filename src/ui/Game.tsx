// 게임 본 화면: 상단 막대, 시간 루프, 하단 탭, 알림·전투 모달
import { useEffect, useRef, useState } from 'react';
import { codeOf, judge, nextThreshold } from '../core/discipline';
import { age, isInjured, resolveSuccession, successionChoices, withPreset } from '../core/game';
import { guideView, hideGuide, skipGuideStep, type GuideStep } from '../core/guide';
import { DAYS_PER_MONTH, SECT, effectiveLifespan, fmtDate, fmtMoney, leaderTitle, monthOf } from '../core/rules';
import { REAL_SECONDS_PER_DAY, stepDay } from '../core/sim';
import type { GameState } from '../core/types';
import { BattleView } from './BattleView';
import { EncounterModal } from './EncounterModal';
import { AftermathModal } from './AftermathModal';
import { Emblem, Modal, personRealm } from './common';
import { asset } from './assets';
import { Chip, Icon } from './Icon';
import { act, cancelPendingSkip, closeResult, fastForward, hasPendingSkip, openBattle, refresh, resumePendingSkip, saveNow, saveStatus, showResult, toast, ui, useGame } from './store';
import { SettingsScreen } from './SettingsScreen';
import { CharacterTab } from './tabs/CharacterTab';
import { pendingBreak } from '../core/statWalls';
import { QuestTab } from './tabs/QuestTab';
import { SectTab } from './tabs/SectTab';
import { GoalBar, useActAnnounce } from './GoalBar';
import { TrainingTab } from './tabs/TrainingTab';
import { WorldTab } from './tabs/WorldTab';

const TABS = [
  { id: 'world', name: '강호', glyph: '江' },
  { id: 'quest', name: '의뢰', glyph: '依' },
  { id: 'train', name: '수련', glyph: '修' },
  { id: 'sect', name: '문파', glyph: '門' },
  { id: 'char', name: '인물', glyph: '人' },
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
  const gv = guideView(g);
  const guideTab = gv?.current && gv.current.tab !== 'skip' ? gv.current.tab : null;
  // 큰 경지를 넘었는데 아직 능력치를 안 봤으면 인물 탭에 점
  const breakTab = pendingBreak(g.player) ? 'char' : null;
  useGuideSpot(gv?.current?.id ?? null);
  useActAnnounce(g);

  return (
    <div className="app paper-bg">
      <TopBar g={g} onSettings={() => setSettings(true)} onSkip={() => setSkip(true)} />
      {/* 넓은 화면에서 강호 탭은 지도+상세 2열로 넓게, 나머지 탭은 읽기 좋은 폭으로 가운데 */}
      <main className={`main${tab === 'world' ? ' wide' : ''}`}>
        {!(gv?.current?.chapter === 1) && <GoalBar g={g} tab={tab} go={setTab} />}
        <GuideCard g={g} tab={tab} go={setTab} onSkip={() => setSkip(true)} />
        {tab === 'world' && <WorldTab go={setTab} />}
        {tab === 'quest' && <QuestTab />}
        {tab === 'train' && <TrainingTab />}
        {tab === 'sect' && <SectTab go={setTab} />}
        {tab === 'char' && <CharacterTab onExit={onExit} />}
      </main>
      <nav className="tabs" aria-label="주 메뉴">
        {TABS.map((t) => (
          <button key={t.id} className={`${tab === t.id ? 'on' : ''} ${(guideTab === t.id || breakTab === t.id) && tab !== t.id ? 'guide-dot' : ''}`} data-guide={t.id === 'sect' && tab !== 'sect' ? 'sect' : undefined} onClick={() => setTab(t.id)} aria-current={tab === t.id}>
            <span className="glyph">{t.glyph}</span>{t.name}
          </button>
        ))}
      </nav>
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
      {!ui.battle && !ui.modal && g.player.aftermath && <AftermathModal g={g} />}
      {!ui.battle && !ui.modal && !g.player.aftermath && g.player.succession && <SuccessionModal g={g} />}
      {!ui.battle && !ui.modal && !g.player.aftermath && !g.player.succession && !notice && g.player.encounter && <EncounterModal g={g} />}
      {!ui.battle && !ui.modal && !g.player.aftermath && !g.player.succession && notice && (
        <Modal kind={notice.kind === 'event' ? 'event' : notice.kind} onClose={() => dismiss(notice.id)}>
          <h2>{notice.title}</h2>
          <p>{notice.body}</p>
          <button className="btn block" style={{ marginTop: 10 }} onClick={() => dismiss(notice.id)}>확인</button>
        </Modal>
      )}
    </div>
  );
}

/** 지금 단계가 짚는 칸(data-guide에 그 단계 이름이 든 요소)에 금빛 테두리를 그린다. 창(모달)도 함께 짚도록 body에 단다 */
function useGuideSpot(id: string | null) {
  useEffect(() => {
    if (!id) return;
    document.body.dataset.guideNow = id;
    return () => { delete document.body.dataset.guideNow; };
  }, [id]);
}

const TAB_LABEL: Record<Exclude<GuideStep['tab'], 'skip'>, string> = { quest: '의뢰 탭으로', train: '수련 탭으로', world: '강호 탭으로', sect: '문파 탭으로' };

/** 화면에 보이는 짚는 칸 하나를 찾는다 */
function guideTarget(id: string): HTMLElement | null {
  for (const el of document.querySelectorAll<HTMLElement>(`[data-guide~="${id}"]`)) if (el.offsetParent || el.getClientRects().length) return el;
  return null;
}

/** 첫 플레이 가이드: 새 게임에서 할 일을 하나씩 짚어 준다. 설정에서 다시 켤 수 있다 */
function GuideCard({ g, tab, go, onSkip }: { g: GameState; tab: TabId; go: (t: TabId) => void; onSkip: () => void }) {
  const gv = guideView(g);
  if (!gv) return null;
  const close = () => { act((s) => hideGuide(s)); };
  const cur = gv.current;
  const here = cur && cur.tab === tab;
  // 짚는 칸으로 화면을 옮기고 한 번 더 번쩍이게 한다. 다른 탭이면 그 탭부터 연다
  const show = () => {
    if (!cur) return;
    if (cur.tab === 'skip') { onSkip(); return; }
    if (!here) go(cur.tab as TabId);
    setTimeout(() => {
      const el = guideTarget(cur.id);
      if (!el) return;
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      el.classList.remove('guide-flash'); void el.offsetWidth; el.classList.add('guide-flash');
      setTimeout(() => el.classList.remove('guide-flash'), 1600);
    }, here ? 0 : 80);
  };
  return (
    <section className="card guide-card" aria-label={`${gv.chapterName} 안내`}>
      <div className="between">
        <b className="guide-title"><Icon name="scroll" size={16} /> {gv.chapterName} {gv.doneCount}/{gv.steps.length}{gv.chapter === 2 && <span className="guide-ch small">2장</span>}</b>
        <button className="btn sm ghost" onClick={close} aria-label="안내 닫기">{cur ? '숨기기' : '닫기'}</button>
      </div>
      <div className="guide-track" aria-hidden><i style={{ width: `${(gv.doneCount / gv.steps.length) * 100}%` }} /></div>
      <ol className="guide-steps">
        {gv.steps.map((st) => (
          <li key={st.id} className={st.done ? 'done' : st.id === cur?.id ? 'cur' : ''}>
            {st.done ? <Icon name="check" size={13} /> : <span className="guide-num" aria-hidden />}{st.title}
          </li>
        ))}
      </ol>
      {cur ? (
        <div className="guide-now">
          <p className="small">{cur.how}</p>
          <div className="guide-acts">
            <span className="guide-where small"><span className="guide-swatch" aria-hidden />금빛 테두리: {cur.where}</span>
            <span className="row">
              {cur.tab === 'skip' ? <button className="btn sm" onClick={onSkip}><Icon name="ff" size={14} /> 시간 넘기기 열기</button>
                : <button className="btn sm" onClick={show}>{here ? '어디인지 보기' : TAB_LABEL[cur.tab]}</button>}
              {cur.chapter === 2 && <button className="btn sm ghost" onClick={() => act((s) => skipGuideStep(s, cur.id))}>건너뛰기</button>}
            </span>
          </div>
        </div>
      ) : (
        <p className="small guide-now">강호에 나설 채비가 끝났다. 이제 이름을 떨칠 차례다: 의뢰로 명성을 쌓고, 문파에서 무공을 익히고, 지도의 다른 지역을 둘러보자. 화면 위 '지금의 목표' 줄이 다음에 할 일을 알려 준다. 자세한 규칙은 설정 → 도감 → 시스템에 있다.</p>
      )}
    </section>
  );
}

/** 우두머리 계승 제안: 수락·거절 또는 따름·힘으로 제압. 고를 때까지 닫을 수 없다 */
function SuccessionModal({ g }: { g: GameState }) {
  const o = g.player.succession!;
  const sect = SECT[o.sectId], lt = leaderTitle(o.sectId);
  const prev = o.prevId ? g.world.people[o.prevId] : null;
  const rival = o.rivalId ? g.world.people[o.rivalId] : null;
  const lead = o.kind === 'heir'
    ? o.reason === 'abdicate'
      ? `늙은 ${lt} ${prev?.name ?? ''}이(가) 그대를 불러 자리를 물려주겠다고 한다.`
      : `${lt}${prev ? ` ${prev.name}` : ''}이(가) 세상을 떠났다. 장로들이 그대를 후계로 추대했다.`
    : `${lt}${prev ? ` ${prev.name}` : ''}이(가) 세상을 떠나고, ${rival?.name ?? '다른 장로'}(${rival ? personRealm(rival) : '?'})이(가) 자리를 이었다.`;
  const choose = (id: 'accept' | 'decline' | 'force') => {
    if (id === 'force' && rival) {
      openBattle({
        enemy: rival, title: `${lt} 자리 다툼`, stakes: `이기면 ${lt} 자리. 지면 중상을 입고 문파 명성을 잃는다`,
        onDone: (r) => {
          const out = act((s) => withPreset(r, () => resolveSuccession(s, 'force')));
          if (typeof out === 'string') toast(out, 'warn');
          else showResult(`${lt} 자리 다툼`, [out.text], out.won ? 'good' : 'bad');
          resume();
        },
      });
      return;
    }
    const out = act((s) => resolveSuccession(s, id));
    if (typeof out === 'string') showResult(`${sect.name} ${lt} 계승`, [out], 'event');
    resume();
  };
  const resume = () => act((s) => { if (!s.notices.some((n) => n.pause) && !s.player.aftermath && !ui.userPaused) s.settings.paused = false; });
  return (
    <Modal kind="event">
      <div className="row" style={{ gap: 10, alignItems: 'center' }}><Emblem sectId={o.sectId} size={40} /><h2 style={{ margin: 0 }}>{sect.name} {lt} 계승</h2></div>
      <p>{lead}</p>
      <div className="stack" style={{ marginTop: 8 }}>
        {successionChoices(g).map((c) => (
          <button key={c.id} className={`btn ${c.id === 'force' ? 'seal' : c.id === 'accept' ? '' : 'ghost'}`} style={{ textAlign: 'left', whiteSpace: 'normal' }} onClick={() => choose(c.id)}>
            <div>{c.label}</div><div className="small" style={{ opacity: 0.8 }}>{c.desc}</div>
          </button>
        ))}
      </div>
    </Modal>
  );
}

function dismiss(id: number) {
  act((s) => {
    s.notices = s.notices.filter((n) => n.id !== id);
    if (!s.notices.some((n) => n.pause) && !s.player.succession && !s.player.encounter && !s.player.aftermath && !ui.userPaused) s.settings.paused = false;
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
      // 시간 넘기기 도중 사건으로 멈췄다면, 사건을 다 처리한 뒤 남은 날을 이어서 넘긴다
      if (!menuOpen && resumePendingSkip()) { acc.current = 0; return; }
      const halted = menuOpen || s.settings.paused || ui.userPaused || ui.battle || ui.modal || s.player.succession || s.player.encounter || s.player.aftermath || s.notices.some((n) => n.pause) || !s.player.alive || s.player.retired;
      if (halted) { acc.current = 0; return; }
      acc.current += (dt * s.settings.speed) / REAL_SECONDS_PER_DAY;
      let stepped = false;
      while (acc.current >= 1 && !s.settings.paused) { acc.current -= 1; stepDay(s); stepped = true; }
      // 일반 알림은 토스트로 흘린다
      const quiet = s.notices.filter((n) => !n.pause);
      if (quiet.length) { s.notices = s.notices.filter((n) => n.pause); quiet.slice(-3).forEach((n) => toast(`${n.title}: ${n.body}`, n.kind === 'bad' ? 'bad' : n.kind === 'warn' ? 'warn' : n.kind === 'good' ? 'good' : 'info')); }
      if (stepped || quiet.length) refresh();
      // 자동 저장 (기본 켜짐): 게임 시간 매달
      if (stepped && s.settings.autosave !== false && s.world.day % DAYS_PER_MONTH === 0) void saveNow();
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
  const cycle = () => { const i = SPEEDS.indexOf(g.settings.speed); g.settings.speed = SPEEDS[(i + 1) % SPEEDS.length]; ui.userPaused = false; g.settings.paused = false; refresh(); };
  const face = asset('portrait-player');
  return (
    <header className="topbar">
      <div className="who">
        <div className="avatar" style={{ backgroundImage: face ? `url(${face})` : undefined }}>{m && <span className="avatar-sect"><Emblem sectId={m.sectId} size={20} /></span>}</div>
        <div className="who-text">
          <b>{p.name}{p.nickname && <span className="muted small"> 「{p.nickname}」</span>}</b>
          <span className="small"><span className="realm">{personRealm(p)}</span> · <span className={old ? 'old' : ''}>{a}세</span></span>
        </div>
      </div>
      <div className="speed" role="group" aria-label="시간">
        <button className={paused ? 'on' : ''} onClick={() => { ui.userPaused = !ui.userPaused; if (ui.userPaused && hasPendingSkip()) { cancelPendingSkip(); toast('남은 시간 넘기기를 그만두었다', 'info'); } if (!ui.userPaused) g.settings.paused = false; refresh(); }} aria-label={paused ? '시간 흐르게' : '일시정지'} title={paused ? '재생' : '일시정지'}><Icon name={paused ? 'play' : 'pause'} size={16} /></button>
        <button onClick={cycle} title="시간 배율 (누를 때마다 바뀐다)" aria-label={`시간 배율 ${g.settings.speed}배`} className="spd">{g.settings.speed}×</button>
        <button onClick={onSkip} data-guide="month" title="시간 넘기기" aria-label="시간 넘기기"><Icon name="ff" size={16} /></button>
        <button onClick={() => void saveNow(true)} title="저장하기" aria-label="저장하기"><Icon name="save" size={16} /></button>
        <button onClick={onSettings} title="설정·도감" aria-label="설정"><Icon name="gear" size={16} /></button>
      </div>
      <div className="status-row">
        <Chip icon="calendar">{fmtDate(g.world.day, g.world.startYear)}</Chip>
        <Chip icon="coin" tone="gold" title="재산">{fmtMoney(p.silver)}</Chip>
        <Chip icon="fame" title="강호 명성">{p.fame}</Chip>
        {saveStatus.failed && <Chip icon="save" tone="warn" title={`저장 실패: ${saveStatus.message}`}>저장 실패</Chip>}
        {warn && <Chip icon="skull" tone="warn">{warn}</Chip>}
        {isInjured(g) && <Chip icon="injury" tone="warn" title="부상">~{fmtDate((p.injuryUntil ?? 0) * DAYS_PER_MONTH, g.world.startYear).split(' ').slice(0, 2).join(' ')}</Chip>}
        {p.travel && <Chip icon="travel" tone="gold">이동 중</Chip>}
        {p.seclusion && <Chip icon="meditate" tone="gold">폐관</Chip>}
        {g.world.day < p.busyUntilDay && !p.travel && <Chip icon="hourglass" tone="gold">{p.busyLabel} {p.busyUntilDay - g.world.day}일</Chip>}
        {life !== Infinity && a >= life - 3 && <Chip icon="heart" tone="warn">수명 {life}세</Chip>}
        {!p.alive && <Chip icon="skull" tone="warn">사망</Chip>}
        {p.retired && <Chip icon="mountain">은거</Chip>}
        {monthOf(g.world.day) % 12 === 11 && <Chip icon="shop" tone="gold">경매철</Chip>}
      </div>
    </header>
  );
}

/** 시간 넘기기: 다음 일·부상 회복·도착·일 끝·폐관 끝·한 달·일 년. 중요한 알림이 뜨면 그 자리에서 멈춘다 */
function SkipMenu({ g, onClose }: { g: GameState; onClose: () => void }) {
  const p = g.player;
  const m = Math.floor(g.world.day / DAYS_PER_MONTH);
  const opts: { label: string; hint: string; done: (s: GameState) => boolean; max: number; resume?: boolean }[] = [];
  opts.push({ label: '다음 일이 생길 때까지', hint: '사건·습격·문파 임무·깨달음 같은 알림이 뜨면 멈춘다 (최대 1년)', done: () => false, max: 360, resume: false });
  if (isInjured(g)) opts.push({ label: '부상이 나을 때까지', hint: `약 ${(p.injuryUntil ?? m) - m}개월`, done: (s) => !isInjured(s), max: ((p.injuryUntil ?? m) - m + 1) * DAYS_PER_MONTH });
  if (p.travel) opts.push({ label: '도착할 때까지', hint: `${p.travel.arriveDay - g.world.day}일`, done: (s) => !s.player.travel, max: p.travel.arriveDay - g.world.day + 1 });
  if (!p.travel && g.world.day < p.busyUntilDay) opts.push({ label: `${p.busyLabel}이(가) 끝날 때까지`, hint: `${p.busyUntilDay - g.world.day}일`, done: (s) => s.world.day >= s.player.busyUntilDay, max: p.busyUntilDay - g.world.day });
  if (p.seclusion) opts.push({ label: '폐관이 끝날 때까지', hint: `${p.seclusion.untilMonth - m}개월`, done: (s) => !s.player.seclusion, max: (p.seclusion.untilMonth - m + 1) * DAYS_PER_MONTH });
  const target = (days: number) => { const end = g.world.day + days; return (s: GameState) => s.world.day >= end; };
  opts.push({ label: '한 달 뒤로', hint: '30일', done: target(DAYS_PER_MONTH), max: DAYS_PER_MONTH });
  opts.push({ label: '일 년 뒤로', hint: '360일', done: target(DAYS_PER_MONTH * 12), max: DAYS_PER_MONTH * 12 });

  const run = (o: (typeof opts)[number]) => {
    onClose();
    fastForward(o.done, o.max, { resume: o.resume });
  };
  return (
    <Modal onClose={onClose}>
      <h2>시간 넘기기</h2>
      <p className="muted small">넘기는 동안에도 수련·노화·세상일은 그대로 흘러간다. 중요한 알림이 뜨면 그 자리에서 멈추고, 그 일을 처리하면 남은 시간을 이어서 넘긴다 (일시정지를 누르면 그만둔다).</p>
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
