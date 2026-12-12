// 전설 병기 전용기·천마강림 연출: FxKit의 공개 이펙트를 겹쳐 병기마다 다른 모양을 만든다.
// 턴제 3D 무대(Stage3D)와 액션 전투(ActionBattle)가 함께 쓴다.
import * as THREE from 'three';
import type { FxKit } from './fx';

const C = (h: string) => new THREE.Color(h);
/** 전용기 주색 (병기 성격) */
export const SIG_COLOR: Record<string, string> = {
  ruyi: '#e0a020', azure: '#18b0a0', heavendemon: '#b0101f', breaksky: '#ff7a10', vermilion: '#ff4a00', whitetiger: '#e8eef8',
  blacktortoise: '#2a6a7a', yellowdragon: '#f0c020', ghostshadow: '#3a3048', ganjiang: '#4aa0ff', taia: '#d8b040', thunder: '#a8d0ff',
  heavenfan: '#30b090', goldwhip: '#ffc830', taiqing: '#7ad0c0',
};

/**
 * 전용기 한 방. from/to는 공격자·상대 가슴, impact는 맞는 순간(초). 공용 비기 이펙트(kit.play, tier ultimate) 위에 더한다.
 * self: 회복·진갑처럼 자기에게 거는 수, close: 카메라가 바로 뒤에 있는 액션 전투 (시야를 가리는 기둥은 뺀다)
 */
