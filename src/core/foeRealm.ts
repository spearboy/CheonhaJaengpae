// 상대 경지의 상한: 의뢰·조우 상대가 플레이어 경지를 따라 끝없이 오르지 않게 한다.
// 경지는 플레이어가 노력해서 오르는 것이고, 세상의 무인 대부분은 그 아래에 있다.
// - 이름 없는(새로 만든) 상대는 일의 성격에 맞는 경지 안에서만 나온다 (산적은 절정 극까지, 맹수는 일류 극까지 등).
// - 생사경·등선은 세상에 실제로 있는 인물로만 나온다 (worldgen·sim이 정하는 인구). 지어낸 상대는 현경 극을 넘지 않는다.
// 플레이어가 그 일의 상한보다 높으면 상대가 약해진다. 대신 보수·명성도 상대 경지에 맞춰 줄어든다 (quests.ts).
import type { Rng } from './rng';
import type { Person, World } from './types';

/** 지어낸 상대가 오를 수 있는 가장 높은 단계: 현경 극 */
export const GENERATED_MAX = 21;

/** 상대 경지 범위 [최저, 최고] 단계. 1~3 삼류, 4~6 이류, 7~9 일류, 10~12 절정, 13~15 초절정, 16~18 화경, 19~21 현경 (추정치) */
export const FOE_BAND = {
  beast: [1, 9], // 맹수: 일류 극까지
  bandits: [1, 12], // 산적·도적·산채 채주: 절정 극까지
  escort: [1, 12], // 호위 길의 강도
  ambush: [1, 15], // 표물을 노린 복면인 매복: 초절정 극까지
  civilian: [1, 6], // 민간인과 그 호위
  errand: [1, 12], // 정보·탐색·구휼 (판정 난이도도 이 경지로 정한다)
  bounty: [1, 18], // 현상수배범: 화경 극까지
  youngHero: [1, 15], // 정파의 젊은 협객, 분타
  duel: [1, 18], // 이름 없는 문파 고수의 비무
  mediate: [1, 15],
  mission: [1, 15], // 문파 임무: 순찰·토벌·보물 호위
  minorEvent: [1, 15],
  majorEvent: [1, GENERATED_MAX],
  tournament: [1, 18], // 무림대회 참가자
  sect: [1, GENERATED_MAX], // 문파의 정예·사절·토벌대장
  wanderer: [1, GENERATED_MAX],
} as const satisfies Record<string, readonly [number, number]>;
export type FoeBandKey = keyof typeof FOE_BAND;

/** 플레이어 경지 + 차이를 일의 경지 범위에 가둔다 */
export const bandStage = (playerStage: number, delta: number, band: FoeBandKey) => {
  const [lo, hi] = FOE_BAND[band];
  return Math.max(lo, Math.min(hi, playerStage + delta));
};

/**
 * 비무를 청할 만한 세상 인물: 플레이어보다 한 경지 아래부터 조금 위까지 (-3~+3단계), 살아 있고 강호에 나다니는 사람.
 * 우두머리·은거 고수·등선한 이는 제외. 생사경이 세상에 없으면 생사경 상대도 없다.
 */
export function worldChallenger(w: World, r: Rng, playerStage: number, playerSectId: string | null | undefined): Person | null {
  const pool = Object.values(w.people).filter((x) => x.alive && (x.role === 'elder' || x.role === 'wanderer' || x.role === 'disciple')
    && x.sectId !== playerSectId && x.stage >= playerStage - 3 && x.stage <= playerStage + 3);
  return pool.length ? r.pick(pool) : null;
}
