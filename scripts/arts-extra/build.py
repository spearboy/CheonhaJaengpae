"""문파 추가 무공(part*.txt) → src/data/arts-extra.json. 실행: python3 scripts/arts-extra/build.py
초식은 무공 안에 함께 넣는다(moves.ts가 moves.json보다 먼저 본다)."""
import json, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
FAM = {'심': 'mind', '검': 'sword', '창': 'spear', '도': 'blade', '권': 'fist', '장': 'palm', '암': 'hidden', '경': 'movement', '진': 'formation', '독': 'poison', '기': 'craft'}
NAT = {'음': 'yin', '양': 'yang', '정': 'righteous', '마': 'demonic', '불': 'buddhist', '도': 'taoist', '강': 'hard', '유': 'soft'}
GRADE = {'B': ('basic', 1.0), 'C': ('core', 1.2), 'U': ('core', 1.3), 'S': ('secret', 1.4)}
STATS = {'mind': 'qi/int', 'sword': 'str/agi', 'spear': 'str/agi', 'blade': 'str/con', 'fist': 'str/con', 'palm': 'qi/str', 'hidden': 'agi/str', 'movement': 'agi/qi'}
ATTACK = {'pierce', 'bleed', 'drain', 'stagger', 'combo', 'keen', 'execute', 'breaker', 'sure', 'heavy'}
MIND = {'guard', 'regen', 'insight', 'fury'}
MOVE = {'chain', 'blink', 'leap', 'glide'}
CONFLICT = [('yin', 'yang'), ('righteous', 'demonic'), ('buddhist', 'demonic')]

arts = json.loads((ROOT / 'src/data/arts.json').read_text())
moves = json.loads((ROOT / 'src/data/moves.json').read_text())
names = {a['name'] for a in arts}
used = {m for v in moves.values() for m in [*v.get('moves', []), *v.get('finishers', []), v.get('ultimate')] if m}
errs, out, count = [], [], {}
for f in sorted((ROOT / 'scripts/arts-extra').glob('part*.txt')):
    for ln in f.read_text().splitlines():
        if not ln.strip() or ln.startswith('#'):
            continue
        p = ln.split('|')
        if len(p) != 11:
            errs.append(f'칸 수 {len(p)}: {ln}'); continue
        sid, name, g, fam, nat, trait, st, desc, mv, fin, ult = p
        family = FAM[fam]
        grade, power = GRADE[g]
        if family == 'mind' and g == 'S': power = 1.5
        natures = [NAT[c] for c in nat]
        main, sub = (st or STATS.get(family, 'int/qi')).split('/')
        kind = MIND if family == 'mind' else MOVE if family == 'movement' else ATTACK
        if trait not in kind: errs.append(f'{name}: {family}에 맞지 않는 특성 {trait}')
        if name in names: errs.append(f'이름 겹침: {name}')
        names.add(name)
        ms, fs = mv.split(), ([] if fin == '-' else fin.split())
        for m in [*ms, *fs, ult]:
            if m in used: errs.append(f'초식 겹침: {name}/{m}')
            used.add(m)
        # 문파 심법과 상반되면 안 된다
        for a in arts:
            if a['sectId'] == sid and a['family'] == 'mind':
                if any((x in natures and y in a['natures']) or (y in natures and x in a['natures']) for x, y in CONFLICT):
                    errs.append(f'{name}: {a["name"]}와 상반')
        count[sid] = count.get(sid, 0) + 1
        out.append({'id': f'{sid}x{count[sid]}', 'name': name, 'sectId': sid, 'grade': grade, 'family': family, 'natures': natures,
                    'power': power, 'main': main, 'sub': sub, 'desc': desc, 'trait': trait,
                    'moves': {'moves': ms, 'finishers': fs, 'ultimate': ult}})
sects = json.loads((ROOT / 'src/data/sects.json').read_text())
for s in sects:
    if count.get(s['id']) != 5: errs.append(f'{s["name"]}: {count.get(s["id"], 0)}개')
if errs:
    print('\n'.join(errs)); sys.exit(1)
(ROOT / 'src/data/arts-extra.json').write_text(json.dumps(out, ensure_ascii=False, indent=1))
print(f'무공 {len(out)}개')
