// 액션 전투의 경공: 장착한 경공마다 대시·점프·이동이 달라진다 (ActionBattle이 쓴다, 화면과 떨어진 순수 로직)
// 판단 근거: 무공 설명(arts.json의 desc)과 무협 매체의 일반적인 묘사. guess=true는 설명이 짧아 추정으로 정한 것.

import { ART } from '../core/rules';
import type { ArtTrait } from '../core/types';

export type StepKind = 'dash' | 'chain' | 'blink' | 'glide' | 'leap' | 'march';

export interface Qinggong {
  artId: string | null;
  name: string;
  kind: StepKind;
  /** 조작 안내에 보일 한 줄 */
  label: string;
  guess: boolean;
  charges: number; // 대시를 연달아 쓸 수 있는 횟수
  dashCd: number; // 한 번 채우는 데 걸리는 초
  dashTime: number; // 대시 지속(초)
  dashSpeed: number; // 대시 속도(초당)
  dodge: number; // 대시 중 무적(초)
  jumpV: number; // 점프 초속
  airJumps: number; // 공중에서 더 뛸 수 있는 횟수
  glide: boolean; // 공중에서 Space를 누르고 있으면 활강
  runMult: number; // 걷기·달리기 속도 배수
  blink: number; // 0이 아니면: 이 거리 안의 적 등 뒤로 순간 이동
  march: boolean; // 천마군림보: Shift로 군림 상태(느리게 걸으며 발걸음마다 주변 피해, 경직 없음)
}

const BASE: Omit<Qinggong, 'artId' | 'name' | 'kind' | 'label' | 'guess'> = {
  charges: 1, dashCd: 1.1, dashTime: 0.28, dashSpeed: 14, dodge: 0.3, jumpV: 6.2, airJumps: 0, glide: false, runMult: 1, blink: 0, march: false,
};

type Spec = Partial<Qinggong> & { kind: StepKind; label: string; guess?: boolean };

/** 경공 무공 id → 특성 */
export const QINGGONG: Record<string, Spec> = {
  // 수직으로 솟구친다 → 높이 뛰고 공중에서 한 번 더
  a23: { kind: 'leap', label: '공중에서 Space로 한 번 더 솟구친다', jumpV: 7.4, airJumps: 1 },
  // 곤륜: 여덟 번 몸을 뒤챈다 → 공중 3단 도약, 공중 대시
  a45: { kind: 'leap', label: '공중에서 두 번 더 몸을 뒤채 오른다', jumpV: 6.8, airJumps: 2 },
  a42: { kind: 'leap', label: '공중에서 Space로 한 번 더 뛴다', airJumps: 1, guess: true },
  a318: { kind: 'leap', label: '공중에서 Space로 한 번 더 뛴다', airJumps: 1, guess: true },
  // 소리 없이 스며든다 / 그림자 속을 걷는다 → 적 등 뒤로
  a31: { kind: 'blink', label: 'Shift로 가까운 적의 등 뒤로 스며든다', blink: 7, dashCd: 2.2 },
  a185: { kind: 'blink', label: 'Shift로 적의 등 뒤로 순간 이동', blink: 9, dashCd: 2 },
  a179: { kind: 'blink', label: 'Shift로 가까운 적의 등 뒤로 숨어든다', blink: 5, dashCd: 2.6 },
  a212: { kind: 'blink', label: 'Shift로 환영을 남기고 적 등 뒤로', blink: 6, dashCd: 2.4, guess: true },
  // 날랜 신법·피하는 보법 → 연속 대시
  a301: { kind: 'chain', label: 'Shift로 세 번까지 연달아 대시', charges: 3, dashCd: 1.3, dashTime: 0.22, dashSpeed: 17 },
  a308: { kind: 'chain', label: 'Shift로 세 번까지 연달아 대시, 무적이 길다', charges: 3, dashCd: 1.4, dodge: 0.38, guess: true },
  a306: { kind: 'chain', label: 'Shift로 두 번 연달아 대시', charges: 2, guess: true },
  a291: { kind: 'chain', label: 'Shift로 두 번 연달아 비켜 간다', charges: 2, dodge: 0.36, guess: true },
  a32: { kind: 'chain', label: 'Shift로 두 번 연달아 대시', charges: 2, guess: true },
  a126: { kind: 'chain', label: 'Shift로 두 번 연달아 대시', charges: 2, guess: true },
  a71: { kind: 'chain', label: 'Shift로 두 번 연달아 대시', charges: 2, runMult: 1.05, guess: true },
  // 바람을 타고 만 리를 달린다 → 활강·빠른 달리기
  a274: { kind: 'glide', label: '공중에서 Space를 누르고 있으면 활강, 달리기가 빠르다', glide: true, runMult: 1.12 },
  // 천마의 보법: 걸음 하나하나가 공격
  a203: { kind: 'march', label: 'Shift로 군림보: 느리게 걸으며 발걸음마다 주변을 짓누른다', march: true, dashCd: 9 },
  a201: { kind: 'chain', label: 'Shift로 두 번 연달아 대시', charges: 2, guess: true },
  a162: { kind: 'dash', label: '대시 재사용이 조금 빠르다', dashCd: 0.95, guess: true },
};

/** 장착한 경공(없으면 null)과 숙련도로 특성을 만든다. 숙련도가 높을수록 재사용이 빠르다 */
/** 표에 없는 경공은 무공 특성(arts.json trait)으로 동작을 정한다 */
const BY_TRAIT: Partial<Record<ArtTrait, Spec>> = {
  chain: { kind: 'chain', label: 'Shift로 두 번 연달아 대시', charges: 2 },
  blink: { kind: 'blink', label: 'Shift로 가까운 적의 등 뒤로 숨어든다', blink: 6, dashCd: 2.4 },
  leap: { kind: 'leap', label: '공중에서 Space로 한 번 더 뛴다', airJumps: 1, jumpV: 6.8 },
  glide: { kind: 'glide', label: '공중에서 Space를 누르고 있으면 활강, 달리기가 빠르다', glide: true, runMult: 1.08 },
};

