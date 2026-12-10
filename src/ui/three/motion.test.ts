import { describe, expect, it } from 'vitest';
import { effFamily, kindOf, styleOf } from './motion';

describe('쥔 병기로 친다', () => {
  it('검을 들면 장법·권법 무공도 베기로 친다', () => {
    expect(effFamily('palm', 'sword')).toBe('sword');
    expect(styleOf('fist', 'sword')).toBe('slash');
    expect(kindOf('palm', 'blade')).toBe('blade');
    expect(kindOf('fist', 'staff')).toBe('staff');
  });
  it('맨손·권갑·곤·방패는 무공 계열대로, 암기는 던진다', () => {
    expect(effFamily('palm', null)).toBe('palm');
    expect(effFamily('fist', 'gauntlet')).toBe('fist');
    expect(effFamily('hidden', 'sword')).toBe('hidden');
  });
});
