// 전투 효과음: 파일 없이 WebAudio로 합성한다
let ctx: AudioContext | null = null;
let muted = (() => { try { return localStorage.getItem('cj-mute') === '1'; } catch { return false; } })();

export const isMuted = () => muted;
export function setMuted(v: boolean) {
  muted = v;
  try { localStorage.setItem('cj-mute', v ? '1' : '0'); } catch { /* 저장 못 해도 동작 */ }
}

function ac() {
  if (muted) return null;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch { return null; }
}

function noise(c: AudioContext, dur: number, freq: number, q: number, gain: number, at = 0) {
  const buf = c.createBuffer(1, Math.ceil(c.sampleRate * dur), c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2;
  const src = c.createBufferSource(); src.buffer = buf;
  const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  const g = c.createGain(); g.gain.value = gain;
  src.connect(f).connect(g).connect(c.destination);
  src.start(c.currentTime + at);
}

function tone(c: AudioContext, freq: number, dur: number, gain: number, type: OscillatorType = 'sine', at = 0, slide = 1) {
  const t = c.currentTime + at;
  const o = c.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(freq, t);
  o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination);
  o.start(t); o.stop(t + dur);
}

export const sfx = {
  hit(heavy = false) {
    const c = ac(); if (!c) return;
    noise(c, heavy ? 0.22 : 0.12, heavy ? 900 : 1600, 0.8, heavy ? 0.9 : 0.6);
    tone(c, heavy ? 110 : 160, heavy ? 0.3 : 0.15, heavy ? 0.7 : 0.45, 'sine', 0, 0.5);
  },
  crit() {
    const c = ac(); if (!c) return;
    noise(c, 0.08, 4000, 2, 0.5);
    this.hit(true);
    tone(c, 1400, 0.25, 0.12, 'triangle', 0.02, 0.6);
  },
  miss() {
    const c = ac(); if (!c) return;
    noise(c, 0.25, 2500, 3, 0.35);
  },
  block() {
    const c = ac(); if (!c) return;
    tone(c, 620, 0.18, 0.25, 'square', 0, 0.9);
    noise(c, 0.06, 3000, 4, 0.3);
  },
  heal() {
    const c = ac(); if (!c) return;
    [660, 880, 1320].forEach((f, i) => tone(c, f, 0.4, 0.12, 'sine', i * 0.07));
  },
  gong() { // 비기 발동
    const c = ac(); if (!c) return;
    tone(c, 82, 2.2, 0.8, 'sine');
    tone(c, 164, 1.6, 0.3, 'triangle');
    tone(c, 247, 1.2, 0.15, 'sine');
    noise(c, 0.5, 300, 0.5, 0.4);
  },
  focus(level: 0 | 1 | 2) {
    const c = ac(); if (!c) return;
    if (level === 2) { tone(c, 990, 0.3, 0.2, 'triangle'); tone(c, 1480, 0.4, 0.15, 'triangle', 0.06); }
    else if (level === 1) tone(c, 740, 0.2, 0.15, 'triangle');
    else tone(c, 200, 0.15, 0.15, 'sawtooth', 0, 0.7);
  },
  end(win: boolean) {
    const c = ac(); if (!c) return;
    if (win) [392, 523, 659, 784].forEach((f, i) => tone(c, f, 0.6, 0.15, 'triangle', i * 0.12));
    else [330, 262, 196].forEach((f, i) => tone(c, f, 0.8, 0.18, 'sine', i * 0.2));
  },
};