export function qinggongOf(art: { id: string; name: string } | null, mastery = 0): Qinggong {
  const tr = art ? ART[art.id]?.trait : undefined;
  const spec = art ? QINGGONG[art.id] ?? (tr ? BY_TRAIT[tr] : undefined) : undefined;
  const q: Qinggong = { ...BASE, artId: art?.id ?? null, name: art?.name ?? '', kind: 'dash', label: '', guess: false, ...(spec ?? {}) };
  if (!spec) q.label = art ? '기본 대시' : '경공 없음: 기본 대시';
  q.guess = !!spec?.guess;
  const m = Math.max(0, Math.min(100, mastery));
  q.dashCd = +(q.dashCd * (1.15 - m / 400)).toFixed(3);
  return q;
}

/** 군림보 수치 */
export const MARCH = { time: 3.2, speed: 0.55, every: 0.6, radius: 3.4, power: 0.4 } as const;

/** 경공 하나의 실행 상태: 대시 충전·공중 도약·군림보 진행 */
export class StepCtl {
  q: Qinggong;
  charges: number;
  refill = 0; // 다음 충전까지 남은 초
  gap = 0; // 연속 대시 사이 최소 간격
  airLeft: number;
  march = 0; // 군림보 남은 초
  stomp = 0; // 다음 발걸음까지

  constructor(q: Qinggong) {
    this.q = q;
    this.charges = q.charges;
    this.airLeft = q.airJumps;
  }

  tick(dt: number, grounded: boolean): { stomp: boolean } {
    this.gap = Math.max(0, this.gap - dt);
    if (this.charges < this.q.charges && this.march <= 0) {
      this.refill -= dt;
      if (this.refill <= 0) { this.charges++; this.refill = this.charges < this.q.charges ? this.q.dashCd : 0; }
    }
    if (grounded) this.airLeft = this.q.airJumps;
    let stomp = false;
    if (this.march > 0) {
      this.march -= dt;
      this.stomp -= dt;
      if (this.stomp <= 0 && grounded) { this.stomp = MARCH.every; stomp = true; }
      if (this.march <= 0) this.endMarch();
    }
    return { stomp };
  }

  /** 지금 경공을 쓸 수 있나 (군림 중이면 아니다) */
  get ready() { return this.charges > 0 && this.gap <= 0 && this.march <= 0; }

  /** Shift를 눌렀다: 무엇을 할지. want로 동작을 정하면(적 AI) 그대로 한다 */
  press(foeDist: number, want?: 'dash' | 'blink' | 'march'): 'dash' | 'blink' | 'march' | 'endMarch' | null {
    if (this.q.march && want !== 'dash') {
      if (this.march > 0) { this.endMarch(); return 'endMarch'; }
      if (this.charges <= 0) return null;
      this.use();
      this.march = MARCH.time;
      this.stomp = 0.15;
      return 'march';
    }
    if (this.charges <= 0 || this.gap > 0) return null;
    this.use();
    this.gap = 0.14;
    if (want) return want === 'blink' && this.q.blink ? 'blink' : 'dash';
    return this.q.blink && foeDist <= this.q.blink ? 'blink' : 'dash';
  }

  /** 공중에서 Space */
  airJump(): boolean {
    if (this.airLeft <= 0) return false;
    this.airLeft--;
    return true;
  }

  /** HUD: 재사용까지 남은 초 (충전이 남아 있으면 0) */
  get cooldown() { return this.charges > 0 ? 0 : Math.max(0, this.refill); }

  private use() {
    if (this.charges === this.q.charges) this.refill = this.q.dashCd;
    this.charges--;
  }

  private endMarch() {
    this.march = 0;
    this.stomp = 0;
  }
}

/** 등 뒤 자리: 적이 바라보는 방향의 반대쪽 dist만큼 */
export function behind(foe: { x: number; z: number }, foeYaw: number, dist = 1.3): { x: number; z: number } {
  return { x: foe.x - Math.sin(foeYaw) * dist, z: foe.z - Math.cos(foeYaw) * dist };
}

/** 활강 중 낙하 속도 상한 */
export const GLIDE_FALL = -1.4;

/** 적 AI가 고른 대시 종류 (AI 쪽 FoeMind의 DashKind와 같은 이름) */
export type FoeDashKind = 'dodge' | 'back' | 'close' | 'side' | 'breakout';

/**
 * 적 AI의 대시 요청을 그 적의 경공 동작으로 바꾼다. 언제 쓸지는 AI가 정하고, 여기서는 "어떻게"만 정한다.
 * dodge: 배후형이면 등 뒤로, 아니면 대시 / close: 군림보면 군림, 배후형이면 등 뒤로, 아니면 돌진
 * back·side: 대시 (군림보는 물러서지 않는다) / breakout: 군림보면 군림(경직 무시로 빠져나옴), 아니면 대시
 */
export function foeStepFor(c: StepCtl, kind: FoeDashKind, dist: number): 'dash' | 'blink' | 'march' | null {
  if (!c.ready) return null;
  const q = c.q;
  const canBlink = q.blink > 0 && dist <= q.blink;
  if (q.march) return kind === 'close' ? (dist < 5 ? 'march' : null) : kind === 'breakout' || kind === 'dodge' ? 'march' : null;
  if ((kind === 'dodge' || kind === 'close') && canBlink) return 'blink';
  return 'dash';
}
