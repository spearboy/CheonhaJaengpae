import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { inkDispose, inkPass } from './ink';

describe('종이와 먹 톤', () => {
  it('실사풍 재질을 툰으로 바꾸고 먹선을 두르며, 원본의 번쩍임(emissive)을 따라간다', () => {
    const scene = new THREE.Scene();
    const src = new THREE.MeshStandardMaterial({ color: '#884422' });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), src);
    const fx = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial({ transparent: true }));
    scene.add(mesh, fx);
    inkPass(scene);
    expect(mesh.material).toBeInstanceOf(THREE.MeshToonMaterial);
    expect(mesh.children.some((c) => c.userData.inkLine)).toBe(true);
    expect(fx.material).toBeInstanceOf(THREE.MeshBasicMaterial);
    expect(fx.children.length).toBe(0);
    src.emissive.set('#ff0000');
    inkPass(scene);
    expect((mesh.material as unknown as THREE.MeshToonMaterial).emissive.r).toBe(1);
    // 두 번 돌려도 먹선은 하나
    inkPass(scene);
    expect(mesh.children.filter((c) => c.userData.inkLine).length).toBe(1);
    inkDispose(scene);
  });
});
