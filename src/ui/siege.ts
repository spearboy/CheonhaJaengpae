// 공성전 화면 흐름: 산문 돌파 → 서열 3위 → 서열 2위 → 우두머리를 차례로 직접 싸운다.
// 이긴 판 사이에는 진격할지 물러날지 묻는다. 끝나면 치른 결과를 차례로 siegeRun에 넘긴다 (무림대회와 같은 방식).
import { SECT } from '../core/rules';
import { siegeBlock, siegeLadder, siegeNextHp, siegeRun, withPreset, type SiegeStep } from '../core/game';
import type { BattleResult } from '../core/combat';
import { personRealm } from './common';
import { ask } from './dialog';
import { act, getGame, openBattle, showResult, skipBusy, toast } from './store';

const foeLine = (st: SiegeStep) => (st.kind === 'gate' ? `문도 ${st.foes.length}명 (${st.foes.map((x) => personRealm(x)).join(', ')})` : `${st.foes[0].name} · ${personRealm(st.foes[0])}`);

export async function startSiege(sectId: string) {
  const g = getGame();
  if (!g) return;
  const b = siegeBlock(g, sectId);
  if (b) { toast(b, 'warn'); return; }
  const name = SECT[sectId].name;
  const ladder = act((s) => siegeLadder(s, sectId));
  const finish = (results: BattleResult[], stopAfter?: number) => {
    const out = act((s) => withPreset(results, () => siegeRun(s, sectId, ladder, { stopAfter })));
    if (typeof out === 'string') { toast(out, 'warn'); return; }
    showResult(`${name} 공성전`, [out.text], out.won ? 'good' : out.retreated ? 'event' : 'bad');
    skipBusy();
  };
  if (!ladder.length) { finish([]); return; }
  const plan = ladder.map((st, i) => `${i + 1}. ${st.label}: ${foeLine(st)}`).join('\n');
  const go = await ask(`${name}의 산문을 친다. 차례로 맞설 상대:\n${plan}\n\n이긴 판 사이에 숨을 고르며 체력 일부를 되찾고, 물러날 수도 있다. 지면 중상을 입고 공성은 실패한다.`, { title: '공성전', ok: '친다', cancel: '그만둔다', danger: true, icon: 'swords' });
  if (!go) return;
  const results: BattleResult[] = [];
  const round = (n: number, hp0?: number) => {
    const step = ladder[n];
    openBattle({
      enemy: step.foes[0], enemies: step.foes.length > 1 ? step.foes : undefined, title: `${name} 공성전 · ${step.label}`, hp0, stakes: n === ladder.length - 1 ? `이기면 ${name}을(를) 정복한다. 지면 중상, 공성 실패` : '지면 중상을 입고 공성은 실패한다',
      onDone: async (r) => {
        results.push(r);
        if (r.winner !== 0 || n >= ladder.length - 1) { finish(results); return; }
        const next = siegeNextHp(r);
        const nx = ladder[n + 1];
        const more = await ask(`${step.label} 돌파. 숨을 고른다 · 체력 ${Math.round(r.hpLeft[0])} → ${Math.round(next)} / ${Math.round(r.maxHp[0])}\n\n다음: ${nx.label} — ${foeLine(nx)}`, { title: `${name} 공성전 (${n + 1}/${ladder.length})`, ok: '진격한다', cancel: '물러난다', icon: 'swords' });
        if (more) setTimeout(() => round(n + 1, next), 50);
        else finish(results, n + 1);
      },
    });
  };
  round(0);
}
