// 종이와 먹 톤: 3D 장면을 2D 화면(종이·먹·주홍)과 같은 그림으로 맞춘다.
// - 실사풍 재질(MeshStandard/Physical)을 3단 명암의 툰 재질로 바꾼다 (노멀맵·금속 반사는 버린다)
// - 불투명한 물체에 먹선 윤곽(뒷면을 법선 방향으로 살짝 부풀린 껍질)을 두른다. 뼈대 있는 인물도 같은 뼈대로 따라 움직인다
// 이펙트(MeshBasic·투명)와 땅(userData.noInk)은 건드리지 않는다. 장면에 새로 들어온 물체는 렌더 직전에 한 번만 바꾼다.
import * as THREE from 'three';

export const INK = '#1f1a14';
/** 먹선 굵기 (화면 높이 대비 비율). 넓은 화면에서도 붓선처럼 보이도록 화면 기준으로 둔다 */
const LINE = 0.0028;

let gradient: THREE.DataTexture | null = null;
/** 3단 명암: 그늘 · 중간 · 빛. 가운데를 넓혀 수묵 담채처럼 납작하게 */
function gradientMap() {
  if (gradient) return gradient;
  const d = new Uint8Array([196, 196, 196, 255, 232, 232, 232, 255, 255, 255, 255, 255]);
  gradient = new THREE.DataTexture(d, 3, 1, THREE.RGBAFormat);
  gradient.minFilter = gradient.magFilter = THREE.NearestFilter;
  gradient.generateMipmaps = false;
  gradient.needsUpdate = true;
  return gradient;
}

/** 장면마다 원본 재질 → 툰 재질. 인물의 피격·예비 동작 번쩍임은 원본 재질의 emissive를 바꾸므로(avatar.ts) 매 프레임 옮겨 준다 */
interface InkBook { map: Map<THREE.Material, THREE.MeshToonMaterial>; pairs: [THREE.MeshStandardMaterial, THREE.MeshToonMaterial][] }
const bookOf = (scene: THREE.Object3D): InkBook => (scene.userData.ink ??= { map: new Map(), pairs: [] });
function toToon(m: THREE.Material, book: InkBook): THREE.Material {
  if (!(m instanceof THREE.MeshStandardMaterial)) return m;
  const hit = book.map.get(m);
  if (hit) return hit;
  // 금속은 빛을 받는 면을 조금 밝게 해 칼날이 한 줄로 번쩍이게 한다
  const metal = m.metalness > 0.5;
  const t = new THREE.MeshToonMaterial({
    name: m.name, color: m.color.clone().multiplyScalar(metal ? 1.25 : 1.08), map: m.map, gradientMap: gradientMap(),
    emissive: m.emissive.clone(), emissiveMap: m.emissiveMap, emissiveIntensity: m.emissiveIntensity,
    alphaMap: m.alphaMap, transparent: m.transparent, opacity: m.opacity, alphaTest: m.alphaTest,
    side: m.side, vertexColors: m.vertexColors, fog: m.fog,
  });
  book.map.set(m, t);
  book.pairs.push([m, t]);
  return t;
}

let lineMat: THREE.MeshBasicMaterial | null = null;
/** 먹선 재질: 뒷면만 그리고, 꼭짓점을 화면 공간에서 법선 방향으로 밀어 굵기를 일정하게 */
function outlineMaterial() {
  if (lineMat) return lineMat;
  lineMat = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide, fog: true });
  lineMat.onBeforeCompile = (sh) => {
    sh.uniforms.uLine = { value: LINE };
    sh.vertexShader = sh.vertexShader
      .replace('void main() {', 'uniform float uLine;\nvoid main() {')
      .replace('#include <project_vertex>', `#include <project_vertex>
  {
    vec3 n = normalize(normalMatrix * objectNormal);
    vec2 dir = normalize((projectionMatrix * vec4(n, 0.0)).xy + 1e-6);
    gl_Position.xy += dir * uLine * 2.0 * gl_Position.w;
  }`);
  };
  return lineMat;
}

function opaque(m: THREE.Material | THREE.Material[]) {
  const list = Array.isArray(m) ? m : [m];
  return list.every((x) => x instanceof THREE.MeshStandardMaterial && !x.transparent && x.opacity >= 1);
}

/** 장면을 닫을 때: 만든 툰 재질을 풀어 준다 */
export function inkDispose(scene: THREE.Scene) {
  const book = scene.userData.ink as InkBook | undefined;
  if (!book) return;
  for (const t of book.map.values()) t.dispose();
  book.map.clear(); book.pairs.length = 0;
}

/** 한 물체(와 그 아래)를 먹 톤으로. 이미 바꾼 것은 건너뛴다 */
export function inkify(root: THREE.Object3D) {
  const book = bookOf(root);
  const toon = (m: THREE.Material) => toToon(m, book);
  const add: [THREE.Object3D, THREE.Mesh][] = [];
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || o.userData.noInk || o.userData.inkLine) return;
    // 재질은 매번 본다: 나중에 실사풍 재질로 바뀐 부분(병기 교체 등)도 툰으로
    const raw = o.material;
    if (Array.isArray(raw) ? raw.some((x) => x instanceof THREE.MeshStandardMaterial) : raw instanceof THREE.MeshStandardMaterial) o.material = Array.isArray(raw) ? raw.map(toon) : toon(raw);
    if (o.userData.inked) return;
    o.userData.inked = true;
    const solid = opaque(raw);
    if (!solid || !o.geometry.attributes.normal) return;
    let line: THREE.Mesh;
    if (o instanceof THREE.SkinnedMesh) {
      const sk = new THREE.SkinnedMesh(o.geometry, outlineMaterial());
      sk.bind(o.skeleton, o.bindMatrix);
      sk.position.copy(o.position); sk.quaternion.copy(o.quaternion); sk.scale.copy(o.scale);
      line = sk;
      if (o.parent) add.push([o.parent, line]);
    } else {
      line = new THREE.Mesh(o.geometry, outlineMaterial());
      add.push([o, line]);
    }
    line.userData.inkLine = true;
    line.castShadow = false; line.receiveShadow = false;
    line.frustumCulled = o.frustumCulled;
    line.renderOrder = o.renderOrder;
    line.userData.inkOf = o;
  });
  for (const [parent, line] of add) parent.add(line);
}

/** 렌더 직전에 부른다: 새로 들어온 물체를 바꾸고, 인물 곁에 따로 붙인 윤곽의 보임을 원본에 맞춘다 */
export function inkPass(scene: THREE.Scene) {
  inkify(scene);
  for (const [src, t] of bookOf(scene).pairs) {
    t.emissive.copy(src.emissive); t.emissiveIntensity = src.emissiveIntensity;
    t.opacity = src.opacity; t.visible = src.visible;
  }
  scene.traverse((o) => {
    const src = o.userData.inkOf as THREE.Object3D | undefined;
    if (src && o.parent !== src) o.visible = src.visible;
  });
}
