// 기획서(docs/design/*.md)의 표를 게임 데이터 JSON으로 변환한다. 실행: node scripts/build-data.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const read = (f) => readFileSync(new URL(`../docs/design/${f}`, import.meta.url), 'utf8');
const clean = (s) => s.replace(/\*/g, '').trim();
const cells = (line) => line.split('|').slice(1, -1).map((c) => c.trim());

/** 표 하나씩: [{section, header, rows}] */
function tables(md) {
  const out = [];
  let section = '';
  let cur = null;
  for (const line of md.split(/\r?\n/).map((l) => l.trimEnd())) {
    if (line.startsWith('#')) section = line.replace(/^#+\s*/, '');
    if (!line.startsWith('|')) { cur = null; continue; }
    if (/^\|(-+\|)+$/.test(line)) continue;
    if (!cur) { cur = { section, header: cells(line), rows: [] }; out.push(cur); continue; }
    cur.rows.push(cells(line));
  }
  return out;
}

const ALIGN = { 정: 'orthodox', 사: 'unorthodox', 마: 'demonic', 중: 'neutral', 외: 'outland', 관: 'imperial' };
const GROUP = {
  구파일방: 'ninesects', '오악검파·종교 문파·기타 정파': 'orthodox', '오대세가·기타 세가': 'clan',
  '사파 (흑도·정보조직·살수)': 'unorthodox', '사교·마교': 'demonic', '정사지간 (방회·표국·상단)': 'neutral',
  새외무림: 'outland', '황실·신비세력': 'imperial',
};

const sectMd = read('01-sects.md');
const sects = [];
const byName = new Map();
for (const t of tables(sectMd)) {
  if (GROUP[t.section] && t.header.length === 5) {
    for (const [name, al, desc, basics, cores] of t.rows) {
      const s = {
        id: `s${sects.length}`, name: clean(name), align: ALIGN[al], group: GROUP[t.section], desc: clean(desc),
        basicNames: basics.includes('없음') ? [] : basics.split(',').map(clean),
        coreNames: cores.split(',').map(clean), intro: '', fits: '', title: '',
      };
      sects.push(s); byName.set(s.name, s); byName.set(s.name.replace(/\(.*\)/, ''), s);
    }
  } else if (t.header[1] === '소개') {
    for (const [name, intro, fits] of t.rows) {
      const s = byName.get(clean(name));
      if (s) Object.assign(s, { intro: clean(intro), fits: clean(fits) });
    }
  } else if (t.header[1] === '문파 · 칭호') {
    for (const [, list] of t.rows) {
      for (const part of list.split('·').map((x) => x.trim())) {
        // "소림사 금강나한" → 마지막 단어가 칭호. 앞이 문파 이름(공백 포함 가능)
        const i = part.lastIndexOf(' ');
        const s = byName.get(part.slice(0, i).trim());
        if (s) s.title = part.slice(i + 1);
      }
    }
  }
}

const GRADE = { 잡기: 'misc', 기본: 'basic', 핵심: 'core', 비전: 'secret' };
const FAMILY = {
  심법: 'mind', 검법: 'sword', '창·봉': 'spear', 도법: 'blade', 권각: 'fist', '장·지': 'palm', 암기: 'hidden',
  경공: 'movement', 진법: 'formation', 독공: 'poison', 의술: 'medicine', 기예: 'craft',
};
const STAT = { 근력: 'str', 체력: 'con', 민첩: 'agi', 지식: 'int', 내공: 'qi', 행운: 'luck' };
const NATURE = { 음: 'yin', 양: 'yang', 정: 'righteous', 마: 'demonic', 불: 'buddhist', 도: 'taoist', 강: 'hard', 유: 'soft' };

const artMd = read('02-martial-arts.md');
const arts = [];
const missingSect = new Set();
for (const t of tables(artMd)) {
  if (t.header[0] === '무공' && t.header.length === 4) {
    // 잡기 표: 무공 | 계열 | 배우는 곳 | 비고
    for (const [name, fam, where, note] of t.rows) {
      const family = FAMILY[fam];
      const [main, sub] = statsFor(family);
      arts.push({
        id: `a${arts.length}`, name: clean(name), sectId: null, grade: 'misc', family,
        natures: [], power: family === 'mind' ? 0.85 : 0.8, main, sub, desc: clean(note), where: clean(where),
      });
    }
    continue;
  }
  if (t.header[0] !== '문파' || t.header.length !== 8) continue;
  let sectName = '';
  for (const [sn, name, grade, fam, nat, power, stats, desc] of t.rows) {
    if (sn !== '〃') sectName = clean(sn);
    const sect = byName.get(sectName);
    if (!sect) missingSect.add(sectName);
    const [m, s] = stats.split('/').map((x) => STAT[x.trim()]);
    const mult = power.match(/[\d.]+$/);
    arts.push({
      id: `a${arts.length}`, name: clean(name), sectId: sect?.id ?? null, grade: GRADE[grade], family: FAMILY[fam],
      natures: nat.split('·').map((x) => NATURE[x.trim()]).filter(Boolean),
      power: mult ? Number(mult[0]) : 1, main: m, sub: s, desc: clean(desc),
    });
  }
}

function statsFor(family) {
  return {
    mind: ['qi', 'int'], sword: ['str', 'agi'], spear: ['str', 'agi'], blade: ['str', 'con'], fist: ['str', 'con'],
    palm: ['qi', 'str'], hidden: ['agi', 'str'], movement: ['agi', 'qi'],
  }[family] ?? ['int', 'qi'];
}

// 무공 데이터 표에 없는 문파 무공은 문파 목록의 이름으로 채운다 (기본=1.0, 핵심=1.2, 마지막 핵심이 심법이면 그것)
for (const s of sects) {
  const have = new Set(arts.filter((a) => a.sectId === s.id).map((a) => a.name));
  const add = (raw, grade) => {
    const name = raw.replace(/\(.*?\)/g, '').trim();
    if (have.has(name) || have.has(raw)) return;
    const family = guessFamily(raw);
    const [main, sub] = statsFor(family);
    const power = family === 'mind' ? (grade === 'basic' ? 1.0 : 1.2) : grade === 'basic' ? 1.0 : 1.2;
    arts.push({ id: `a${arts.length}`, name, sectId: s.id, grade, family, natures: [], power, main, sub, desc: '' });
  };
  s.basicNames.forEach((n) => add(n, 'basic'));
  s.coreNames.forEach((n) => add(n, 'core'));
  // 하산 개념이 없는 세력도 시작 심법은 있어야 한다
  if (!arts.some((a) => a.sectId === s.id && a.family === 'mind' && a.grade === 'basic')) {
    const [main, sub] = statsFor('mind');
    arts.push({ id: `a${arts.length}`, name: `${s.name.replace(/\(.*\)/, '')} 토납법`, sectId: s.id, grade: 'basic', family: 'mind', natures: [], power: 1.0, main, sub, desc: `${s.name}의 입문 호흡법` });
  }
}

function guessFamily(raw) {
  const tag = raw.match(/\((.+?)\)/)?.[1];
  if (tag && FAMILY[tag]) return FAMILY[tag];
  if (tag === '암기') return 'hidden';
  const n = raw.replace(/\(.*?\)/g, '');
  const rules = [
    [/보$|보법|종$|미보|신법|경공/, 'movement'], [/심법|토납|호흡|신공$|공$|경$|심경|대법|단련법|잠식법|양생|진언/, 'mind'],
    [/침술|침$|금침|비도|표$|암기|수리검|신망/, 'hidden'], [/도$|도법|도술|대도/, 'blade'], [/검|섬/, 'sword'], [/창|봉/, 'spear'],
    [/장$|장법|장 기초|조$|수$|지$|수인/, 'palm'], [/권|퇴|각|씨름/, 'fist'], [/진$|진도|기문|팔괘/, 'formation'], [/독/, 'poison'], [/의|회춘/, 'medicine'],
  ];
  for (const [re, f] of rules) if (re.test(n)) return f;
  return 'craft';
}

if (missingSect.size) console.warn('무공 표에만 있는 문파:', [...missingSect]);
for (const s of sects) { delete s.basicNames; delete s.coreNames; }
mkdirSync(new URL('../src/data/', import.meta.url), { recursive: true });
writeFileSync(new URL('../src/data/sects.json', import.meta.url), JSON.stringify(sects, null, 1));
writeFileSync(new URL('../src/data/arts.json', import.meta.url), JSON.stringify(arts, null, 1));
const noTitle = sects.filter((s) => !s.title).map((s) => s.name);
console.log(`문파 ${sects.length}개, 무공 ${arts.length}개`, noTitle.length ? `칭호 없음: ${noTitle}` : '');

// ───────── 초식 데이터 병합: moves/part*.json + moves/canon.json(원작 확인분이 우선) → moves.json ─────────
import { readdirSync, existsSync } from 'node:fs';
const movesDir = new URL('../src/data/moves/', import.meta.url);
if (existsSync(movesDir)) {
  const files = readdirSync(movesDir).filter((f) => f.endsWith('.json')).sort((a, b) => (a === 'canon.json') - (b === 'canon.json'));
  const merged = {};
  for (const f of files) Object.assign(merged, JSON.parse(readFileSync(new URL(f, movesDir), 'utf8')));
  // 무공 이름 표기 차이 보정: 키에서 '*'·괄호 제거
  const norm = {};
  for (const [k, v] of Object.entries(merged)) norm[k.replace(/\*/g, '').replace(/\(.*?\)/g, '').trim()] = v;
  // 다른 무공과 겹치는 초식명은 뒤쪽 것을 무공 이름 첫 글자로 구분
  const seen = new Map();
  for (const [k, v] of Object.entries(norm)) {
    const fix = (m) => { if (seen.has(m) && seen.get(m) !== k) return k.slice(0, 2) + m.slice(2); seen.set(m, k); return m; };
    v.moves = (v.moves ?? []).map(fix); v.finishers = (v.finishers ?? []).map(fix); v.ultimate = fix(v.ultimate);
  }
  // 설명이 없던 무공에 desc 채우기
  const artsPath = new URL('../src/data/arts.json', import.meta.url);
  const artsData = JSON.parse(readFileSync(artsPath, 'utf8'));
  let filled = 0;
  for (const a of artsData) if ((!a.desc || a.desc.endsWith('입문 호흡법')) && norm[a.name]?.desc) { a.desc = norm[a.name].desc; filled++; }
  writeFileSync(artsPath, JSON.stringify(artsData, null, 1));
  const out = Object.fromEntries(Object.entries(norm).map(([k, v]) => [k, { moves: v.moves, finishers: v.finishers, ultimate: v.ultimate, source: v.source ?? '창작', ...(v.ref ? { ref: v.ref } : {}) }]));
  writeFileSync(new URL('../src/data/moves.json', import.meta.url), JSON.stringify(out, null, 1));
  const missing = artsData.filter((a) => !out[a.name]).map((a) => a.name);
  console.log(`초식 ${Object.keys(out).length}개 무공 (원전 ${Object.values(out).filter((v) => v.source === '원전').length}), 설명 채움 ${filled}`, missing.length ? `초식 없음: ${missing.join(', ')}` : '');
}
