import { useEffect, useState } from 'react';
import { LEGEND, LEGENDS } from '../../data/weapons';
import { ENDINGS } from '../../core/endings';
import { age, retire } from '../../core/game';
import { HALL_SIZE, canEnterTower, deleteHall, hallList, newGamePlus, registerHall, towerCondition, towerEnemy, type HallEntry } from '../../core/meta';
import type { EndingId } from '../../core/types';
import { ART, gradeLabel, realmName } from '../uiRules';
import { Modal, artName, personRealm } from '../common';
import { act, openBattle, saveNow, setGame, showResult, toast, tryAct, useGame } from '../store';

type Sub = 'hall' | 'tower' | 'chron' | 'legend' | 'end' | 'sys';

export function RecordTab({ onExit }: { onExit: () => void }) {
  const [sub, setSub] = useState<Sub>('chron');
  return (
    <>
      <div className="subtabs">
        {([['chron', '강호 연대기'], ['hall', '명예의 전당'], ['tower', '무한의 탑'], ['legend', '전설 단서'], ['end', '엔딩'], ['sys', '은거·회차']] as [Sub, string][]).map(([id, n]) => (
          <button key={id} className={sub === id ? 'on' : ''} onClick={() => setSub(id)}>{n}</button>
        ))}
      </div>
      {sub === 'chron' && <Chronicle />}
      {sub === 'hall' && <Hall />}
      {sub === 'tower' && <Tower />}
      {sub === 'legend' && <Legends />}
      {sub === 'end' && <Endings />}
      {sub === 'sys' && <System onExit={onExit} />}
    </>
  );
}

function Chronicle() {
  const g = useGame()!;
  const [mine, setMine] = useState(false);
  const list = g.world.chronicle.filter((c) => !mine || c.player);
  return (
    <div className="section">
      <div className="between"><h3>강호 연대기</h3><button className="btn sm ghost" onClick={() => setMine(!mine)}>{mine ? '전체 보기' : '내 행적만'}</button></div>
      {list.slice(0, 200).map((c, i) => (
        <p key={i} className="small" style={{ fontWeight: c.major ? 700 : 400, color: c.player ? 'var(--ink)' : 'var(--ink-2)' }}>
          <span className="muted">{c.month < 0 ? '옛일' : `${g.world.startYear + Math.floor(c.month / 12)}년 ${(c.month % 12) + 1}월`}</span> {c.text}
        </p>
      ))}
    </div>
  );
}

