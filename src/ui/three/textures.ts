// 절차적 질감: 그림 파일 없이 캔버스로 비단·피부·머리카락·쇠·나무·모래·붓자국을 그린다 (한 번 만들고 재사용)
import * as THREE from 'three';

const cache = new Map<string, THREE.Texture>();
function canvas(key: string, w: number, h: number, draw: (x: CanvasRenderingContext2D) => void, opts: { repeat?: number; color?: boolean } = {}) {
  const k = key;
  const hit = cache.get(k);
  if (hit) return hit;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (opts.repeat) t.repeat.set(opts.repeat, opts.repeat);
  if (opts.color) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  cache.set(k, t);
  return t;
}
const rnd = (() => { let s = 1234567; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();

/** 높이 그림(회색) → 법선 그림 */
function toNormal(key: string, src: (x: CanvasRenderingContext2D) => void, w = 256, strength = 2.5, repeat = 1) {
  return canvas(key, w, w, (x) => {
    const tmp = document.createElement('canvas'); tmp.width = tmp.height = w;
    const tx = tmp.getContext('2d')!; src(tx);
    const h = tx.getImageData(0, 0, w, w).data;
    const out = x.createImageData(w, w);
    const at = (i: number, j: number) => h[(((j + w) % w) * w + ((i + w) % w)) * 4] / 255;
    for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) {
      const dx = (at(i + 1, j) - at(i - 1, j)) * strength, dy = (at(i, j + 1) - at(i, j - 1)) * strength;
      const n = new THREE.Vector3(-dx, -dy, 1).normalize();
      const o = (j * w + i) * 4;
      out.data[o] = (n.x * 0.5 + 0.5) * 255; out.data[o + 1] = (n.y * 0.5 + 0.5) * 255; out.data[o + 2] = (n.z * 0.5 + 0.5) * 255; out.data[o + 3] = 255;
    }
    x.putImageData(out, 0, 0);
  }, { repeat });
}

// ───── 비단: 가는 씨실·날실과 얼룩
const weave = (x: CanvasRenderingContext2D) => {
  x.fillStyle = '#d8d8d8'; x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 256; i += 4) {
    x.fillStyle = `rgba(255,255,255,${0.25 + rnd() * 0.2})`; x.fillRect(0, i, 256, 2);
    x.fillStyle = `rgba(0,0,0,${0.08 + rnd() * 0.08})`; x.fillRect(i, 0, 1.5, 256);
  }
  for (let k = 0; k < 900; k++) { x.fillStyle = `rgba(0,0,0,${rnd() * 0.06})`; x.fillRect(rnd() * 256, rnd() * 256, 2 + rnd() * 6, 1); }
};
export const clothMap = () => canvas('cloth', 256, 256, (x) => { weave(x); }, { repeat: 3, color: true });
export const clothNormal = () => toNormal('clothN', weave, 256, 1.6, 3);

// ───── 테두리 수: 구름무늬 금실
export const trimMap = () => canvas('trim', 256, 64, (x) => {
  x.fillStyle = '#e9dcc0'; x.fillRect(0, 0, 256, 64);
  x.strokeStyle = '#b08a2b'; x.lineWidth = 3;
  x.beginPath(); x.moveTo(0, 6); x.lineTo(256, 6); x.moveTo(0, 58); x.lineTo(256, 58); x.stroke();
  x.lineWidth = 2.4;
  for (let i = 0; i < 256; i += 32) { // 구름 소용돌이
    x.beginPath(); x.arc(i + 16, 32, 10, Math.PI, Math.PI * 2.6); x.stroke();
    x.beginPath(); x.arc(i + 16, 32, 4, 0, Math.PI * 1.5); x.stroke();
  }
}, { color: true });

// ───── 피부: 미세한 얼룩
export const skinMap = () => canvas('skin', 128, 128, (x) => {
  x.fillStyle = '#f0f0f0'; x.fillRect(0, 0, 128, 128);
  for (let k = 0; k < 600; k++) { x.fillStyle = `rgba(${200 + rnd() * 55},${150 + rnd() * 40},${140 + rnd() * 40},${rnd() * 0.08})`; x.beginPath(); x.arc(rnd() * 128, rnd() * 128, 1 + rnd() * 4, 0, 7); x.fill(); }
}, { color: true });

