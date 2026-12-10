import { useState } from 'react';
import { battle, type BattleResult } from './core/combat';
import { Rng } from './core/rng';
import { makePerson } from './core/people';
import { SECTS, realmName } from './core/rules';
import type { Person } from './core/types';

// 개발 중 임시 화면: 무작위 두 고수의 자동 전투
export default function App() {
  const [seed, setSeed] = useState(1);
  const r = new Rng(seed);
  const mk = (id: string) => {
    const sect = r.pick(SECTS);
    return makePerson(r, id, { stage: r.int(10, 14), sectId: sect.id, role: 'elder', age: 40, month: 0 });
  };
  const a: Person = mk('a'), b: Person = mk('b');
  const res: BattleResult = battle(a, b, r);
  const label = (p: Person) => `${p.name} (${SECTS.find((s) => s.id === p.sectId)?.name}, ${realmName(p.stage)})`;
  return (
    <main style={{ maxWidth: 640, margin: '0 auto', padding: 16, fontFamily: 'serif' }}>
      <h1>천하쟁패: 신화가 되어라</h1>
      <p>개발 중입니다. 지금은 자동 전투 로직만 확인할 수 있어요.</p>
      <button onClick={() => setSeed(seed + 1)}>다른 대결 보기</button>
      <h2>{label(a)} vs {label(b)}</h2>
      <ol>
        {res.events.map((e, i) => (
          <li key={i}>
            {(e.side === 0 ? a : b).name}의 {e.art}: {e.miss ? '빗나감' : e.dmg < 0 ? `회복 ${-e.dmg}` : `${e.dmg} 피해${e.crit ? ' (치명)' : ''}`} {e.note ?? ''} — 남은 생명력 {Math.round(e.hp[0])} / {Math.round(e.hp[1])}
          </li>
        ))}
      </ol>
      <strong>승자: {(res.winner === 0 ? a : b).name}</strong>
    </main>
  );
}
