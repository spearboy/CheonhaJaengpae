// 전설 병기 전용기와 천마강림(변신). 둘 다 한 전투에 한 번, 턴제·자동·액션·다대일 전투 모두에서 쓴다.
// 계산은 combat.ts Battle(act의 'signature'·'avatar' 행동), 연출은 BattleView·Stage3D·ActionBattle·three/fxSpecial.ts.
// 수치는 설계 추정치: 비기(극성 1.65배·명중 70%)보다 한 단계 센 한 방 + 병기 성격에 맞는 덧효과.
// 측정(signature.test.ts, 같은 경지·같은 병기끼리 자동 전투): 전용기 없이 47~51% → 쓰면 58~72%. 방어형(현무·태청)은 위기에 쓰면 너무 세서 줄였다.

/** 전용기 하나. power는 주 무공 공격력에 곱한다 (0이면 치지 않는 수) */
export interface Signature {
  name: string;
  desc: string;
  power: number;
  acc: number;
  hits?: number; // 여러 번 친다 (각 power)
  sure?: boolean; // 회피·회피 자세를 무시하고 반드시 맞힌다
  crit?: boolean; // 반드시 치명
  pierce?: number; // 상대 호신(피해 감소)을 이 비율만큼 무시
  breaker?: boolean; // 방어 자세·호신강기를 절반만 받는다
  lifesteal?: number; // 준 피해의 이 비율만큼 회복
  burn?: number; // 화상 중첩을 이만큼 올린다 (최대 3)
  delay?: number; // 상대 행동 게이지를 이만큼 깎는다 (1000 = 한 차례)
  execute?: { at: number; mult: number }; // 상대 생명력 at 이하이면 피해 ×mult
  critNext?: number; // 내 다음 공격 몇 번이 반드시 치명
  heal?: number; // 최대 생명력의 이 비율만큼 회복
  ward?: { hits: number; cut: number; reflect: number }; // 다음 hits번 받는 피해를 cut만큼 줄이고 reflect만큼 돌려준다
}

export const SIGNATURES: Record<string, Signature> = {
  ruyi: { name: '여의천균봉', desc: '봉이 산만큼 커져 내리친다. 위력 2.4배, 상대 행동을 크게 늦춘다', power: 2.4, acc: 0.9, delay: 400 },
  azure: { name: '청룡출해', desc: '청룡이 바다를 박차고 솟는다. 위력 2.1배, 준 피해의 35%를 빨아들인다', power: 2.1, acc: 0.9, lifesteal: 0.35 },
  heavendemon: { name: '천마멸세', desc: '천마의 검이 세상을 멸한다. 위력 2.2배, 상대 생명력 50% 이하면 ×1.4. 천마검공으로 펼치면 위력 +15%', power: 2.2, acc: 0.85, execute: { at: 0.5, mult: 1.4 } },
  breaksky: { name: '파천일권', desc: '하늘을 부수는 한 주먹. 위력 2.2배, 호신을 모두 꿰뚫고 방어를 깨뜨린다', power: 2.2, acc: 0.85, pierce: 1, breaker: true },
  vermilion: { name: '염왕멸화', desc: '주작의 불길이 휘몰아친다. 위력 1.9배, 화상 3중첩', power: 1.9, acc: 0.9, burn: 3 },
  whitetiger: { name: '백호참마', desc: '백호의 발톱이 마를 벤다. 위력 2.1배, 상대 생명력 40% 이하면 ×1.6', power: 2.1, acc: 0.9, execute: { at: 0.4, mult: 1.6 } },
  blacktortoise: { name: '현무진갑', desc: '현무의 등껍질이 몸을 감싼다. 생명력 6% 회복, 다음 세 번의 피해 −35%·20% 반사', power: 0, acc: 1, heal: 0.06, ward: { hits: 3, cut: 0.35, reflect: 0.2 } },
  yellowdragon: { name: '황룡승천', desc: '황룡이 하늘로 오르며 휩쓴다. 위력 2.6배', power: 2.6, acc: 0.85 },
  ghostshadow: { name: '귀영일살', desc: '그림자에서 단 한 번 찌른다. 위력 1.5배, 반드시 맞고 반드시 치명', power: 1.5, acc: 1, sure: true, crit: true },
  ganjiang: { name: '자웅쌍검', desc: '암수 두 검이 엇갈려 벤다. 위력 1.25배로 두 번', power: 1.25, acc: 0.95, hits: 2 },
  taia: { name: '태아위세', desc: '위엄의 검이 내려친다. 위력 1.9배, 위압으로 상대가 한 차례 넘게 굳는다', power: 1.9, acc: 0.9, delay: 650 },
  thunder: { name: '뇌정만균', desc: '벼락을 내리꽂는다. 위력 1.7배, 상대를 마비시킨다', power: 1.7, acc: 0.9, delay: 1000 },
  heavenfan: { name: '천기누설', desc: '천기를 읽고 빈틈을 친다. 위력 1.4배, 반드시 맞고 내 다음 두 공격은 반드시 치명', power: 1.4, acc: 1, sure: true, critNext: 2 },
  goldwhip: { name: '금사박룡', desc: '금실 채찍이 용을 얽어맨다. 위력 1.4배, 반드시 맞고 상대 행동을 늦춘다', power: 1.4, acc: 1, sure: true, delay: 500 },
  taiqing: { name: '태청귀원', desc: '태청의 맑은 기운으로 돌아간다. 생명력 18% 회복, 다음 두 번의 피해 −35%', power: 0, acc: 1, heal: 0.18, ward: { hits: 2, cut: 0.35, reflect: 0 } },
};

/**
 * 천마강림: 변신 동안의 배율. 공격 배율은 숙련도에 따라 1.2~1.35 (추정치).
 * 측정(signature.test.ts, 같은 무공·극성, 자동 전투): 같은 단계 51%→약 72%, 한 단계 위 30%→약 54%, 한 경지 위 16%→약 34%.
 * 네 차례·속도 1.2배로 두면 한 경지 위 상대도 절반 가까이 이겨서 줄였다.
 */
export const AVATAR = {
  turns: 3, // 턴제: 강림한 뒤 내 차례 세 번
  secs: 10, // 액션 전투: 10초
  speed: 1.15,
  guard: 0.1, // 받는 피해 추가 감소
  atk: (mastery: number) => 1.2 + 0.15 * (mastery / 100),
};

export const avatarText = (mastery: number) =>
  `공격 +${Math.round((AVATAR.atk(mastery) - 1) * 100)}% · 속도 +${Math.round((AVATAR.speed - 1) * 100)}% · 받는 피해 −${Math.round(AVATAR.guard * 100)}% (턴제 ${AVATAR.turns}차례 / 액션 ${AVATAR.secs}초)`;
