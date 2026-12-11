// 브라우저 콘솔 디버그 명령. window.dev 로 쓴다 (도움말: dev.help())
import { MAX_DEBUG_AGE, debugGiveLegend, debugSetAge, debugSetRealm, legendRows, realmChoices } from '../core/debug';
import { ENCOUNTER, ENCOUNTERS, rollEncounter } from '../core/encounters';
import { SECT, ageOf, monthOf, realmName } from '../core/rules';
import { act, getGame, saveNow } from './store';

const HELP = `[천하쟁패 디버그 콘솔]
  dev.realm('화경 극')   경지 설정. 이름 또는 단계 숫자 1~27
                         예) dev.realm('절정'), dev.realm('초절정 완숙'), dev.realm('화경 3'), dev.realm(16)
                         천마신교·혈교 이름도 됨: dev.realm('마왕 2성'), dev.realm('혈마 3환')
  dev.age(40)            나이 설정 (15~${MAX_DEBUG_AGE})
  dev.legends()          전설 병기 목록 (번호·효과·봉인 해제 경지·지금 주인·얻는 법)
  dev.legend('천마검')   전설 병기 획득. 이름(한자 생략 가능)·번호 1~15·id
                         NPC가 들고 있으면 빼앗아 온다. 소지품에 들어가니 인물 탭에서 장착
  dev.encounter('bandits') 이동 중 조우를 바로 띄운다. 이름 없이 부르면 지금 지역에서 무작위
                         종류: ${ENCOUNTERS.map((e) => `${e.id}(${e.title})`).join(', ')}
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
  const help = () => { console.info(HELP); return '위 도움말 참고'; };
  const dev = { realm, age, legend, legends, encounter, status, help, 조우: encounter, 경지: realm, 나이: age, 전설: legend, 전설목록: legends, 도움말: help };
  (window as unknown as { dev: typeof dev }).dev = dev;
  console.info('[천하쟁패] 디버그 콘솔: dev.help() 로 사용법을 본다.');
}
