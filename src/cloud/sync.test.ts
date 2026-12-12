import { beforeEach, describe, expect, it } from 'vitest';
import { decode, encode } from './codec';
import { bindUser, decide, resolveConflict, syncAll, syncKey, type Remote, type RemoteRow } from './sync';
import { deleteSlot, loadGame, newGame, saveGame, toSaveData } from '../core/meta';
import { readMeta, setKV, slotKey, type KV, type SyncKey } from '../core/storage';

/** 브라우저 하나의 저장소 */
function memKV(): KV & { map: Map<string, unknown> } {
  const map = new Map<string, unknown>();
  return { map, get: async (k) => structuredClone(map.get(k)), set: async (k, v) => { map.set(k, structuredClone(v)); }, del: async (k) => { map.delete(k); } };
}
/** 클라우드 표 (한 사람 몫) */
function memRemote(): Remote & { rows: Map<SyncKey, RemoteRow>; puts: number } {
  const rows = new Map<SyncKey, RemoteRow>();
  const r = {
    rows, puts: 0,
    async list() { return [...rows.values()].map((x) => ({ key: x.key, at: x.at, meta: x.meta, deleted: x.data === null })); },
    async fetch(key: SyncKey) { return rows.has(key) ? { ...rows.get(key)! } : null; },
    async put(row: RemoteRow, expect: number | null | 'force') {
      const cur = rows.get(row.key);
      if (expect === null && cur) return false;
      if (typeof expect === 'number' && (!cur || cur.at !== expect)) return false;
      rows.set(row.key, { ...row });
      r.puts++;
      return true;
    },
  };
  return r;
}

const game = (name: string, seed = 7) => { const g = newGame(0, { name, origin: 'commoner', seed }); return g; };
const S0 = slotKey(0);

let A: ReturnType<typeof memKV>, B: ReturnType<typeof memKV>, cloud: ReturnType<typeof memRemote>;
const on = (kv: KV) => setKV(kv);
const tick = () => new Promise((r) => setTimeout(r, 3));

beforeEach(() => { A = memKV(); B = memKV(); cloud = memRemote(); on(A); });

describe('무엇을 할지 정하기', () => {
  it('한쪽만 바뀌면 그쪽을 따르고, 둘 다 바뀌면 묻는다', () => {
    expect(decide({ exists: true, at: 5 }, { exists: true, at: 5 }, 5)).toBe('none');
    expect(decide({ exists: true, at: 6 }, { exists: true, at: 5 }, 5)).toBe('push');
    expect(decide({ exists: true, at: 5 }, { exists: true, at: 9 }, 5)).toBe('pull');
    expect(decide({ exists: true, at: 6 }, { exists: true, at: 9 }, 5)).toBe('conflict');
    expect(decide({ exists: true, at: 6 }, { exists: true, at: 9 }, 5, true)).toBe('adopt');
  });
  it('처음 맞출 때: 한쪽에만 있으면 그쪽을 따른다', () => {
    expect(decide({ exists: true }, null, undefined)).toBe('push'); // 동기화 기록 전의 옛 저장
    expect(decide({ exists: false }, { exists: true, at: 3 }, undefined)).toBe('pull');
    expect(decide({ exists: false, at: 4 }, { exists: true, at: 3 }, undefined)).toBe('pull'); // 로그인 전에 지운 것
    expect(decide({ exists: true, at: 4 }, { exists: false, at: 3 }, undefined)).toBe('push');
    expect(decide({ exists: true, at: 4 }, { exists: true, at: 3 }, undefined)).toBe('conflict');
    expect(decide({ exists: false }, null, undefined)).toBe('none');
  });
});

describe('세이브 압축', () => {
  it('실제 세이브를 압축했다 풀면 그대로이고 크기가 크게 준다', async () => {
    const data = toSaveData(game('압축'));
    const text = await encode(data);
    expect(text.startsWith('gz:')).toBe(true);
    expect(text.length).toBeLessThan(JSON.stringify(data).length / 3);
    expect(await decode(text)).toEqual(data);
  });
});

