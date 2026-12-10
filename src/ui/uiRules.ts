// 화면에서 자주 쓰는 규칙·데이터 모음
import { monthOf } from '../core/rules';
import type { GameState } from '../core/types';

export * from '../core/rules';
export const curMonthOf = (g: GameState) => monthOf(g.world.day);
