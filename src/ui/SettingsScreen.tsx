// 설정: 저장, 캐릭터 선택으로 돌아가기, 도감, 시스템 설명
import { canAction } from './BattleView';
import { useRef, useState } from 'react';
import { GRADE_MULT, GRADE_NAMES, GRADE_PRICE, LEGENDS, WEAPON_TYPES } from '../data/weapons';
import { REGION, REGIONS } from '../data/world';
import { TAG_NAMES, codeOf } from '../core/discipline';
import { ENDINGS } from '../core/endings';
import { hideGuide, showGuide } from '../core/guide';
import { EVENT_DEFS } from '../core/events';
import { exportSaveText, importSaveText, saveGame } from '../core/meta';
import { flushCloud } from '../cloud/cloud';
import { moveStats } from '../core/moves';
import type { ArtData, ArtTrait, EndingId, Tag } from '../core/types';
import { GRADE_FILTER_NAMES, filterArts, type ArtCategory, type GradeFilter } from '../core/artCategory';
import { ArtCategoryBar } from './ArtCategoryBar';
import { ALIGN_NAMES, ARTS, FAMILY_NAMES, NATURE_NAMES, REALMS, SECTS, STAGE_MONTHS, gradeLabel, realmName, statCap, TRAITS, SECT as SECT_BY_ID } from './uiRules';
import { Emblem, Hint, Modal } from './common';
import { Icon } from './Icon';
import './SettingsScreen.css';
import { refresh, saveErrorText, saveNow, saveStatus, setGame, toast, useGame } from './store';
import { ask, askChoice } from './dialog';

type Page = 'main' | 'sects' | 'arts' | 'weapons' | 'legends' | 'regions' | 'events' | 'system';

