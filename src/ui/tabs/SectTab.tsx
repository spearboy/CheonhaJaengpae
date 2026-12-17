// 문파 탭: 입문부터 지위·계율, 계승, 공성까지 문파에 관한 일을 한곳에 모은다.
// 막(core/act.ts)에 따라 위쪽에 보이는 내용이 바뀐다: 무소속이면 이 지역 문파, 소속이면 지위·계율, 우두머리면 공성.
import { useState } from 'react';
import { useGame } from '../store';
import { Icon } from '../Icon';
import type { TabId } from '../Game';
import { SectView } from './CharacterTab';
import { SectCard, SectList, regionSects } from './WorldTab';
import { REGION } from '../../data/world';

type Sub = 'mine' | 'all';

export function SectTab({ go }: { go: (t: TabId) => void }) {
  const g = useGame()!;
  const [sub, setSub] = useState<Sub>('mine');
  const m = g.player.membership;
  const here = regionSects(g);
  return (
    <>
      <div className="subtabs">
        {([['mine', m ? '내 문파' : '입문', 'sect'], ['all', '천하 문파', 'crown']] as [Sub, string, string][]).map(([id, n, ic]) => (
          <button key={id} className={sub === id ? 'on' : ''} onClick={() => setSub(id)}><Icon name={ic} size={15} /> {n}</button>
        ))}
      </div>
      {sub === 'mine' && (
        <>
          <SectView />
          {!m && (
            <div className="section">
              <h3><Icon name="pin" size={16} /> {REGION[g.player.regionId].name}의 문파</h3>
              {here.map((s) => <SectCard key={s.id} sectId={s.id} go={go} />)}
              {!here.length && (
                <div className="card">
                  <p className="muted small" style={{ margin: 0 }}>이 지역에는 문파가 없다. 지도에서 다른 지역으로 떠나 그곳 문파에 든다.</p>
                  <button className="btn sm" style={{ marginTop: 6 }} onClick={() => go('world')}><Icon name="map" size={14} /> 지도 열기</button>
                </div>
              )}
            </div>
          )}
        </>
      )}
      {sub === 'all' && <SectList />}
    </>
  );
}
