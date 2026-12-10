import { ARTS, statCap } from './rules';
import type { Fighter } from './types';

const sword = (g: string, p: number) => ARTS.find((a) => a.family === 'sword' && a.grade === g && a.power === p)!;
const mind = (g: string) => ARTS.find((a) => a.family === 'mind' && a.grade === g && a.natures.length === 0) ?? ARTS.find((a) => a.family === 'mind' && a.grade === g)!;

export function testFighter(stage: number, artId = sword('basic', 1).id, mastery = 100, mindId = mind('basic').id): Fighter {
  const v = statCap(stage) * 0.7;
  return {
    id: `t${stage}`, name: 't', stage,
    stats: { con: v, str: v, agi: v, int: v, qi: v, luck: 10 },
    special: { sense: 0, intuition: 0, aura: 0, alert: 0, bone: 0 },
    arts: [{ artId, mastery }, { artId: mindId, mastery: 100 }],
    loadout: { attack: [artId, null], move: null, mind: mindId, conds: [] },
    weapon: null, shield: null,
  };
}