export function playSignature(kit: FxKit, legendId: string, from: THREE.Vector3, to: THREE.Vector3, impact: number, opts: { miss?: boolean; self?: boolean; close?: boolean } = {}) {
  const c = C(SIG_COLOR[legendId] ?? '#e0b040');
  const ground = (v: THREE.Vector3) => v.clone().setY(0.05);
  const dir = to.clone().sub(from).setY(0).normalize();
  // 기 모으기: 발밑 고리와 기둥 (모든 전용기 공통)
  if (!opts.close) kit.pillar(ground(from), c, 1.2);
  kit.ring(ground(from), c, 0.9, 0, 0.7);
  kit.qi(from, c, 30, 1.2, 0, 0.9);
  if (opts.self) {
    if (legendId === 'blacktortoise') { for (let i = 0; i < 3; i++) kit.ring(ground(from), C('#5ab0c0'), 0.7 + i * 0.25, 0.1 + i * 0.12, 0.8); kit.blast(from, c, 0.9, 0.2); kit.lotus(ground(from), C('#7ad0e0'), 1.2, 0.15); }
    else { kit.taiji(from.clone().add(new THREE.Vector3(0, 0.6, 0)), 1.4, 0.1); kit.qi(from, C('#b8fff0'), 40, 1.4, 0.15, 1.1); kit.lotus(ground(from), c, 1.1, 0.2); }
    kit.shake = Math.max(kit.shake, 0.3);
    return;
  }
  const at = opts.miss ? to.clone().add(new THREE.Vector3(0.8, 0.3, 0.6)) : to;
  switch (legendId) {
    case 'ruyi': // 하늘에서 거대한 봉이 내려꽂힌다
      if (!opts.close) kit.pillar(ground(at), c, 0.8);
      kit.blast(ground(at).setY(0.4), c, 1.8, impact);
      for (let i = 0; i < 3; i++) kit.ring(ground(at), c, 1.2 + i * 0.6, impact + i * 0.06, 0.7);
      kit.dust(at.clone(), 2.2, impact);
      break;
    case 'azure':
      kit.dragon(from, at, c, impact - 0.6);
      kit.dragon(from.clone().add(new THREE.Vector3(0, 0.5, 0)), at, C('#8ff0e0'), impact - 0.5);
      break;
    case 'heavendemon': // 검붉은 검비가 쏟아지고 마기가 치솟는다
      kit.swordRain(at, c, impact - 0.15);
      kit.swordRain(at, C('#1a0006'), impact - 0.05);
      kit.slash(at, c, 2.4, impact, Math.PI * 0.25);
      kit.ambient('blood', at.clone(), 8);
      kit.inkPuff(at, 2, impact, '#2a0008');
      break;
    case 'breaksky':
      for (let i = 0; i < 4; i++) kit.ring(at, c, 0.8 + i * 0.5, impact + i * 0.05, 0.6);
      kit.blast(at, c, 1.4, impact);
      kit.sparks(at, C('#ffd080'), 80, 2, impact);
      break;
    case 'vermilion':
      kit.beam(from, at, c, 0.12, impact - 0.15);
      kit.blast(at, c, 1.5, impact);
      kit.ambient('fire', at.clone(), 10);
      kit.later(impact + 0.2, () => kit.ambient('fire', at.clone(), 10));
      break;
    case 'whitetiger': // 세 줄기 발톱
      for (let i = 0; i < 3; i++) kit.slash(at.clone().add(new THREE.Vector3(0, (i - 1) * 0.35, 0)), c, 1.9, impact + i * 0.05, Math.PI * 0.62);
      kit.slash(at, C('#ffffff'), 1.4, impact + 0.12, Math.PI * 0.6);
      break;
    case 'yellowdragon':
      kit.goldDragon(from, at, impact - 0.6);
      if (!opts.close) kit.pillar(ground(at), c, 1);
      kit.blast(at, c, 1.6, impact);
      break;
    case 'ghostshadow':
      kit.inkPuff(from, 1.6, 0, '#120c18');
      kit.slash(at, c, 1.6, impact, Math.PI * 0.1);
      kit.slash(at, C('#ff2030'), 0.9, impact + 0.04, Math.PI * 0.12);
      break;
    case 'ganjiang': // 암수 두 검: 푸른 검기와 붉은 검기가 엇갈린다
      kit.slash(at, c, 2, impact, Math.PI * 0.25);
      kit.slash(at, C('#ff5a4a'), 2, impact + 0.14, Math.PI * 0.75);
      kit.slash(at, C('#ffffff'), 1.2, impact + 0.26, Math.PI * 0.5);
      break;
    case 'taia':
      kit.sound(from, dir, c, impact - 0.3);
      kit.slash(at, c, 2.2, impact, Math.PI * 0.5);
      kit.blast(at, c, 1.2, impact);
      break;
    case 'thunder':
      kit.thunder(from, at, c, impact - 0.05);
      kit.thunder(from, at, C('#ffffff'), impact + 0.08);
      kit.later(impact + 0.15, () => kit.ambient('thunder', at.clone(), 6));
      break;
    case 'heavenfan':
      kit.taiji(from.clone().addScaledVector(dir, 0.8), 1.3, 0);
      kit.finger(from, at, c, 3, impact - 0.15);
      break;
    case 'goldwhip':
      kit.dragon(from, at, c, impact - 0.5);
      kit.ring(at, c, 1.2, impact);
      kit.ring(at, C('#fff0a0'), 0.8, impact + 0.1);
      break;
    default:
      kit.blast(at, c, 1.4, impact);
  }
  kit.later(impact, () => { kit.shake = Math.max(kit.shake, 1.2); kit.stop = Math.max(kit.stop, 0.18); });
}

/** 천마강림: 하늘에서 검붉은 마기가 내려와 몸에 스며든다 */
export function playAvatar(kit: FxKit, at: THREE.Vector3, close = false) {
  const red = C('#b0101f'), dark = C('#2a0008');
  const g = at.clone().setY(0.05);
  if (!close) { kit.pillar(g, dark, 1.0); kit.pillar(g, red, 0.8); }
  for (let i = 0; i < 4; i++) kit.ring(g, red, 0.8 + i * 0.7, 0.1 + i * 0.1, 0.9);
  kit.inkPuff(at.clone().setY(1.2), 2.2, 0.05, '#1a0006');
  kit.qi(at.clone().setY(1.3), red, 60, 1.8, 0.1, 1.2);
  kit.ambient('blood', at.clone().setY(1), 10);
  kit.later(0.25, () => kit.ambient('blood', at.clone().setY(1.6), 10));
  kit.later(0.3, () => { kit.shake = Math.max(kit.shake, 1.4); kit.stop = Math.max(kit.stop, 0.22); });
}

/** 강림한 동안 몸에서 흘러넘치는 마기 (프레임마다 조금씩) */
export function avatarAura(kit: FxKit, at: THREE.Vector3) {
  kit.ambient('blood', at.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.9, 0.3 + Math.random() * 1.6, (Math.random() - 0.5) * 0.9)), 2);
}