export function SettingsScreen({ onClose, onExit }: { onClose: () => void; onExit: () => void }) {
  const g = useGame()!;
  const [page, setPage] = useState<Page>('main');
  const fileRef = useRef<HTMLInputElement>(null);

  const exportSave = () => {
    const blob = new Blob([exportSaveText(g)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `천하쟁패-${g.player.name}-${g.world.startYear + Math.floor(g.world.day / 360)}년.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const importSave = async (f: File) => {
    let data;
    try { data = importSaveText(await f.text(), g.slot); } catch (e) { toast(`불러오지 못했다: ${(e as Error).message}`, 'bad'); return; }
    if (!(await ask(`'${data.player.name}'의 세이브를 지금 슬롯(${g.slot + 1}번)에 불러온다. 지금 진행은 덮어쓰인다.`, { title: '세이브 불러오기', ok: '불러온다', danger: true }))) return;
    try { await saveGame(data); } catch (e) { toast(`불러온 세이브를 저장하지 못했다: ${saveErrorText(e)}`, 'bad'); return; }
    setGame(data);
    toast('세이브 파일을 불러왔다', 'good');
    onClose();
  };

  const back = page !== 'main' && <button className="btn sm ghost" onClick={() => setPage('main')} aria-label="설정으로"><Icon name="back" size={15} /></button>;
  return (
    <Modal onClose={onClose} wide>
      <div className="between" style={{ marginBottom: 10 }}>
        <div className="row">{back}<h2 style={{ margin: 0 }}>{page !== 'main' && <Icon name={PAGE_ICON[page]} size={20} />} {page === 'main' ? '설정' : PAGE_NAMES[page]}</h2></div>
        <button className="btn sm ghost" onClick={onClose} aria-label="닫기">닫기</button>
      </div>
      {page === 'main' && (
        <div className="stack">
          <div className="set-group">
            <div className="set-row">
              <span className="icon-badge"><Icon name="swords" size={20} /></span>
              <div className="set-label">전투 기본<Hint>턴제가 기준이다(난이도는 턴제로 맞춘다). 액션은 마우스가 있는 넓은 화면에서 같은 싸움을 직접 조종하는 방법이고, 자동은 결과만 본다. 전투 중에도 버튼 하나로 바꿀 수 있다.</Hint></div>
              <div className="seg" style={{ flex: 'none' }}>
                <button className={g.settings.battleMode !== 'auto' && g.settings.battleMode !== 'action' ? 'on' : ''} onClick={() => { g.settings.battleMode = 'manual'; refresh(); void saveNow(); }}>턴제</button>
                <button className={g.settings.battleMode === 'auto' ? 'on' : ''} onClick={() => { g.settings.battleMode = 'auto'; refresh(); void saveNow(); }}>자동</button>
                {canAction() && <button className={g.settings.battleMode === 'action' ? 'on' : ''} onClick={() => { g.settings.battleMode = 'action'; refresh(); void saveNow(); }}>액션</button>}
              </div>
            </div>
            <div className="set-row">
              <span className="icon-badge"><Icon name="ff" size={20} /></span>
              <div className="set-label">약한 상대는 자동<Hint>상대가 모두 내 경지보다 한 경지 이상 아래면 전투 기본과 상관없이 자동으로 싸운다. 생사결은 예외. 싸우는 중에 '수동 전투로'를 누르면 직접 싸울 수 있다.</Hint></div>
              <button className={`btn sm ${g.settings.autoWeak !== false ? 'jade' : 'ghost'}`} role="switch" aria-checked={g.settings.autoWeak !== false} onClick={() => { g.settings.autoWeak = g.settings.autoWeak === false; refresh(); void saveNow(); }}>{g.settings.autoWeak !== false ? '켜짐' : '꺼짐'}</button>
            </div>
            <div className="set-row">
              <span className="icon-badge"><Icon name="save" size={20} /></span>
              <div className="set-label">자동 저장<Hint>켜 두면 게임 시간으로 매달, 그리고 행동할 때마다 저장한다. 저장은 이 브라우저 안에 남는다. 브라우저 데이터를 지우면 사라지니 가끔 파일로 내보내 두자.</Hint></div>
              <button className={`btn sm ${g.settings.autosave !== false ? 'jade' : 'ghost'}`} role="switch" aria-checked={g.settings.autosave !== false}
                onClick={() => { g.settings.autosave = g.settings.autosave === false; refresh(); void saveNow(); }}>
                {g.settings.autosave !== false ? '켜짐' : '꺼짐'}
              </button>
            </div>
            {saveStatus.failed && <p className="small" role="alert" style={{ color: 'var(--danger)', margin: '4px 0' }}>저장하지 못하고 있다: {saveStatus.message}. 진행을 잃지 않으려면 파일로 내보내 두자.</p>}
            <div className="set-row">
              <span className="icon-badge"><Icon name="scroll" size={20} /></span>
              <div className="set-label">첫걸음 안내<Hint>화면 위에 의뢰·수련·시간 넘기기를 차례로 짚어 주는 안내를 띄운다</Hint></div>
              <button className={`btn sm ${g.guide && !g.guide.hidden ? 'jade' : 'ghost'}`} role="switch" aria-checked={!!g.guide && !g.guide.hidden}
                onClick={() => { if (g.guide && !g.guide.hidden) hideGuide(g); else showGuide(g); refresh(); saveNow(); }}>
                {g.guide && !g.guide.hidden ? '켜짐' : '꺼짐'}
              </button>
            </div>
            <div className="tiles set-tiles">
              <button className="tile" onClick={async () => { if (await saveNow(true)) void flushCloud(); }}><Icon name="save" size={22} />저장하기</button>
              <button className="tile" onClick={exportSave}><Icon name="arrow" size={22} style={{ transform: 'rotate(90deg)' }} />파일로 내보내기</button>
              <button className="tile" onClick={() => fileRef.current?.click()}><Icon name="arrow" size={22} style={{ transform: 'rotate(-90deg)' }} />파일 불러오기</button>
              <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) importSave(f); e.target.value = ''; }} />
            </div>
          </div>
          <div className="set-group">
            <h3 className="set-head"><Icon name="book" size={18} /> 도감</h3>
            <div className="tiles">
              {(['sects', 'arts', 'weapons', 'legends', 'regions', 'events', 'system'] as Page[]).map((p) => (
                <button key={p} className="tile" onClick={() => setPage(p)}><Icon name={PAGE_ICON[p]} size={22} />{PAGE_NAMES[p]}</button>
              ))}
            </div>
          </div>
          <button className="btn seal block" onClick={async () => {
            if (g.settings.autosave === false) {
              const r = await askChoice('자동 저장이 꺼져 있다. 저장하고 돌아가겠는가?', { title: '캐릭터 선택으로', ok: '저장하고 돌아가기', cancel: '저장하지 않고 돌아가기' });
              if (r === null) return;
              if (r === false) { setGame(null); onExit(); return; }
            }
            if (!(await saveNow()) && !(await ask('저장에 실패했다. 마지막으로 저장된 뒤의 진행은 사라진다. 먼저 파일로 내보내 두는 편이 좋다.', { title: '그래도 돌아가겠는가?', ok: '저장 없이 돌아가기', cancel: '남는다', danger: true }))) return;
            setGame(null); onExit();
          }}><Icon name="exit" size={16} /> 캐릭터 선택으로</button>
        </div>
      )}
      {page === 'sects' && <SectsGuide />}
      {page === 'arts' && <ArtsGuide />}
      {page === 'weapons' && <WeaponsGuide />}
      {page === 'legends' && <LegendsGuide />}
      {page === 'regions' && <RegionsGuide />}
      {page === 'events' && <EventsGuide />}
      {page === 'system' && <SystemGuide />}
    </Modal>
  );
}

const PAGE_ICON: Record<Page, string> = {
  main: 'gear', sects: 'sect', arts: 'scroll', weapons: 'sword', legends: 'crown', regions: 'map', events: 'calendar', system: 'info',
};
const PAGE_NAMES: Record<Page, string> = {
  main: '설정', sects: '문파 도감', arts: '무공 도감', weapons: '병기 도감', legends: '전설 병기', regions: '지역 도감', events: '강호 대사', system: '시스템 설명',
};

function SectsGuide() {
  const [f, setF] = useState('all');
  const [open, setOpen] = useState<string | null>(null);
  return (
    <>
      <div className="seg" style={{ marginBottom: 8 }}>
        {['all', 'orthodox', 'unorthodox', 'demonic', 'neutral', 'outland', 'imperial'].map((x) => <button key={x} className={f === x ? 'on' : ''} onClick={() => setF(x)}>{x === 'all' ? '전체' : ALIGN_NAMES[x as keyof typeof ALIGN_NAMES]}</button>)}
      </div>
      {SECTS.filter((s) => f === 'all' || s.align === f).map((s) => {
        const code = codeOf(s);
        const arts = ARTS.filter((a) => a.sectId === s.id);
        const region = REGIONS.find((r) => r.sects.includes(s.name));
        return (
          <div key={s.id} className="card click" onClick={() => setOpen(open === s.id ? null : s.id)}>
            <div className="row">
              <Emblem sectId={s.id} size={36} />
              <div style={{ flex: 1 }}>
                <div className="between"><b>{s.name}</b><span className="muted small">{ALIGN_NAMES[s.align]} · {region?.name ?? '위치 불명'}</span></div>
                <div className="small">{s.intro || s.desc}</div>
              </div>
            </div>
            {open === s.id && (
              <div className="small" style={{ marginTop: 6 }}>
                <p><b>어울리는 플레이</b>: {s.fits || '—'} · <b>문파 칭호</b>: {s.title || '—'}</p>
                <p><b>장려</b>: {code.encouraged.map((t) => TAG_NAMES[t]).join(', ')}</p>
                <p><b>금지</b>: {(Object.entries(code.forbidden) as [Tag, (number | null)[]][]).map(([t, th]) => `${TAG_NAMES[t]}(${th.map((x) => x ?? '-').join('/')})`).join(', ')}</p>
                <p><b>무공</b>: {arts.map((a) => `${a.name}(${gradeLabel(a)})`).join(', ')}</p>
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}

function ArtsGuide() {
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<ArtCategory>('all');
  const [grade, setGrade] = useState<GradeFilter>('all');
  const [trait, setTrait] = useState<ArtTrait | 'all' | 'none'>('all');
  const [align, setAlign] = useState<string>('all');
  const [open, setOpen] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const sectName = (a: ArtData) => (a.sectId ? SECT_BY_ID[a.sectId]?.name ?? '' : '잡기');
  const pool = ARTS.filter((a) => align === 'all' || (align === 'misc' ? !a.sectId : a.sectId && SECT_BY_ID[a.sectId]?.align === align));
  const base = filterArts(pool, { cat: 'all', grade, trait, q, sectName });
  const list = filterArts(base, { cat });
  const LIMIT = 150;
  return (
    <>
      <input type="text" placeholder="무공·문파·특성 이름으로 찾기" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: '100%', marginBottom: 8 }} aria-label="무공 검색" />
      <ArtCategoryBar arts={base} value={cat} onChange={setCat} />
      <div className="art-filters">
        <select aria-label="세력" value={align} onChange={(e) => setAlign(e.target.value)}>
          <option value="all">모든 세력</option>
          {Object.entries(ALIGN_NAMES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          <option value="misc">잡기(문파 없음)</option>
        </select>
        <select aria-label="등급" value={grade} onChange={(e) => setGrade(e.target.value as GradeFilter)}>
          {(Object.keys(GRADE_FILTER_NAMES) as GradeFilter[]).map((k) => <option key={k} value={k}>{GRADE_FILTER_NAMES[k]}</option>)}
        </select>
        <select aria-label="특성" value={trait} onChange={(e) => setTrait(e.target.value as ArtTrait | 'all' | 'none')}>
          <option value="all">모든 특성</option>
          <option value="none">특성 없음</option>
          {(Object.keys(TRAITS) as ArtTrait[]).map((k) => <option key={k} value={k}>{TRAITS[k].name}</option>)}
        </select>
      </div>
      <div className="muted small" style={{ marginBottom: 6 }}>{list.length}개{list.length > LIMIT && !more ? ` 중 ${LIMIT}개 표시` : ''}</div>
      <Hint label="위력 기준">위력: 잡기 0.8 · 기본 1.0 · 핵심 1.2~1.3 · 비전 1.4 (극성 기준, 입문은 85%). 심법은 위력 대신 내공 성장 배율.</Hint>
      {(more ? list : list.slice(0, LIMIT)).map((a) => (
        <div key={a.id} className="card click" onClick={() => setOpen(open === a.id ? null : a.id)}>
          <div className="between"><b>{a.name}</b><span className="muted small">{a.sectId ? SECTS.find((s) => s.id === a.sectId)?.name : '잡기'} · {FAMILY_NAMES[a.family]} · {gradeLabel(a)}{a.trait ? ` · ${TRAITS[a.trait].name}` : ''}</span></div>
          <div className="small">{a.desc}</div>
          {open === a.id && (
            <div className="small" style={{ marginTop: 4 }}>
              <p>성질: {a.natures.map((n) => NATURE_NAMES[n]).join('·') || '없음'} · {a.family === 'mind' ? `내공 성장 ×${a.power}` : `위력 ${a.power}`}</p>
              {a.trait && <p>특성 <b>{TRAITS[a.trait].name}</b>: {TRAITS[a.trait].desc}</p>}
              {moveStats(a, 100).map((m) => <p key={m.name}>「{m.name}」 {m.tier === 'move' ? '초식' : m.tier === 'finisher' ? '절초' : '비기'} · 위력 {m.power.toFixed(2)}× · 명중 {Math.round(m.acc * 100)}%</p>)}
            </div>
          )}
        </div>
      ))}
      {list.length > LIMIT && !more && <button className="btn sm ghost" onClick={() => setMore(true)}>나머지 {list.length - LIMIT}개 더 보기</button>}
    </>
  );
}

function WeaponsGuide() {
  return (
    <>
      <table className="stats">
        <thead><tr><th>병기</th><th>맞는 무공</th><th>공격</th><th>속도</th><th>그 밖</th></tr></thead>
        <tbody>
          {Object.values(WEAPON_TYPES).map((w) => (
            <tr key={w.kind}>
              <td>{w.name}{w.twoHanded ? ' (양손)' : ''}</td>
              <td className="small">{w.fits.map((f) => FAMILY_NAMES[f]).join('·') || '보조'}</td>
              <td className="num">{w.atk ? `×${w.atk}` : '—'}</td><td className="num">×{w.speed}</td>
              <td className="small">{[w.crit && `치명 +${w.crit}%p`, w.critDmg && `치명 피해 +${w.critDmg}%p`, w.evade && `회피 +${w.evade}%p`, w.dmgTaken && `받는 피해 −${w.dmgTaken * 100}%`].filter(Boolean).join(', ') || w.desc}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3 style={{ marginTop: 12 }}>등급</h3>
      <table className="stats"><tbody>
        {GRADE_NAMES.map((n, i) => <tr key={n}><td>{n}</td><td className="num">×{GRADE_MULT[i]}</td><td className="small">{GRADE_PRICE[i] ? `약 ${GRADE_PRICE[i]} 은자` : i === 3 ? '상점에 없음 (경매·하사)' : '값을 매길 수 없음'}</td></tr>)}
      </tbody></table>
      <p className="muted small">무공 계열과 맞지 않는 병기는 효과가 없다. 양손 병기는 방패와 함께 들 수 없다. 문파에서 받은 병기는 파문 시 몰수된다. 내구도는 없다.</p>
    </>
  );
}

function LegendsGuide() {
  const g = useGame()!;
  return (
    <>
      <Hint>세계마다 하나씩, 모두 15자루. 요구 경지 미만이면 봉인되어 신병이기처럼만 작동한다. 알게 된 전설만 이름이 보인다.</Hint>
      {LEGENDS.map((l) => {
        const known = g.player.legendHeard.includes(l.id) || g.player.legendsSeen.includes(l.id) || g.world.legendOwner[l.id] === 'player';
        return (
          <div key={l.id} className="card">
            <Icon name={known ? 'sword' : 'lock'} size={15} /> <b>{known ? l.name : '??? '}</b> <span className="muted small">{WEAPON_TYPES[l.kind].name} · 요구 {realmName(l.reqStage)}</span>
            {known ? <div className="small">{l.lore}. {l.effectText}</div> : <div className="muted small">소문을 들어야 알 수 있다.</div>}
          </div>
        );
      })}
    </>
  );
}

function RegionsGuide() {
  return (
    <>
      {REGIONS.map((r) => (
        <div key={r.id} className="card">
          <div className="between"><b>{r.name}{r.outland ? ' (새외)' : ''}</b><span className="muted small">{r.feature}</span></div>
          <div className="small">문파: {r.sects.join(', ') || '없음'}</div>
          <div className="muted small">이웃: {Object.entries(r.links).map(([id, d]) => `${REGION[id].name} ${d}일`).join(' · ')}</div>
        </div>
      ))}
      <p className="muted small">소요파는 해마다 무작위 지역을 떠돌고, 천외천은 천하십대고수에게 오는 초대장으로, 무명곡은 기연으로만 찾아갈 수 있다.</p>
    </>
  );
}

function EventsGuide() {
  return (
    <>
      <Hint>해마다 한 번 판정한다. 발생 확률 = 기본 확률 × (1 + 강호 긴장도 ÷ 50). 대형 사건은 동시에 하나만, 끝난 뒤 3년은 다시 일어나지 않는다.</Hint>
      {EVENT_DEFS.map((e) => (
        <div key={e.id} className="card">
          <div className="between"><b>{e.name}</b><span className="muted small">{{ major: '대형', medium: '중형', minor: '소형' }[e.size]} · 연 {Math.round(e.base * 100)}%</span></div>
          <div className="small">{e.start.replace(/\{.+?\}/g, '…')}</div>
          <div className="muted small">역할: {e.roles.map((r) => r.text).join(' / ')}</div>
        </div>
      ))}
      <div className="card"><b>무림대회</b> <span className="muted small">5년마다 하남. 비무 3연승이면 우승.</span></div>
      <div className="card"><b>천하십대고수 개편</b> <span className="muted small">매년 첫 달.</span></div>
    </>
  );
}

const SYS_ICON: Record<string, string> = { '한평생의 세 막': 'scroll', 시간: 'clock', '경지와 수련': 'qi', 전투: 'swords', '문파·계율·파문': 'sect', '상반 무공과 기연': 'luck', '나이·노화·수명': 'hourglass', '엔딩과 그 뒤': 'crown' };

function SystemGuide() {
  const sec = (t: string, body: React.ReactNode) => <div className="section"><h3><Icon name={SYS_ICON[t] ?? 'info'} size={17} /> {t}</h3><div className="small stack">{body}</div></div>;
  return (
    <>
      {sec('한평생의 세 막', <>
        <p>이 게임은 이름 없는 무인이 한 문파의 정점에 올라, 그 문파로 천하를 쟁패하는 한평생이다. 화면 위 '지금의 목표' 줄이 지금 막과 할 일을 보여 준다.</p>
        <p><b>1막 성장</b>: 문파에 들어 문파 명성 200에 핵심 제자, 600에 장로급. <b>2막 계승</b>: 장로급이 되면 우두머리의 후계 후보. 우두머리가 죽거나 70세를 넘으면 장로 가운데 경지가 가장 높은 이에게 자리가 간다. 사파·마교·새외는 힘으로 빼앗을 수 있다. <b>3막 쟁패</b>: 우두머리가 되면 공성으로 다른 문파를 복속해 천하통일에 도전한다.</p>
        <p>나이와 수명이 세 막을 꿰는 마감이다. 문파 없이 떠돌거나 다른 엔딩을 노려도 된다.</p>
      </>)}
      {sec('시간', <>
        <p>1배에서 현실 10분이 게임 한 달(하루 약 20초). 배율은 1·3·6·12·18배. 메뉴·선택지·전투 중에는 시간이 멈춘다.</p>
        <p>폐관수련·이동·회복은 기간을 정하고 흘려보내며, 그 사이 큰 사건이 생기면 멈춰서 알린다.</p>
      </>)}
      {sec('경지와 수련', <>
        <p>경지 9개({REALMS.join('·')}) × 초입·완숙·극 = 27단계. 단계마다 능력치 상한이 2%씩 오른다 (지금 상한 = 100 × 1.02^단계, 예: 절정 극 {Math.round(statCap(12))}).</p>
        <p>단계당 기본 수련 기간: {REALMS.map((r, i) => `${r} ${STAGE_MONTHS[i]}개월`).join(', ')}. 실제 기간 = 기본 ÷ (재능 × 심법 배율).</p>
        <p>새 경지의 초입으로 넘어갈 때는 깨달음 판정이 필요하다: 매달 (5% + 지식÷20 %) × (1 − 0.08 × 경지 순번).</p>
        <p>숙련도 0~100. 입문 85% 위력에서 극성 100%로. 비전은 절정부터 대성, 화경부터 극성까지, 핵심 상위는 절정부터 극성까지 익힐 수 있다.</p>
      </>)}
      {sec('전투', <>
        <p>기본은 수동 전투. 내 차례마다 공격·아이템·회피·방어를 고른다. 전투 화면의 '자동 전투로' 버튼이나 설정의 '전투 기본 방식'으로 자동 전투로 바꿀 수 있다.</p>
        <p>생명력 = 체력×3 + 내공×1.5. 공격력 = 무공 위력 × (주 능력치×0.8 + 보조×0.2) × 초식 위력. 피해 감소 = (체력×0.3+내공×0.7) ÷ (그 값+500), 최대 75%.</p>
        <p>초식: 위력 0.85~1.0배, 명중 92~100%. 절초: 1.25~1.4배, 명중 78~86%, 쓰고 나면 두 차례 쉰다. 비기: 숙련도에 따라 1.15~1.65배, 명중 70%, 한 전투에 한 번.</p>
        <p>회피 자세는 민첩에 비례해 다음 공격을 피할 확률을, 방어 자세는 체력·내공에 비례해 다음 피해를 줄인다.</p>
        <p>치명 = 5% + 감각÷20 − 상대 경계÷20. 치명 피해 = 150% + 직감÷10 − 상대 강골÷10. 회피 = 기감÷20 − 상대 감각÷40. 높은 경지는 단계 차이마다 피해 ×1.02.</p>
        <p>일반 전투에서 지면 중상과 기절(1~6개월). '생사결'로 표시된 전투에서만 죽는다.</p>
      </>)}
      {sec('문파·계율·파문', <>
        <p>문파에 들면 그 문파 무공만 배울 수 있다. 핵심 무공은 문파 명성 100, 핵심 상위 300, 비전 700과 장로급이 필요하다.</p>
        <p>핵심 무공을 배우기 전에는 하산할 수 있다. 배운 뒤에는 떠나는 길이 파문뿐이다.</p>
        <p>모든 행동에 태그가 붙고 문파마다 금지 태그의 경고·근신·파문·즉시 파문 기준이 있다. 문파 탭 '내 문파'에서 누적 수치를 볼 수 있다.</p>
        <p>파문되면 그 문파에서 배운 무공과 하사받은 병기를 몰수당한다. 능력치와 경지는 남는다. 재가입은 공덕(속죄)과 시련을 거쳐 같은 문파당 두 번까지.</p>
      </>)}
      {sec('상반 무공과 기연', <>
        <p>음/양, 정/마, 불가/마는 서로 상반된다. 상반 심법은 성공 5% + 지식÷50 + 행운÷50 (최대 60%), 실패하면 주화입마. 초식 무공이 심법과 상반되면 위력이 30% 준다.</p>
        <p>기연 확률 = 2% + 행운÷50 (%), 탐색 의뢰는 3배. 판정은 시드로 고정되어 다시 불러와도 바뀌지 않는다.</p>
      </>)}
      {sec('나이·노화·수명', <>
        <p>15세 시작. 55세부터 해마다 몸 능력치(체력·근력·민첩)가 (1% + 0.1%p×(나이−55)) × 경지 계수만큼 준다. 화경 0.3, 현경 0.15, 생사경 0.05, 등선은 늙지 않는다.</p>
        <p>50세부터 노련함으로 특수 능력치가 해마다 4씩(최대 +80) 오른다. 수명은 60~80세, 화경 +20, 현경 +40, 생사경 +70년.</p>
      </>)}
      {sec('엔딩과 그 뒤', <>
        {(Object.keys(ENDINGS) as EndingId[]).map((e) => <p key={e}><b>{ENDINGS[e].name}</b>: {ENDINGS[e].desc}</p>)}
        <p>엔딩 뒤에도 계속할 수 있다. 명예의 전당(10칸)에 기록하고, 같은 인물로 회차를 잇거나, 원본이 NPC로 나오는 30년 뒤 후속 세계를 시작할 수 있다. 무한의 탑은 엔딩을 본 인물이 도전한다.</p>
      </>)}
      <p className="muted small">경지 이름 예: {realmName(12)} / 천마신교 {realmName(12, '천마신교')} / 혈교 {realmName(12, '혈교')}</p>
    </>
  );
}
