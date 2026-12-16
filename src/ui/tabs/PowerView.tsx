// 강호 세력도: 진영별 판도, 문파 세력 순위, 그대(의 문파)를 대하는 태도
import { useState } from 'react';
import { REGION } from '../../data/world';
import {
  ATTITUDE_NAME, BLOCS, BLOC_NAME, TIER_NAME, blocShares, cloutOf, powerTable, stanceOf, type Attitude, type Bloc, type SectPower, type Stance,
} from '../../core/power';
import { SECT, leaderTitle } from '../uiRules';
import { Emblem, GROUP_COLOR, Hint } from '../common';
import { Chip, Icon } from '../Icon';
import { useGame } from '../store';
import './PowerView.css';

/** 진영 색: 문양 테두리 색과 맞춘다 */
export const BLOC_COLOR: Record<Bloc, string> = {
  orthodox: GROUP_COLOR.orthodox, unorthodox: GROUP_COLOR.unorthodox, demonic: GROUP_COLOR.demonic, neutral: GROUP_COLOR.neutral, outland: GROUP_COLOR.outland, imperial: GROUP_COLOR.imperial,
};
const ATT_TONE: Record<Attitude, 'good' | 'warn' | undefined> = { welcome: 'good', friendly: 'good', neutral: undefined, cold: 'warn', hostile: 'warn' };
const ATT_ICON: Record<Attitude, string> = { welcome: 'heart', friendly: 'check', neutral: 'user', cold: 'eye', hostile: 'swords' };
const pct = (x: number) => `${(x * 100).toFixed(x < 0.1 ? 1 : 0)}%`;

export function AttitudeChip({ stance }: { stance: Stance }) {
  return (
    <Chip icon={ATT_ICON[stance.attitude]} tone={ATT_TONE[stance.attitude]} title={stance.reasons.join(' · ')}>
      {ATTITUDE_NAME[stance.attitude]}
    </Chip>
  );
}

/** 진영별 천하 영향력 막대 */
export function BlocBar() {
  const g = useGame()!;
  const shares = blocShares(g.world, g.player);
  return (
    <div className="pw-blocs">
      <div className="pw-stack" role="img" aria-label={shares.map((b) => `${BLOC_NAME[b.bloc]} ${pct(b.share)}`).join(', ')}>
        {shares.map((b) => <i key={b.bloc} style={{ width: `${b.share * 100}%`, background: BLOC_COLOR[b.bloc] }} title={`${BLOC_NAME[b.bloc]} ${pct(b.share)}`} />)}
      </div>
      <div className="pw-legend">
        {shares.map((b) => (
          <span key={b.bloc} className="pw-key">
            <i style={{ background: BLOC_COLOR[b.bloc] }} />{BLOC_NAME[b.bloc]} <b>{pct(b.share)}</b>
            {b.top && <span className="muted small">· {SECT[b.top].name}</span>}
          </span>
        ))}
      </div>
    </div>
  );
}

function MySect({ table }: { table: SectPower[] }) {
  const g = useGame()!;
  const p = g.player;
  const m = p.membership;
  if (!m) {
    return (
      <div className="card pw-mine">
        <Emblem sectId={null} size={40} />
        <div className="wt-main">
          <b>소속 없음</b>
          <div className="muted small">뒷배가 없으니 어느 땅에서나 대우는 보통이다. 이름(명성)과 성향이 소문을 대신한다. 문파에 들면 그 문파의 친구와 적이 그대의 친구와 적이 된다.</div>
        </div>
      </div>
    );
  }
  const row = table.find((x) => x.sectId === m.sectId);
  const stances = table.filter((x) => x.sectId !== m.sectId && x.influence > 0).map((x) => ({ id: x.sectId, st: stanceOf(g.world, p, x.sectId, table) }));
  const friends = stances.filter((x) => x.st.attitude === 'welcome' || x.st.attitude === 'friendly').length;
  const foes = stances.filter((x) => x.st.attitude === 'hostile').length;
  const clout = cloutOf(g.world, p, table);
  return (
    <div className="card pw-mine">
      <Emblem sectId={m.sectId} size={48} />
      <div className="wt-main">
        <div className="wt-head"><b>{SECT[m.sectId].name}</b><span className="muted small">내 문파</span></div>
        <div className="wt-chips">
          {row ? <Chip icon="trophy" tone="gold">천하 {row.rank}위 · {TIER_NAME[row.tier]}</Chip> : <Chip icon="lock">세력도 밖</Chip>}
          {row && <Chip icon="fame">영향력 {pct(row.share)}</Chip>}
          <Chip icon="crown" title="문파의 순위가 높을수록 크다. 우호적인 문파의 대접이 좋아지고, 적의 시비를 이름만으로 물리치기 쉬워진다">위세 {Math.round(clout * 100)}</Chip>
          <Chip icon="heart" tone="good">우호 {friends}</Chip>
          <Chip icon="swords" tone="warn">적대 {foes}</Chip>
        </div>
      </div>
    </div>
  );
}

