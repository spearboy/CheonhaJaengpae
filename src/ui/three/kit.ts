// Blender로 만든 소품 묶음(public/models/kit.glb): 병기 13종·삿갓·배경(소나무·바위·석등·패루).
// 원본 스크립트는 scripts/blender/build_models.py (meshopt로 압축해 둔다). 파일을 못 읽으면 null을 돌려주고, 부르는 쪽은 예전 도형으로 그린다.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

export interface Kit {
  /** 이름으로 소품 하나를 복제해 돌려준다. 재질도 복제하므로 인물마다 따로 물들일 수 있다 */
  get(name: string): THREE.Object3D | null;
  names: string[];
}

let pending: Promise<Kit | null> | null = null;
let ready: Kit | null = null;

export function loadKit(): Promise<Kit | null> {
  return (pending ??= new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`${import.meta.env.BASE_URL}models/kit.glb`).then((g) => {
    const byName = new Map<string, THREE.Object3D>();
    for (const o of g.scene.children) byName.set(o.name, o);
    ready = {
      names: [...byName.keys()],
      get(name) {
        const src = byName.get(name);
        if (!src) return null;
        const o = src.clone(true);
        o.position.set(0, 0, 0); o.quaternion.identity(); o.scale.setScalar(1);
        o.traverse((m) => {
          if (!(m instanceof THREE.Mesh)) return;
          m.castShadow = true; m.receiveShadow = true;
          m.material = (m.material as THREE.Material).clone();
        });
        return o;
      },
    };
    return ready;
  }).catch(() => null));
}
/** 이미 읽었으면 바로, 아니면 null */
export const kitNow = () => ready;

/** 소품 속 빈 노드(tip·base)를 찾는다. Blender가 겹치는 이름에 붙인 번호(tip.001 → tip001)는 무시한다 */
export function node(o: THREE.Object3D, name: string): THREE.Object3D | null {
  const re = new RegExp(`^${name}\\d*$`);
  let hit: THREE.Object3D | null = null;
  o.traverse((c) => { if (!hit && re.test(c.name)) hit = c; });
  return hit;
}

/** 물들이기(tint)에 쓸 표준 재질을 모은다 */
export function standardMats(o: THREE.Object3D): THREE.MeshStandardMaterial[] {
  const out: THREE.MeshStandardMaterial[] = [];
  o.traverse((m) => { if (m instanceof THREE.Mesh && m.material instanceof THREE.MeshStandardMaterial) out.push(m.material); });
  return out;
}
