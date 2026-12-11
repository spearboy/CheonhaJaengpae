import { useEffect, useState } from 'react';
import { LEGEND, LEGENDS } from '../../data/weapons';
import { ENDINGS } from '../../core/endings';
import { age, retire } from '../../core/game';
import { HALL_SIZE, canEnterTower, deleteHall, hallList, newGamePlus, registerHall, towerCondition, towerEnemy, type HallEntry } from '../../core/meta';
import type { EndingId } from '../../core/types';
import { ART, gradeLabel, realmName } from '../uiRules';
import { Hint, Modal, artName, personRealm } from '../common';
import { Chip, Icon } from '../Icon';
import './RecordTab.css';
import { act, openBattle, saveErrorText, saveNow, setGame, showResult, toast, tryAct, useGame } from '../store';
import { ask } from '../dialog';

type Sub = 'hall' | 'tower' | 'chron' | 'legend' | 'end' | 'sys';

export function RecordTab({ onExit }: { onExit: () => void }) {
  const [sub, setSub] = useState<Sub>('chron');
  return (
    <>
      <div className="subtabs">
        {([['chron', '연대기', 'scroll'], ['hall', '전당', 'trophy'], ['tower', '탑', 'mountain'], ['legend', '전설', 'sword'], ['end', '엔딩', 'crown'], ['sys', '은거', 'meditate']] as [Sub, string, string][]).map(([id, n, ic]) => (
          <button key={id} className={sub === id ? 'on' : ''} onClick={() => setSub(id)}><Icon name={ic} size={14} /> {n}</button>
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
      <div className="between"><h3>강호 연대기</h3><button className="btn sm ghost" onClick={() => setMine(!mine)}><Icon name={mine ? 'people' : 'user'} size={14} /> {mine ? '전체' : '내 행적'}</button></div>
      <ol className="timeline">
        {list.slice(0, 200).map((c, i) => (
          <li key={i} className={`${c.major ? 'major' : ''} ${c.player ? 'mine' : ''}`}>
            <span className="tl-date">{c.month < 0 ? '옛일' : `${g.world.startYear + Math.floor(c.month / 12)}.${(c.month % 12) + 1}`}</span>
            <span className="tl-text small">{c.text}</span>
          </li>
        ))}
      </ol>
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
    let r: string | null;
    try { r = await registerHall(g, replace); } catch (e) { r = `명예의 전당에 저장하지 못했다: ${saveErrorText(e)}`; }
    if (r) toast(r, 'warn'); else { toast('명예의 전당에 새겼다', 'good'); await saveNow(); }
    reload();
  };
  return (
    <div className="section">
      <h3>명예의 전당 <span className="muted small">{hall.length}/{HALL_SIZE}</span><Hint>언제든 지금 모습을 기록할 수 있다. 엔딩을 하나 이상 본 원본 기록으로 후속 세계를 시작할 수 있다(타이틀 화면).</Hint></h3>
      <div className="row" style={{ marginBottom: 8 }}>
        <button className="btn" onClick={() => register()}><Icon name="save" size={15} /> 새 칸에 등록</button>
        {mine && <button className="btn ghost" onClick={() => register(mine.id)}><Icon name="check" size={15} /> 내 기록 갱신</button>}
      </div>
      {hall.map((h) => (
        <div key={h.id} className="card click hall-card" onClick={() => setView(h)}>
          <span className="icon-badge gold-badge"><Icon name="trophy" size={20} /></span>
          <div className="hall-body">
            <div className="between"><span className="title">{h.name}{h.nickname ? ` 「${h.nickname}」` : ''}</span><span className="muted small">{h.generation === 2 ? h.worldOf : '원본'}</span></div>
            <div className="chips">
              <Chip icon="user">{h.age}세</Chip>
              <Chip icon="qi">{realmName(h.stage)}</Chip>
              <Chip icon="sect">{h.sectName ?? '무소속'}</Chip>
              {h.endings.map((e) => <Chip key={e} icon="crown" tone="gold">{ENDINGS[e].name}</Chip>)}
            </div>
          </div>
        </div>
      ))}
      {view && (
        <Modal onClose={() => setView(null)} wide>
          <h2>{view.name}{view.title ? ` · ${view.title}` : ''}</h2>
          <div className="chips" style={{ marginBottom: 8 }}>
            <Chip icon="calendar">{view.registeredAt}</Chip><Chip icon="user">{view.age}세</Chip><Chip icon="qi">{realmName(view.stage)}</Chip>
            <Chip icon="fame">{view.fame}</Chip><Chip icon="shield">정/사 {view.alignment}</Chip><Chip icon="mountain">탑 {view.tower}층</Chip>
            {view.worldOf && <Chip icon="map">{view.worldOf}</Chip>}
          </div>
          <p><b>엔딩</b>: {view.endings.map((e) => ENDINGS[e].name).join(', ') || '행보 중'}</p>
          <p><b>칭호</b>: {view.titles.join(', ') || '없음'}</p>
          <p><b>무공</b>: {view.arts.map((a) => `${a.name}(${a.mastery})`).join(', ')}</p>
          {view.legends.length > 0 && <p><b>전설 병기</b>: {view.legends.map((l) => LEGEND[l].name).join(', ')}</p>}
          <h3 style={{ marginTop: 10 }}>생애</h3>
          {view.history.map((t, i) => <p key={i} className="small">· {t}</p>)}
          <div className="row" style={{ marginTop: 10 }}>
            <button className="btn ghost seal" onClick={async () => { if (!(await ask('이 기록을 명예의 전당에서 지운다.', { title: '기록 지우기', ok: '지운다', danger: true }))) return; const r = await deleteHall(view.id); if (r) toast(r, 'warn'); else { setView(null); reload(); } }}>지우기</button>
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
  if (!canEnterTower(p)) return <div className="section"><h3>무한의 탑</h3><div className="card locked-card"><Icon name="lock" size={28} /><span className="muted">엔딩을 보거나 명예의 전당에 오르면 열린다</span></div></div>;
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
      <h3>무한의 탑<Hint>랭킹 없이 개인 최고 층수만 남는다. 탑 안에서는 나이를 먹지 않고 다치지도 않는다. 10층마다 특수 조건 층이 나온다.</Hint></h3>
      <div className="card tower-card">
        <div className="tower-floor"><span className="muted small">최고</span><b>{p.tower.best}</b><span className="small">층</span></div>
        <div className="tower-next">
          <div className="chips">
            <Chip icon="mountain" tone="gold">{floor}층</Chip>
            <Chip icon="swords">{enemy.name}</Chip>
            <Chip icon="qi">{personRealm(enemy)}</Chip>
            {cond && <Chip icon="skull" tone="warn">{cond}</Chip>}
          </div>
          <button className="btn seal block" style={{ marginTop: 8 }} onClick={go}><Icon name="swords" size={16} /> {floor}층 도전</button>
        </div>
      </div>
    </div>
  );
}

function Legends() {
  const g = useGame()!;
  const p = g.player;
  return (
    <div className="section">
      <h3>전설 단서 일지<Hint>세계마다 하나씩만 있는 전설 병기 15자루. 단서 3개를 모으면 장소가 드러난다. 모르는 전설은 이름도 가려진다.</Hint></h3>
      {LEGENDS.map((l) => {
        const known = p.legendHeard.includes(l.id) || p.legendsSeen.includes(l.id) || g.world.legendOwner[l.id] === 'player';
        const owner = g.world.legendOwner[l.id];
        const ownerName = owner === 'player' ? '그대' : owner ? g.world.people[owner]?.name : null;
        return (
          <div key={l.id} className={`card legend-card ${known ? '' : 'unknown'}`}>
            <span className="icon-badge"><Icon name={known ? 'sword' : 'lock'} size={20} /></span>
            <div className="hall-body">
              <div className="between"><span className="title">{known ? l.name : '???'}</span><span className="clue-dots" title={`단서 ${p.legendClues[l.id] ?? 0}/3`}>{[0, 1, 2].map((i) => <i key={i} className={i < (p.legendClues[l.id] ?? 0) ? 'on' : ''} />)}</span></div>
              {known && <div className="small">{l.effectText}</div>}
              {known && <div className="chips"><Chip icon="qi">{realmName(l.reqStage)}</Chip><Chip icon={ownerName ? 'user' : 'eye'} tone={owner === 'player' ? 'good' : undefined}>{ownerName ?? '행방불명'}</Chip><Hint label="얻는 길">{l.lore} · 얻는 길: {l.howTo}</Hint></div>}
            </div>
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
      <h3>엔딩 <span className="muted small">{p.endings.length}/{Object.keys(ENDINGS).length}</span><Hint>엔딩을 봐도 게임은 계속된다. 다른 엔딩 조건을 채우면 그것도 기록된다.</Hint></h3>
      <div className="tiles ending-tiles">
        {(Object.keys(ENDINGS) as EndingId[]).map((e) => {
          const got = p.endings.includes(e);
          return (
            <div key={e} className={`tile ${got ? 'on' : 'locked'}`} title={ENDINGS[e].desc}>
              <Icon name={got ? 'crown' : 'lock'} size={24} />
              <b>{ENDINGS[e].name}</b>
              <span className="sub">{ENDINGS[e].desc}</span>
            </div>
          );
        })}
      </div>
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
      <h3>은거·회차<Hint>저장과 캐릭터 선택은 오른쪽 위 설정(톱니바퀴)에 있다.</Hint></h3>
      {p.alive && !p.retired && (
        <div className="card">
          <div className="between"><span className="row" style={{ gap: 8 }}><span className="icon-badge"><Icon name="mountain" size={20} /></span><span><b>은거</b><div className="muted small">50세부터 · '은거' 엔딩</div></span></span><button className="btn sm ghost" disabled={age(g) < 50} onClick={async () => { if (await ask('은거하면 이 인물의 행보가 끝난다. 떠나겠는가?', { title: '은거', ok: '은거한다', danger: true, icon: 'mountain' })) tryAct(retire); }}>은거</button></div>
        </div>
      )}
      {canNg && (
        <div className="card">
          <div className="row" style={{ gap: 8 }}><span className="icon-badge"><Icon name="arrow" size={20} /></span><b>같은 인물로 이어하기</b><Hint>무공 2개(핵심 1, 기본 1)를 넘기고, 경지는 절반으로, 능력치는 30%만 남는다. 명성·관계·파문 기록·성향은 초기화된다. 엔딩 기록은 이어진다.</Hint></div>
          <div className="chips" style={{ margin: '6px 0' }}><Chip icon="book">무공 2개</Chip><Chip icon="qi">경지 ½</Chip><Chip icon="muscle">능력치 30%</Chip></div>
          {!ng ? <button className="btn sm" onClick={() => setNg(true)}>준비</button> : (
            <div className="stack">
              <label className="between">핵심 무공<select value={keep[0]} onChange={(e) => setKeep([e.target.value, keep[1]])}><option value="">없음</option>{cores.map((k) => <option key={k.artId} value={k.artId}>{artName(k.artId)} ({gradeLabel(ART[k.artId])})</option>)}</select></label>
              <label className="between">기본 무공<select value={keep[1]} onChange={(e) => setKeep([keep[0], e.target.value])}><option value="">없음</option>{basics.map((k) => <option key={k.artId} value={k.artId}>{artName(k.artId)}</option>)}</select></label>
              <button className="btn seal" onClick={async () => {
                if (!(await ask('이 슬롯에서 새 삶을 시작한다. 지금 진행은 덮어쓰인다. 명예의 전당에 먼저 등록해 두자.', { title: '새 회차', ok: '시작한다', danger: true }))) return;
                const s = newGamePlus(g, g.slot, keep.filter(Boolean));
                setGame(s); await saveNow(); showResult('새로운 삶', [`${s.player.name}이(가) 다시 열다섯의 몸으로 강호에 섰다. ${realmName(s.player.stage)}에서 시작한다.`], 'good');
              }}>새 회차 시작</button>
            </div>
          )}
        </div>
      )}
      <div className="chips"><Chip icon="qi">{personRealm(p)}</Chip><Chip icon="clock">플레이 {Math.round(g.playMs / 60000)}분</Chip></div>
    </div>
  );
}