// ───── 머리카락: 결 따라 흐르는 가닥
const hairH = (x: CanvasRenderingContext2D) => {
  x.fillStyle = '#808080'; x.fillRect(0, 0, 256, 256);
  for (let k = 0; k < 500; k++) { const px = rnd() * 256; x.strokeStyle = `rgba(${rnd() > 0.5 ? 255 : 0},${rnd() > 0.5 ? 255 : 0},${rnd() > 0.5 ? 255 : 0},0.18)`; x.lineWidth = 0.6 + rnd(); x.beginPath(); x.moveTo(px, 0); x.bezierCurveTo(px + rnd() * 10 - 5, 90, px + rnd() * 10 - 5, 170, px + rnd() * 8 - 4, 256); x.stroke(); }
};
export const hairMap = () => canvas('hair', 256, 256, (x) => { x.fillStyle = '#2a2420'; x.fillRect(0, 0, 256, 256); for (let k = 0; k < 400; k++) { const px = rnd() * 256; x.strokeStyle = `rgba(${90 + rnd() * 60},${80 + rnd() * 50},${70 + rnd() * 40},0.35)`; x.lineWidth = 0.7; x.beginPath(); x.moveTo(px, 0); x.bezierCurveTo(px + 4, 90, px - 4, 170, px, 256); x.stroke(); } }, { repeat: 2, color: true });
export const hairNormal = () => toNormal('hairN', hairH, 256, 2, 2);

// ───── 쇠: 갈아낸 결
const brushed = (x: CanvasRenderingContext2D) => { x.fillStyle = '#c8c8c8'; x.fillRect(0, 0, 256, 256); for (let k = 0; k < 700; k++) { x.fillStyle = `rgba(${rnd() > 0.5 ? 255 : 40},${rnd() > 0.5 ? 255 : 40},${rnd() > 0.5 ? 255 : 40},${rnd() * 0.12})`; x.fillRect(0, rnd() * 256, 256, 0.6 + rnd()); } };
export const steelMap = () => canvas('steel', 256, 256, brushed, { color: true });
export const steelRough = () => canvas('steelR', 128, 128, (x) => { x.fillStyle = '#444'; x.fillRect(0, 0, 128, 128); for (let k = 0; k < 300; k++) { x.fillStyle = `rgba(255,255,255,${rnd() * 0.15})`; x.fillRect(0, rnd() * 128, 128, 1); } });

// ───── 나무: 나뭇결
const grain = (x: CanvasRenderingContext2D) => { x.fillStyle = '#8a8a8a'; x.fillRect(0, 0, 128, 256); for (let k = 0; k < 60; k++) { const px = rnd() * 128; x.strokeStyle = `rgba(0,0,0,${0.15 + rnd() * 0.2})`; x.lineWidth = 0.5 + rnd() * 2; x.beginPath(); x.moveTo(px, 0); for (let y = 0; y <= 256; y += 16) x.lineTo(px + Math.sin(y * 0.05 + k) * 3, y); x.stroke(); } };
export const woodMap = () => canvas('wood', 128, 256, (x) => { grain(x); }, { color: true });
export const woodNormal = () => toNormal('woodN', grain, 128, 2);

