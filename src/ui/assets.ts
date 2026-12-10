// 생성한 그림 자원. public/art/ 아래 파일이 있으면 그 경로를 돌려준다 (없으면 화면이 글자로 대신 그린다)
import manifest from './art-manifest.json';

const have = new Set(manifest as string[]);
export const asset = (name: string): string | null => (have.has(name) ? `${import.meta.env.BASE_URL}art/${name}.webp` : null);
