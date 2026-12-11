// 무공 카테고리 고르기 (개수 표시, 0개는 숨김)
import { CATEGORIES, CATEGORY_NAMES, categoryCounts, type ArtCategory } from '../core/artCategory';
import type { ArtData } from '../core/types';

export function ArtCategoryBar({ arts, value, onChange }: { arts: ArtData[]; value: ArtCategory; onChange: (c: ArtCategory) => void }) {
  const n = categoryCounts(arts);
  return (
    <div className="seg art-cats" role="tablist" aria-label="무공 분류">
      {CATEGORIES.filter((c) => c === 'all' || n[c] > 0).map((c) => (
        <button key={c} role="tab" aria-selected={value === c} className={value === c ? 'on' : ''} onClick={() => onChange(c)}>
          {CATEGORY_NAMES[c]} <span className="cnt">{n[c]}</span>
        </button>
      ))}
    </div>
  );
}
