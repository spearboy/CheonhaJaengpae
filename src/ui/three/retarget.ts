// 동작 옮겨 붙이기: 2편(언리얼식 뼈 이름) 동작을 1편 뼈대(DEF- 이름)로 굽는다.
// 각 뼈가 기본 자세에서 세계 기준으로 얼마나 돌았는지를 옮겨, 뼈의 축 방향이 달라도 같은 자세가 나오게 한다.
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';

const SIDE = (ue: string, def: string) => [[`${ue}_l`, `${def}L`], [`${ue}_r`, `${def}R`]];
/** 언리얼식 이름 → 1편 이름 (three가 이름의 '.'을 지우므로 지운 꼴로 적는다) */
const MAP: Record<string, string> = Object.fromEntries([
  ['pelvis', 'DEF-hips'], ['spine_01', 'DEF-spine001'], ['spine_02', 'DEF-spine002'], ['spine_03', 'DEF-spine003'], ['neck_01', 'DEF-neck'], ['Head', 'DEF-head'],
  ...SIDE('clavicle', 'DEF-shoulder'), ...SIDE('upperarm', 'DEF-upper_arm'), ...SIDE('lowerarm', 'DEF-forearm'), ...SIDE('hand', 'DEF-hand'),
  ...SIDE('thigh', 'DEF-thigh'), ...SIDE('calf', 'DEF-shin'), ...SIDE('foot', 'DEF-foot'), ...SIDE('ball', 'DEF-toe'),
  ...['index', 'middle', 'ring', 'pinky'].flatMap((f) => [1, 2, 3].flatMap((n) => SIDE(`${f}_0${n}`, `DEF-f_${f}0${n}`))),
  ...[1, 2, 3].flatMap((n) => SIDE(`thumb_0${n}`, `DEF-thumb0${n}`)),
] as [string, string][]);

const skinOf = (o: THREE.Object3D) => { let s: THREE.SkinnedMesh | null = null; o.traverse((x) => { if (!s && x instanceof THREE.SkinnedMesh) s = x; }); return s as THREE.SkinnedMesh | null; };
/** 기본 자세에서 각 뼈의 세계 회전·위치 (동작을 걸기 전 노드 그대로) */
function restWorld(skin: THREE.SkinnedMesh) {
  const out = new Map<THREE.Bone, { q: THREE.Quaternion; p: THREE.Vector3 }>();
  for (const b of skin.skeleton.bones) out.set(b, { q: b.getWorldQuaternion(new THREE.Quaternion()), p: b.getWorldPosition(new THREE.Vector3()) });
  return out;
}

/** 원본 장면의 동작들을 대상 장면의 뼈대로 굽는다. 골반의 수평 이동은 지운다 */
export function retargetClips(srcScene: THREE.Object3D, clips: THREE.AnimationClip[], tgtScene: THREE.Object3D, fps = 30): THREE.AnimationClip[] {
  const src = cloneSkinned(srcScene);
  src.updateMatrixWorld(true); tgtScene.updateMatrixWorld(true);
  const sSkin = skinOf(src), tSkin = skinOf(tgtScene);
  if (!sSkin || !tSkin) return [];
  const sRest = restWorld(sSkin), tRest = restWorld(tSkin);
  const sByName = new Map(sSkin.skeleton.bones.map((b) => [b.name, b]));
  const tBones = tSkin.skeleton.bones;
  const pairs = tBones.map((tb) => { const sn = Object.keys(MAP).find((k) => MAP[k] === tb.name); return sn ? sByName.get(sn) ?? null : null; });
  // 대상 뼈를 부모부터 차례로 (부모가 뼈가 아니면 고정된 세계 회전)
  const order: THREE.Bone[] = [];
  const visit = (b: THREE.Bone) => { order.push(b); b.children.forEach((c) => { if (c instanceof THREE.Bone && tBones.includes(c)) visit(c); }); };
  tBones.filter((b) => !(b.parent instanceof THREE.Bone) || !tBones.includes(b.parent as THREE.Bone)).forEach(visit);
  const restLocal = new Map(tBones.map((b) => [b, b.quaternion.clone()]));
  const outsideQ = new Map<THREE.Bone, THREE.Quaternion>();
  for (const b of order) if (!(b.parent instanceof THREE.Bone) || !tBones.includes(b.parent as THREE.Bone)) outsideQ.set(b, b.parent!.getWorldQuaternion(new THREE.Quaternion()));
  // 골반 이동: 키 비율로 줄이고, 부모 공간으로 옮긴다
  const sPelvis = sByName.get('pelvis')!, tHips = tBones.find((b) => b.name === 'DEF-hips')!;
  const ratio = tRest.get(tHips)!.p.y / Math.max(1e-3, sRest.get(sPelvis)!.p.y);
  const hipParentInv = new THREE.Matrix3().setFromMatrix4(tHips.parent!.matrixWorld.clone().invert());
  const hipRestLocal = tHips.position.clone();

  const mixer = new THREE.AnimationMixer(src);
  const out: THREE.AnimationClip[] = [];
  const wq = new THREE.Quaternion(), d = new THREE.Quaternion(), inv = new THREE.Quaternion(), sp = new THREE.Vector3();
  for (const clip of clips) {
    const n = Math.max(2, Math.ceil(clip.duration * fps) + 1);
    const times = new Float32Array(n);
    const qv = new Map<THREE.Bone, Float32Array>(order.map((b) => [b, new Float32Array(n * 4)]));
    const pv = new Float32Array(n * 3);
    mixer.stopAllAction();
    const act = mixer.clipAction(clip); act.play();
    for (let f = 0; f < n; f++) {
      const t = Math.min(clip.duration, f / fps);
      times[f] = t;
      act.time = t; mixer.update(0); src.updateMatrixWorld(true);
      const world = new Map<THREE.Bone, THREE.Quaternion>();
      for (const b of order) {
        const parentW = outsideQ.get(b) ?? world.get(b.parent as THREE.Bone)!;
        const sb = pairs[tBones.indexOf(b)];
        let W: THREE.Quaternion;
        if (sb) { // 원본 뼈가 기본 자세에서 돈 만큼 대상 뼈도 돌린다
          sb.getWorldQuaternion(wq);
          d.copy(wq).multiply(inv.copy(sRest.get(sb)!.q).invert());
          W = d.clone().multiply(tRest.get(b)!.q);
        } else W = parentW.clone().multiply(restLocal.get(b)!);
        world.set(b, W);
        const local = inv.copy(parentW).invert().multiply(W);
        qv.get(b)!.set([local.x, local.y, local.z, local.w], f * 4);
      }
      sPelvis.getWorldPosition(sp).sub(sRest.get(sPelvis)!.p).multiplyScalar(ratio);
      sp.x = 0; sp.z = 0; // 수평 이동은 게임이 맡는다: 높이(웅크림·도약)만 남긴다
      sp.applyMatrix3(hipParentInv).add(hipRestLocal);
      pv.set([sp.x, sp.y, sp.z], f * 3);
    }
    const tracks: THREE.KeyframeTrack[] = order.filter((b) => pairs[tBones.indexOf(b)]).map((b) => new THREE.QuaternionKeyframeTrack(`${b.name}.quaternion`, times, qv.get(b)!));
    tracks.push(new THREE.VectorKeyframeTrack(`${tHips.name}.position`, times, pv));
    out.push(new THREE.AnimationClip(clip.name, clip.duration, tracks));
  }
  mixer.stopAllAction();
  return out;
}
