// 렌더러 공용 설정: 종이와 먹 톤(ink.ts: 툰 명암·먹선), 필름 톤매핑, 환경 반사, 부드러운 그림자, 이펙트만 번지는 빛(블룸), 질감 있는 땅
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { groundMap, groundNormal, stoneMap } from './textures';
import { inkDispose, inkPass } from './ink';

export interface Stage {
  renderer: THREE.WebGLRenderer; scene: THREE.Scene; cam: THREE.PerspectiveCamera; sun: THREE.DirectionalLight;
  resize: (w: number, h: number) => void; render: () => void; dispose: () => void;
}

export function createStage(el: HTMLElement, opts: { fov: number; shadow: number; groundR: number; fog: [number, number] }): Stage {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  const mobile = window.innerWidth < 700;
  renderer.setPixelRatio(Math.min(mobile ? 1.5 : 2, window.devicePixelRatio));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping; // 한지 색을 해치지 않는 톤매핑
  renderer.toneMappingExposure = 0.9;
  el.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const sky = new THREE.Color('#e6dcc4');
  scene.background = sky;
  scene.fog = new THREE.Fog(sky, opts.fog[0], opts.fog[1]);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = env;
  scene.environmentIntensity = 0.55;

  const cam = new THREE.PerspectiveCamera(opts.fov, 1, 0.1, 140);
  scene.add(new THREE.HemisphereLight('#fff6e4', '#8a7a60', 0.9));
  // 툰 재질(ink.ts)은 환경 반사를 받지 않으므로, 그만큼을 고른 빛으로 채워 종이처럼 밝게 둔다
  scene.add(new THREE.AmbientLight('#fff4e0', 1.1));
  const sun = new THREE.DirectionalLight('#fff0d8', 2.1);
  sun.position.set(-5, 10, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -opts.shadow, right: opts.shadow, top: opts.shadow, bottom: -opts.shadow, near: 1, far: 40 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target);
  const rim = new THREE.DirectionalLight('#ffd49a', 1.6); // 역광: 윤곽을 살린다
  rim.position.set(5, 6, -9);
  scene.add(rim);

  const ground = new THREE.Mesh(new THREE.CircleGeometry(opts.groundR, 96), new THREE.MeshStandardMaterial({ map: groundMap(), normalMap: groundNormal(), normalScale: new THREE.Vector2(0.8, 0.8), roughness: 0.95 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  ground.userData.noInk = true; // 땅은 질감 그대로 (먹선을 두르지 않는다)
  scene.add(ground);

  // 이펙트만 번지게: 장면 밝기 1.1을 넘는 HDR 색(이펙트)만 블룸을 받는다
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, cam));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.85, 0.45, 1.5);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  return {
    renderer, scene, cam, sun,
    resize: (w, h) => { renderer.setSize(w, h, false); composer.setSize(w, h); bloom.resolution.set(w / 2, h / 2); cam.aspect = w / h; cam.updateProjectionMatrix(); },
    render: () => { inkPass(scene); composer.render(); },
    dispose: () => {
      scene.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose()); } });
      inkDispose(scene); env.dispose(); pmrem.dispose(); composer.dispose(); renderer.dispose();
      renderer.domElement.remove();
    },
  };
}

/** 인물이 서는 돌 단 */
export function platform(r1: number, r2: number) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, 0.14, 48), new THREE.MeshStandardMaterial({ map: stoneMap(), roughness: 0.9 }));
  m.receiveShadow = m.castShadow = true;
  return m;
}
