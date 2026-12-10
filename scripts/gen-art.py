"""그림 생성: Pollinations 무료 API(45초에 1장)로 받아서 워터마크 띠를 잘라 내고 webp로 저장한다.
사용: python scripts/gen-art.py [이름 ...]   (이름을 주면 그것만 다시 만든다)
결과: public/art/<이름>.webp, src/ui/art-manifest.json 갱신
"""
import io, json, sys, time, urllib.parse, urllib.request
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'public' / 'art'
RAW = ROOT / 'art-src'
MANIFEST = ROOT / 'src' / 'ui' / 'art-manifest.json'

INK = 'traditional chinese ink wash painting, sumi-e, black ink on aged cream rice paper, elegant, minimal, no text, no letters, no watermark'
SEAL = 'simple bold ink brush icon, single symbol only, centered, thick round brush-stroke ring border, flat, plain white paper background, absolutely no writing, no characters, no calligraphy, no letters, no text'
PORTRAIT = 'portrait bust, chinese wuxia character, ink wash painting with light color, cream paper background, centered face, no text'

ART = {
    'title': (f'misty mountain peaks and a lone swordsman with flowing robes standing on a cliff edge, vast valley below, {INK}, small red seal', 768, 1344, 11),
    'map': ('very faint aged parchment paper texture, subtle light ink wash clouds and distant mountain silhouettes at the edges, mostly empty light cream center, top-down, no text, no labels, no borders', 1024, 1024, 31),
    'emblem-ninesects': (f'{SEAL}, a lotus flower, black ink with golden ring', 512, 512, 141),
    'emblem-orthodox': (f'{SEAL}, a plum blossom branch, black ink with deep blue ring', 512, 512, 142),
    'emblem-clan': (f'{SEAL}, a flying crane, black ink with jade green ring', 512, 512, 143),
    'emblem-unorthodox': (f'{SEAL}, a snarling wolf head, black ink with dark gray ring', 512, 512, 144),
    'emblem-demonic': (f'{SEAL}, a black flame, black ink with blood red ring', 512, 512, 145),
    'emblem-neutral': (f'{SEAL}, an ancient chinese square-holed coin, black ink with brown ring', 512, 512, 146),
    'emblem-outland': (f'{SEAL}, a soaring eagle, black ink with sand orange ring', 512, 512, 147),
    'emblem-imperial': (f'{SEAL}, a coiled dragon, black ink with imperial yellow ring', 512, 512, 148),
    'portrait-player': (f'young determined wuxia hero, about fifteen years old, simple hemp robe, hair tied up, {PORTRAIT}', 512, 512, 51),
    'portrait-sect': (f'stern middle-aged chinese martial arts master with a short black beard, about forty-five years old, sect robes, calm dignified face, {PORTRAIT}', 512, 512, 152),
    'portrait-wanderer': (f'rough middle-aged bandit man with stubble and a scar across his cheek, bamboo hat, tattered clothes, menacing glare, {PORTRAIT}', 512, 512, 153),
}


def fetch(prompt, w, h, seed):
    url = f'https://image.pollinations.ai/prompt/{urllib.parse.quote(prompt)}?width={w}&height={h}&nologo=true&seed={seed}&model=flux'
    for attempt in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'cheonha-art-script'}), timeout=180) as r:
                data = r.read()
            if data[:1] == b'{':
                raise RuntimeError(data[:200].decode('utf8', 'replace'))
            return data
        except Exception as e:  # 제한에 걸리면 기다렸다 다시
            print('  재시도:', e, flush=True)
            time.sleep(50)
    raise RuntimeError('생성 실패')


def process(name, data):
    RAW.mkdir(exist_ok=True)
    (RAW / f'{name}.jpg').write_bytes(data)
    im = Image.open(io.BytesIO(data)).convert('RGB')
    w, h = im.size
    # 무료 등급 워터마크는 오른쪽 아래에 찍힌다: 아래 7%를 잘라 낸다 (정사각형은 가운데를 맞춰 다시 정사각형으로)
    cut = int(h * 0.07)
    im = im.crop((0, 0, w, h - cut))
    if name != 'title':
        side = min(im.size)
        x0 = (im.size[0] - side) // 2
        im = im.crop((x0, 0, x0 + side, side))
    OUT.mkdir(parents=True, exist_ok=True)
    im.save(OUT / f'{name}.webp', 'WEBP', quality=82)


def main():
    names = [a for a in sys.argv[1:] if not a.startswith('--')] or list(ART)
    for i, name in enumerate(names):
        prompt, w, h, seed = ART[name]
        if len(names) < len(ART) and '--seed' not in sys.argv:
            seed += int(time.time()) % 1000  # 다시 만들 때는 다른 그림
        print(f'[{i + 1}/{len(names)}] {name}', flush=True)
        process(name, fetch(prompt, w, h, seed))
        have = sorted(p.stem for p in OUT.glob('*.webp'))
        MANIFEST.write_text(json.dumps(have, ensure_ascii=False))
        if i < len(names) - 1:
            time.sleep(47)
    print('완료', flush=True)


if __name__ == '__main__':
    main()