describe('두 브라우저 사이 동기화', () => {
  it('A에서 만든 저장이 클라우드를 거쳐 B에 그대로 나타난다', async () => {
    await saveGame(game('청운'));
    await bindUser('u1');
    let r = await syncAll(cloud);
    expect(r.outcomes[S0]?.plan).toBe('push');
    expect(r.conflicts).toEqual([]);
    expect(cloud.rows.get(S0)?.meta?.name).toBe('청운');

    on(B);
    await bindUser('u1');
    r = await syncAll(cloud);
    expect(r.outcomes[S0]?.plan).toBe('pull');
    expect((await loadGame(0))?.player.name).toBe('청운');

    // 다시 맞춰도 할 일이 없다
    const puts = cloud.puts;
    r = await syncAll(cloud);
    expect(Object.values(r.outcomes).every((o) => o?.plan === 'none')).toBe(true);
    expect(cloud.puts).toBe(puts);
  });

  it('B에서 이어 한 진행이 A로 돌아온다 (A는 그사이 손대지 않음)', async () => {
    await saveGame(game('청운')); await bindUser('u1'); await syncAll(cloud);
    on(B); await bindUser('u1'); await syncAll(cloud);
    const g = (await loadGame(0))!; g.player.fame = 777; await tick(); await saveGame(g);
    expect((await syncAll(cloud)).outcomes[S0]?.plan).toBe('push');
    on(A);
    expect((await syncAll(cloud)).outcomes[S0]?.plan).toBe('pull');
    expect((await loadGame(0))?.player.fame).toBe(777);
  });

  it('양쪽이 따로 진행하면 충돌로 묻고, 고른 쪽으로 맞춘다', async () => {
    await saveGame(game('청운')); await bindUser('u1'); await syncAll(cloud);
    on(B); await bindUser('u1'); await syncAll(cloud);
    const gb = (await loadGame(0))!; gb.player.fame = 200; await tick(); await saveGame(gb); await syncAll(cloud);
    on(A);
    const ga = (await loadGame(0))!; ga.player.fame = 100; await tick(); await saveGame(ga);
    const r = await syncAll(cloud);
    expect(r.conflicts.map((c) => c.key)).toEqual([S0]);
    const c = r.conflicts[0];
    expect(c.local?.name).toBe('청운');
    expect(c.remote?.name).toBe('청운');
    expect(c.localAt).toBeGreaterThan(0);

    // 이 브라우저 것을 고르면 클라우드가 덮이고, B는 다음에 받아 간다
    expect(await resolveConflict(cloud, c, 'local')).toBe(true);
    expect((await syncAll(cloud)).conflicts).toEqual([]);
    on(B);
    expect((await syncAll(cloud)).outcomes[S0]?.plan).toBe('pull');
    expect((await loadGame(0))?.player.fame).toBe(100);
  });

  it('클라우드 것을 고르면 이 브라우저 저장이 바뀐다', async () => {
    await saveGame(game('청운')); await bindUser('u1'); await syncAll(cloud);
    on(B); await bindUser('u1'); await syncAll(cloud);
    const gb = (await loadGame(0))!; gb.player.fame = 200; await tick(); await saveGame(gb); await syncAll(cloud);
    on(A);
    const ga = (await loadGame(0))!; ga.player.fame = 100; await tick(); await saveGame(ga);
    const [c] = (await syncAll(cloud)).conflicts;
    expect(await resolveConflict(cloud, c, 'remote')).toBe(true);
    expect((await loadGame(0))?.player.fame).toBe(200);
    expect((await syncAll(cloud)).outcomes[S0]?.plan).toBe('none');
  });

  it('지운 슬롯은 다른 브라우저에서도 지워진다', async () => {
    await saveGame(game('청운')); await bindUser('u1'); await syncAll(cloud);
    on(B); await bindUser('u1'); await syncAll(cloud);
    on(A); await tick(); await deleteSlot(0);
    expect((await syncAll(cloud)).outcomes[S0]?.plan).toBe('push');
    expect(cloud.rows.get(S0)?.data).toBeNull();
    expect(cloud.rows.get(S0)?.meta).toBeNull();
    on(B);
    expect((await syncAll(cloud)).outcomes[S0]?.plan).toBe('pull');
    expect(await loadGame(0)).toBeNull();
  });

  it('처음 맞추는데 양쪽 내용이 같으면 묻지 않는다', async () => {
    const g = game('같음');
    await saveGame(g); await bindUser('u1'); await syncAll(cloud);
    on(B); await saveGame(g); await bindUser('u1');
    const r = await syncAll(cloud);
    expect(r.conflicts).toEqual([]);
    expect(r.outcomes[S0]?.plan).toBe('adopt');
  });

  it('플레이 중(받기 금지)에는 다른 기기 진행을 받지 않고 충돌로 돌려준다', async () => {
    await saveGame(game('청운')); await bindUser('u1'); await syncAll(cloud);
    on(B); await bindUser('u1'); await syncAll(cloud);
    const gb = (await loadGame(0))!; gb.player.fame = 5; await tick(); await saveGame(gb); await syncAll(cloud);
    on(A);
    const head = (await cloud.list()).find((h) => h.key === S0)!;
    const o = await syncKey(cloud, S0, head, { allowPull: false });
    expect(o.plan).toBe('conflict');
    expect((await loadGame(0))?.player.fame).not.toBe(5);
  });

  it('올리는 순간 다른 기기가 먼저 올렸으면 덮지 않는다', async () => {
    await saveGame(game('청운')); await bindUser('u1'); await syncAll(cloud);
    const staleHead = (await cloud.list()).find((h) => h.key === S0)!;
    // 다른 기기가 몰래 올림
    cloud.rows.set(S0, { ...cloud.rows.get(S0)!, at: staleHead.at + 999 });
    const g = (await loadGame(0))!; g.player.fame = 1; await tick(); await saveGame(g);
    const o = await syncKey(cloud, S0, staleHead);
    expect(o.plan).toBe('lost');
    expect(cloud.rows.get(S0)?.at).toBe(staleHead.at + 999);
    // 새로 보면 충돌로 드러난다
    expect((await syncAll(cloud)).conflicts.map((c) => c.key)).toEqual([S0]);
  });

  it('다른 계정으로 로그인하면 맞춘 기록을 버리고 처음부터 맞춘다', async () => {
    await saveGame(game('청운')); await bindUser('u1'); await syncAll(cloud);
    expect((await readMeta()).keys[S0]?.base).toBeDefined();
    await bindUser('u2');
    expect((await readMeta()).keys[S0]?.base).toBeUndefined();
    const other = memRemote();
    expect((await syncAll(other)).outcomes[S0]?.plan).toBe('push');
  });

  it('명예의 전당도 같이 맞춘다', async () => {
    const { writeKey, HALL_KEY } = await import('../core/storage');
    await writeKey(HALL_KEY, [{ id: 'h1', name: '전설' }]);
    await bindUser('u1'); await syncAll(cloud);
    expect(cloud.rows.get(HALL_KEY)?.meta).toEqual({ count: 1 });
    on(B); await bindUser('u1'); await syncAll(cloud);
    const { hallList } = await import('../core/meta');
    expect((await hallList()).map((h) => h.name)).toEqual(['전설']);
  });
});