function Hall() {
  const g = useGame()!;
  const [hall, setHall] = useState<HallEntry[]>([]);
  const [view, setView] = useState<HallEntry | null>(null);
  const reload = () => hallList().then(setHall);
  useEffect(() => { reload(); }, []);
  const mine = hall.find((h) => h.id === g.player.hallId);
  const register = async (replace?: string) => {
    const r = await registerHall(g, replace);
    if (r) toast(r, 'warn'); else { toast('명예의 전당에 새겼다', 'good'); await saveNow(); }
    reload();
  };
  return (
    <div className="section">
      <h3>명예의 전당 ({hall.length}/{HALL_SIZE})</h3>
      <p className="muted small">언제든 지금 모습을 기록할 수 있다. 엔딩을 하나 이상 본 원본 기록으로 후속 세계를 시작할 수 있다(타이틀 화면).</p>
      <div className="row" style={{ marginBottom: 8 }}>
        <button className="btn" onClick={() => register()}>지금 모습 새 칸에 등록</button>
        {mine && <button className="btn ghost" onClick={() => register(mine.id)}>내 기존 기록 갱신</button>}
      </div>
      {hall.map((h) => (
        <div key={h.id} className="card click" onClick={() => setView(h)}>
          <div className="between"><span className="title">{h.name}{h.nickname ? ` 「${h.nickname}」` : ''}</span><span className="muted small">{h.generation === 2 ? h.worldOf : '원본'}</span></div>
          <div className="muted small">{h.age}세 · {realmName(h.stage)} · {h.sectName ?? '무소속'} · {h.endings.length ? h.endings.map((e) => ENDINGS[e].name).join(', ') : '행보 중'}</div>
        </div>
      ))}
      {view && (
        <Modal onClose={() => setView(null)} wide>
          <h2>{view.name}{view.title ? ` · ${view.title}` : ''}</h2>
          <p className="muted small">{view.registeredAt} 기록 · {view.age}세 · {realmName(view.stage)} · 명성 {view.fame} · 정/사 {view.alignment}{view.worldOf ? ` · ${view.worldOf}에서 활동` : ''}</p>
          <p><b>엔딩</b>: {view.endings.map((e) => ENDINGS[e].name).join(', ') || '행보 중'}</p>
          <p><b>칭호</b>: {view.titles.join(', ') || '없음'}</p>
          <p><b>무공</b>: {view.arts.map((a) => `${a.name}(${a.mastery})`).join(', ')}</p>
          {view.legends.length > 0 && <p><b>전설 병기</b>: {view.legends.map((l) => LEGEND[l].name).join(', ')}</p>}
          <p><b>무한의 탑</b>: {view.tower}층</p>
          <h3 style={{ marginTop: 10 }}>생애</h3>
          {view.history.map((t, i) => <p key={i} className="small">· {t}</p>)}
          <div className="row" style={{ marginTop: 10 }}>
            <button className="btn ghost seal" onClick={async () => { if (!confirm('이 기록을 지우겠는가?')) return; const r = await deleteHall(view.id); if (r) toast(r, 'warn'); else { setView(null); reload(); } }}>지우기</button>
            <button className="btn ghost" onClick={() => setView(null)}>닫기</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function Tower() {
  const g = useGame()!;
  const p = g.player;
  const floor = p.tower.best + 1;
  const cond = towerCondition(floor);
  if (!canEnterTower(p)) return <div className="section"><h3>무한의 탑</h3><p className="muted">엔딩을 보거나 명예의 전당에 오른 캐릭터만 들어갈 수 있다.</p></div>;
  const enemy = towerEnemy(floor, g.world.seed);
  const go = () => {
    const me = JSON.parse(JSON.stringify(p));
    if (cond === '내공 봉인') me.loadout.mind = null;
    if (cond === '음기 강화') me.stats.qi *= me.arts.some((k: { artId: string }) => ART[k.artId]?.natures.includes('yin')) ? 1.2 : 0.9;
    openBattle({
      self: me, enemy, title: `무한의 탑 ${floor}층${cond ? ` · ${cond}` : ''}`, allowManual: true,
      onDone: (r) => {
        act((s) => { if (r.winner === 0 && floor > s.player.tower.best) { s.player.tower.best = floor; s.player.tower.bestDays = s.world.day; } });
        showResult(`무한의 탑 ${floor}층`, [r.winner === 0 ? `${floor}층을 돌파했다. (최고 ${p.tower.best}층)` : '탑의 수호자에게 밀려났다. 탑 안에서는 다치지도 늙지도 않는다.'], r.winner === 0 ? 'good' : 'bad');
      },
    });
  };
  return (
    <div className="section">
      <h3>무한의 탑</h3>
      <p className="muted small">랭킹 없이 개인 최고 층수만 남는다. 탑 안에서는 나이를 먹지 않고 다치지도 않는다. 10층마다 특수 조건 층이 나온다.</p>
      <div className="card">
        <div>최고 기록: <b>{p.tower.best}층</b></div>
        <div className="small">다음: {floor}층 · {enemy.name} · {personRealm(enemy)}{cond ? ` · 특수 조건: ${cond}` : ''}</div>
        <button className="btn seal" style={{ marginTop: 6 }} onClick={go}>{floor}층 도전</button>
      </div>
    </div>
  );
}

function Legends() {
  const g = useGame()!;
  const p = g.player;
  return (
    <div className="section">
      <h3>전설 단서 일지</h3>
      <p className="muted small">세계마다 하나씩만 있는 전설 병기 15자루. 단서 3개를 모으면 장소가 드러난다. 모르는 전설은 이름도 가려진다.</p>
      {LEGENDS.map((l) => {
        const known = p.legendHeard.includes(l.id) || p.legendsSeen.includes(l.id) || g.world.legendOwner[l.id] === 'player';
        const owner = g.world.legendOwner[l.id];
        const ownerName = owner === 'player' ? '그대' : owner ? g.world.people[owner]?.name : null;
        return (
          <div key={l.id} className="card">
            <div className="between"><span className="title">{known ? l.name : '??? (알려지지 않은 전설)'}</span><span className="small">단서 {p.legendClues[l.id] ?? 0}/3</span></div>
            {known && <div className="small">{l.lore} · {l.effectText} · 요구 경지 {realmName(l.reqStage)}</div>}
            {known && <div className="muted small">얻는 길: {l.howTo}{ownerName ? ` · 지금 주인: ${ownerName}` : ' · 행방불명'}</div>}
          </div>
        );
      })}
    </div>
  );
}

function Endings() {
  const g = useGame()!;
  const p = g.player;
  return (
    <div className="section">
      <h3>엔딩</h3>
      <p className="muted small">엔딩을 봐도 게임은 계속된다. 다른 엔딩 조건을 채우면 그것도 기록된다.</p>
      {(Object.keys(ENDINGS) as EndingId[]).map((e) => (
        <div key={e} className="card" style={{ opacity: p.endings.includes(e) ? 1 : 0.7 }}>
          <div className="between"><b>{ENDINGS[e].name}</b>{p.endings.includes(e) && <span className="pill good">달성</span>}</div>
          <div className="muted small">{ENDINGS[e].desc}</div>
        </div>
      ))}
    </div>
  );
}

function System(_: { onExit: () => void }) {
  const g = useGame()!;
  const p = g.player;
  const [ng, setNg] = useState(false);
  const cores = p.arts.filter((k) => ART[k.artId]?.grade !== 'basic' && ART[k.artId]?.grade !== 'misc');
  const basics = p.arts.filter((k) => ART[k.artId]?.grade === 'basic' || ART[k.artId]?.grade === 'misc');
  const [keep, setKeep] = useState<[string, string]>([cores[0]?.artId ?? '', basics[0]?.artId ?? '']);
  const canNg = p.endings.length > 0 || !p.alive || p.retired;
  return (
    <div className="section stack">
      <h3>은거·회차</h3>
      <p className="muted small">저장과 캐릭터 선택은 오른쪽 위 설정(⚙)에 있다.</p>
      {p.alive && !p.retired && (
        <div className="card">
          <div className="between"><span>강호를 떠나 은거한다 (50세 이후, '은거' 엔딩)</span><button className="btn sm ghost" disabled={age(g) < 50} onClick={() => { if (confirm('은거하면 이 인물의 행보가 끝난다. 떠나겠는가?')) tryAct(retire); }}>은거</button></div>
        </div>
      )}
      {canNg && (
        <div className="card">
          <b>같은 인물로 이어하기 (회차)</b>
          <p className="muted small">무공 2개(핵심 1, 기본 1)를 넘기고, 경지는 절반으로, 능력치는 30%만 남는다. 명성·관계·파문 기록·성향은 초기화된다. 엔딩 기록은 이어진다.</p>
          {!ng ? <button className="btn sm" onClick={() => setNg(true)}>준비</button> : (
            <div className="stack">
              <label className="between">핵심 무공<select value={keep[0]} onChange={(e) => setKeep([e.target.value, keep[1]])}><option value="">없음</option>{cores.map((k) => <option key={k.artId} value={k.artId}>{artName(k.artId)} ({gradeLabel(ART[k.artId])})</option>)}</select></label>
              <label className="between">기본 무공<select value={keep[1]} onChange={(e) => setKeep([keep[0], e.target.value])}><option value="">없음</option>{basics.map((k) => <option key={k.artId} value={k.artId}>{artName(k.artId)}</option>)}</select></label>
              <button className="btn seal" onClick={async () => {
                if (!confirm('이 슬롯에서 새 삶을 시작한다. 지금 진행은 덮어쓰인다(명예의 전당에 먼저 등록해 두자).')) return;
                const s = newGamePlus(g, g.slot, keep.filter(Boolean));
                setGame(s); await saveNow(); showResult('새로운 삶', [`${s.player.name}이(가) 다시 열다섯의 몸으로 강호에 섰다. ${realmName(s.player.stage)}에서 시작한다.`], 'good');
              }}>새 회차 시작</button>
            </div>
          )}
        </div>
      )}
      <p className="muted small">지금 상태: {personRealm(p)} · 플레이 {Math.round(g.playMs / 60000)}분</p>
    </div>
  );
}