export function PowerView() {
  const g = useGame()!;
  const [f, setF] = useState<'all' | Bloc>('all');
  const [more, setMore] = useState(false);
  const table = powerTable(g.world, g.player);
  const rows = table.filter((x) => f === 'all' || SECT[x.sectId].align === f);
  const shown = more ? rows : rows.slice(0, 15);
  const top = Math.max(1, table[0]?.influence ?? 1);
  return (
    <>
      <div className="section">
        <h3><Icon name="map" /> 천하 판도<Hint label="판도 설명">진영마다 거느린 문파의 영향력을 합친 몫. 영향력은 문도 규모, 고수(경지), 문파 위상, 천하십대고수, 휘하 문파로 정해지고, 구파일방·관부처럼 천하에 손이 닿는 문파일수록, 큰 문파일수록 가파르게 커진다. 고수가 죽거나 문파가 봉문하면 판도가 바뀐다.</Hint></h3>
        <BlocBar />
      </div>
      <div className="section">
        <h3><Icon name="user" /> 내 자리</h3>
        <MySect table={table} />
      </div>
      <div className="section">
        <h3><Icon name="trophy" /> 세력 순위<Hint label="태도 설명">오른쪽 칩은 그 문파가 그대를 대하는 태도. 그대가 속한 문파와 그 문파의 사이(정·사·마의 골, 이름난 맹우와 숙적), 그대와 쌓인 일, 내 문파의 위세로 정해진다. 마우스를 올리면 까닭이 보이고, 지금 있는 땅의 까닭은 '이 지역'에 적혀 있다. 각 지역의 저잣거리 값과 의뢰판은 그 땅을 쥔 문파의 태도를 따른다.</Hint></h3>
        <div className="seg" style={{ marginBottom: 8 }}>
          <button className={f === 'all' ? 'on' : ''} onClick={() => setF('all')}>전체</button>
          {BLOCS.map((b) => <button key={b} className={f === b ? 'on' : ''} onClick={() => setF(b)}>{BLOC_NAME[b]}</button>)}
        </div>
        <ol className="pw-rank">
          {shown.map((x) => <RankRow key={x.sectId} row={x} top={top} table={table} />)}
        </ol>
        {rows.length > 15 && <button className="btn sm ghost block" onClick={() => setMore(!more)}>{more ? '접기' : `나머지 ${rows.length - 15}곳 더 보기`}</button>}
      </div>
    </>
  );
}

function RankRow({ row, top, table }: { row: SectPower; top: number; table: SectPower[] }) {
  const g = useGame()!;
  const s = SECT[row.sectId];
  const st = g.world.sects[row.sectId];
  const mine = g.player.membership?.sectId === row.sectId;
  const stance = stanceOf(g.world, g.player, row.sectId, table);
  const leader = st.leaderId === 'player' ? '그대' : st.leaderId ? g.world.people[st.leaderId]?.name : null;
  return (
    <li className={`card pw-row${mine ? ' mine' : ''}${row.tier === 'fallen' ? ' fallen' : ''}`}>
      <span className={`pw-no${row.rank <= 5 ? ' top' : ''}`}>{row.rank}</span>
      <Emblem sectId={row.sectId} size={34} />
      <div className="wt-main">
        <div className="wt-head">
          <b>{s.name}</b>
          <span className={`pw-tier ${row.tier}`}>{TIER_NAME[row.tier]}</span>
          {row.top10 > 0 && <Chip icon="fame" tone="gold">십대고수 {row.top10}</Chip>}
          {row.vassals.length > 0 && <Chip icon="crown" tone="gold" title={row.vassals.map((v) => SECT[v].name).join(', ')}>휘하 {row.vassals.length}</Chip>}
          {row.absorbed.length > 0 && <Chip icon="people" tone="gold" title={row.absorbed.map((v) => SECT[v].name).join(', ')}>흡수 {row.absorbed.length}</Chip>}
          {row.lordId && <Chip icon="crown">{SECT[row.lordId].name} 휘하</Chip>}
          {st.conquest && st.destroyed && <Chip icon="lock" tone="warn">{st.conquest.how === 'absorb' ? `${SECT[st.conquest.by].name}에 흡수` : `${SECT[st.conquest.by].name}에 봉문`}</Chip>}
        </div>
        <div className="pw-meter" title={`영향력 ${Math.round(row.influence)} (세력 ${Math.round(row.power)})`}>
          <div className="bar"><i style={{ width: `${(row.influence / top) * 100}%`, background: GROUP_COLOR[s.group] }} /></div>
          <span className="small">{pct(row.share)}</span>
        </div>
        <div className="wt-chips">
          <Chip icon="pin">{st.regionId ? REGION[st.regionId].name : '천하 곳곳'}</Chip>
          <Chip icon="user">{leader ? `${leaderTitle(row.sectId)} ${leader}` : `${leaderTitle(row.sectId)} 공석`}</Chip>
        </div>
      </div>
      <div className="pw-att">{mine ? <Chip icon="check" tone="good">내 문파</Chip> : <AttitudeChip stance={stance} />}</div>
    </li>
  );
}
