// 브라우저 콘솔 디버그 명령. window.dev 로 쓴다 (도움말: dev.help())
import { MAX_DEBUG_AGE, debugGiveLegend, debugSetAge, debugSetRealm, legendRows, realmChoices } from '../core/debug';
import { ENCOUNTER, ENCOUNTERS, rollEncounter } from '../core/encounters';
import { type AfterKind, beginAftermath } from '../core/aftermath';
import { makeEnemy } from '../core/game';
import { SECT, ageOf, monthOf, realmName, sectByName } from '../core/rules';
import { REGIONS } from '../data/world';
import { act, getGame, saveNow } from './store';

const HELP = `[천하쟁패 디버그 콘솔]
  dev.realm('화경 극')   경지 설정. 이름 또는 단계 숫자 1~27
                         예) dev.realm('절정'), dev.realm('초절정 완숙'), dev.realm('화경 3'), dev.realm(16)
                         천마신교·혈교 이름도 됨: dev.realm('마왕 2성'), dev.realm('혈마 3환')
  dev.age(40)            나이 설정 (15~${MAX_DEBUG_AGE})
  dev.legends()          전설 병기 목록 (번호·효과·봉인 해제 경지·지금 주인·얻는 법)
  dev.legend('천마검')   전설 병기 획득. 이름(한자 생략 가능)·번호 1~15·id
                         NPC가 들고 있으면 빼앗아 온다. 소지품에 들어가니 수련 탭 '병기·무공 배치'에서 장착
  dev.encounter('bandits') 이동 중 조우를 바로 띄운다. 이름 없이 부르면 지금 지역에서 무작위
                         종류: ${ENCOUNTERS.map((e) => `${e.id}(${e.title})`).join(', ')}
  dev.aftermath('duel', '무당파') 이긴 뒤 처분 창을 바로 띄운다. 종류: fight(일반)·lethal(생사결)·duel(비무)·usurp(자리 다툼)·conquer(복속)
  dev.sect('화산파', 0)  문파 소속 바꾸기 (입문 조건 무시, 둘째 값은 직위 0~2). dev.sect(null)이면 무소속
  dev.go('신강')         지금 지역 바꾸기 (이름 또는 id). 세력에 따른 대우 확인용
  dev.status()           지금 경지·나이 보기
  dev.help()             이 도움말
  한글 별칭: dev.경지('화경 극'), dev.나이(40), dev.전설목록(), dev.전설('천마검')
경지 이름: ${realmChoices()}
※ 디버그용 기능이다. 바꾸면 바로 저장된다.`;

function run(fn: (s: Parameters<typeof debugSetRealm>[0]) => { ok: boolean; text: string }): string {
  if (!getGame()) { console.warn('진행 중인 게임이 없다. 인물을 만들거나 불러온 뒤 다시 하자.'); return '게임 없음'; }
  const r = act(fn);
  if (r.ok) { console.info(`✔ ${r.text}`); void saveNow(); } else console.warn(`✘ ${r.text}`);
  return r.text;
}

function status(): string {
  const g = getGame();
  if (!g) return '게임 없음';
  const p = g.player;
  const t = `${p.name}: ${realmName(p.stage, p.sectId ? SECT[p.sectId]?.name : null)} (단계 ${p.stage}/27), ${ageOf(p, monthOf(g.world.day))}세`;
  console.info(t);
  return t;
}

export function installDevConsole() {
  const realm = (v: string | number) => run((s) => debugSetRealm(s, v));
  const age = (v: number) => run((s) => debugSetAge(s, v));
  const legend = (v: string | number) => run((s) => debugGiveLegend(s, v));
  const legends = () => {
    const g = getGame();
    if (!g) { console.warn('진행 중인 게임이 없다.'); return '게임 없음'; }
    console.table(legendRows(g));
    return `전설 병기 ${legendRows(g).length}종`;
  };
  const encounter = (id?: string) => {
    const g = getGame();
    if (!g) { console.warn('진행 중인 게임이 없다.'); return '게임 없음'; }
    const key = id ? ENCOUNTERS.find((e) => e.id === id || e.title.includes(id))?.id : undefined;
    if (id && !key) { console.warn(`그런 조우는 없다: ${id}`); return '없음'; }
    const e = act((s) => rollEncounter(s, s.player.regionId, key));
    return e ? ENCOUNTER[e.id].title : '이 지역엔 나올 조우가 없다';
  };
  // 세력도·대우 확인용: 문파 소속과 현재 지역을 바로 바꾼다
  const sect = (name: string | null, rank = 0) => run((s) => {
    if (!name) { s.player.membership = null; s.player.sectId = null; return { ok: true, text: '무소속이 되었다' }; }
    const sd = sectByName(name);
    if (!sd) return { ok: false, text: `그런 문파는 없다: ${name}` };
    s.player.membership = { sectId: sd.id, joinedMonth: monthOf(s.world.day), sectFame: 100, learnedCore: false, tags: {}, warnings: 0, missionMonth: monthOf(s.world.day) + 12, missionRefused: 0, rank: Math.max(0, Math.min(2, rank)) };
    s.player.sectId = sd.id;
    return { ok: true, text: `${sd.name} 소속이 되었다` };
  });
  const go = (name: string) => run((s) => {
    const r = REGIONS.find((x) => x.id === name || x.name === name || x.name.startsWith(name));
    if (!r) return { ok: false, text: `그런 지역은 없다: ${name}` };
    s.player.regionId = r.id; s.player.travel = null;
    return { ok: true, text: `${r.name}(으)로 옮겼다` };
  });
  const aftermath = (kind: AfterKind = 'fight', sectName?: string) => run((s) => {
    const sd = sectName ? sectByName(sectName) : null;
    if (sectName && !sd) return { ok: false, text: `그런 문파는 없다: ${sectName}` };
    const foe = makeEnemy(s, Math.max(1, s.player.stage - 1), sd?.id ?? null);
    beginAftermath(s, foe, { kind, title: '시험 승부' });
    return { ok: true, text: `${foe.name}에 대한 처분 창을 띄웠다` };
  });
  const help = () => { console.info(HELP); return '위 도움말 참고'; };
  const dev = { realm, age, legend, legends, encounter, aftermath, sect, go, status, help, 문파: sect, 이동: go, 조우: encounter, 처분: aftermath, 경지: realm, 나이: age, 전설: legend, 전설목록: legends, 도움말: help };
  (window as unknown as { dev: typeof dev }).dev = dev;
  console.info('[천하쟁패] 디버그 콘솔: dev.help() 로 사용법을 본다.');
}