// ───── 땅: 모래·잔돌·흙얼룩
const sand = (x: CanvasRenderingContext2D) => {
  x.fillStyle = '#909090'; x.fillRect(0, 0, 512, 512);
  for (let k = 0; k < 9000; k++) { const v = 90 + rnd() * 90; x.fillStyle = `rgba(${v},${v},${v},0.5)`; x.fillRect(rnd() * 512, rnd() * 512, 1 + rnd() * 2, 1 + rnd() * 2); }
  for (let k = 0; k < 140; k++) { const v = 60 + rnd() * 160; x.fillStyle = `rgb(${v},${v},${v})`; x.beginPath(); x.ellipse(rnd() * 512, rnd() * 512, 1.5 + rnd() * 4, 1 + rnd() * 3, rnd() * 3, 0, 7); x.fill(); }
};
export const groundMap = () => canvas('ground', 512, 512, (x) => {
  x.fillStyle = '#d9cdaf'; x.fillRect(0, 0, 512, 512);
  for (let k = 0; k < 40; k++) { const g = x.createRadialGradient(0, 0, 0, 0, 0, 60 + rnd() * 80); g.addColorStop(0, `rgba(${150 + rnd() * 40},${125 + rnd() * 30},${90},0.18)`); g.addColorStop(1, 'rgba(0,0,0,0)'); x.save(); x.translate(rnd() * 512, rnd() * 512); x.fillStyle = g; x.fillRect(-150, -150, 300, 300); x.restore(); }
  for (let k = 0; k < 6000; k++) { const v = rnd(); x.fillStyle = `rgba(${v > 0.5 ? 255 : 90},${v > 0.5 ? 245 : 75},${v > 0.5 ? 225 : 55},${rnd() * 0.25})`; x.fillRect(rnd() * 512, rnd() * 512, 1.5, 1.5); }
}, { repeat: 14, color: true });
export const groundNormal = () => toNormal('groundN', sand, 512, 1.4, 14);

// ───── 돌판: 깨진 돌 무늬
export const stoneMap = () => canvas('stone', 256, 256, (x) => {
  x.fillStyle = '#b9aa88'; x.fillRect(0, 0, 256, 256);
  for (let k = 0; k < 3000; k++) { const v = rnd(); x.fillStyle = `rgba(${v > 0.5 ? 230 : 110},${v > 0.5 ? 220 : 95},${v > 0.5 ? 190 : 70},${rnd() * 0.3})`; x.fillRect(rnd() * 256, rnd() * 256, 2, 2); }
  x.strokeStyle = 'rgba(70,55,40,0.55)'; x.lineWidth = 1.5;
  for (let k = 0; k < 12; k++) { x.beginPath(); let px = rnd() * 256, py = rnd() * 256; x.moveTo(px, py); for (let s = 0; s < 6; s++) { px += rnd() * 40 - 20; py += rnd() * 40 - 20; x.lineTo(px, py); } x.stroke(); }
}, { repeat: 2, color: true });

// ───── 붓자국: 마른 붓으로 그은 초승달 (검기)
export const brushArc = () => canvas('brush', 512, 256, (x) => {
  x.translate(256, 250);
  for (let k = 0; k < 140; k++) {
    const r = 170 + rnd() * 70, a0 = Math.PI * (1.08 + rnd() * 0.06), a1 = Math.PI * (1.86 + rnd() * 0.08);
    x.strokeStyle = `rgba(255,255,255,${0.04 + rnd() * 0.12})`;
    x.lineWidth = 1 + rnd() * 3.5;
    x.beginPath(); x.arc(0, 0, r, a0, a1); x.stroke();
  }
  const g = x.createLinearGradient(-256, 0, 256, 0); // 끝으로 갈수록 가늘고 옅게
  g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.25, 'rgba(0,0,0,0)'); g.addColorStop(0.75, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,1)');
  x.globalCompositeOperation = 'destination-out'; x.fillStyle = g; x.fillRect(-256, -256, 512, 512);
});

// ───── 연기·불꽃: 부드러운 덩어리 여러 겹
export const smokeTex = () => canvas('smoke', 128, 128, (x) => {
  for (let k = 0; k < 18; k++) { const g = x.createRadialGradient(0, 0, 0, 0, 0, 20 + rnd() * 26); g.addColorStop(0, `rgba(255,255,255,${0.25 + rnd() * 0.2})`); g.addColorStop(1, 'rgba(255,255,255,0)'); x.save(); x.translate(40 + rnd() * 48, 40 + rnd() * 48); x.fillStyle = g; x.fillRect(-64, -64, 128, 128); x.restore(); }
});
export const flameTex = () => canvas('flame', 64, 128, (x) => {
  const g = x.createRadialGradient(32, 90, 2, 32, 80, 40);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,255,255,0.8)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.beginPath(); x.moveTo(32, 4); x.bezierCurveTo(56, 50, 60, 100, 32, 124); x.bezierCurveTo(4, 100, 8, 50, 32, 4); x.fill();
});
