// 액션 전투 난이도 손잡이: 화면(ActionBattle)·적 AI(FoeMind)·화면 없는 측정(duelSim)이 같은 값을 쓴다.
// 근거는 duelSim 측정(action/difficulty.test.ts). 사람이 보고 반응하는 데 0.2~0.3초가 걸린다는 점을 기준으로 잡았다.

export interface ActionTuning {
  /** 적 공격 앞의 예비 동작(초): 기를 모으는 동안 몸이 빛나 사람이 보고 피하거나 막을 틈이 된다. [연속기 첫 타, 절초, 비기] */
  foeWindup: [number, number, number];
  /** 적이 연속기 둘째·셋째 타를 이을 때의 예비 동작(초) */
  foeChainWindup: number;
  /** 적이 내 공격을 보고 반응할 확률 = base + 경지×skill */
  reactBase: number; reactSkill: number;
  /** 적의 반응 지연(초) = base − 경지×skill + 흔들림 */
  reactDelayBase: number; reactDelaySkill: number; reactDelayJitter: number;
  /** 연달아 맞다 몸을 빼내는 데 필요한 타수 [하수, 고수(경지 0.6 넘음)]와 확률 = base + 경지×skill */
  breakoutHits: [number, number]; breakoutBase: number; breakoutSkill: number;
  /** 막아낸 뒤 받아칠 확률 = base + 경지×skill */
  riposteBase: number; riposteSkill: number;
}

/** 이 PR 전의 값 (측정 비교용) */
export const TUNING_BEFORE: ActionTuning = {
  foeWindup: [0, 0, 0], foeChainWindup: 0,
  reactBase: 0.3, reactSkill: 0.6,
  reactDelayBase: 0.14, reactDelaySkill: 0.12, reactDelayJitter: 0.04,
  breakoutHits: [3, 2], breakoutBase: 0.3, breakoutSkill: 0.6,
  riposteBase: 0.25, riposteSkill: 0.55,
};

/** 지금 쓰는 값 */
export const TUNING: ActionTuning = {
  foeWindup: [0.12, 0.2, 0.38], foeChainWindup: 0.04,
  reactBase: 0.2, reactSkill: 0.45,
  reactDelayBase: 0.2, reactDelaySkill: 0.1, reactDelayJitter: 0.06,
  breakoutHits: [3, 3], breakoutBase: 0.2, breakoutSkill: 0.5,
  riposteBase: 0.2, riposteSkill: 0.4,
};

/** 저스트 회피: 적의 타격이 닿기 직전에 피하면 잠깐 적의 시간이 느려지고, 그동안 쓴 기술은 반드시 맞는다 */
export const JUST = {
  /** 타격까지 이만큼(초) 안에 피해야 저스트 */
  window: 0.22,
  /** 적 공격 사거리에 이만큼 더한 거리 안에 있어야 (멀리서 헛피한 것은 아니다) */
  reachPad: 0.7,
  /** 반격 기회가 이어지는 시간(초, 실제 시간) */
  time: 1.6,
  /** 그동안 적의 시간 배율 */
  foeSlow: 0.2,
  /** 반격 기술 위력 배율 */
  power: 1.3,
  /** 연달아 저스트가 나지 않게 쉬는 시간(초) */
  cooldown: 1.2,
} as const;
