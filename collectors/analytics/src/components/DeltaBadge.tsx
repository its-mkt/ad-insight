import { Delta } from '@its-mkt/its-ui';

interface DeltaBadgeProps {
  cur: number | null | undefined;
  prev: number | null | undefined;
  label: string;
  /** 비교 값이 없을 때 보여 줄 문구 (없으면 아무것도 그리지 않는다) — 예: '전월 값 없음' */
  emptyText?: string;
}

/** 증감 방향 — 'up'·'down'·'flat', 비교할 수 없으면 null. 비교 값이 0 이고 이번 값이 있으면 'up'(신규) */
export function deltaDir(cur: number | null | undefined, prev: number | null | undefined): 'up' | 'down' | 'flat' | null {
  if (prev == null || cur == null) return null;
  if (prev === 0) return cur === 0 ? null : 'up';
  const p = ((cur - prev) / Math.abs(prev)) * 100;
  return Math.abs(p) < 0.05 ? 'flat' : p > 0 ? 'up' : 'down';
}

/** 증감 — its-ui Delta(▲▼ + %) 뒤에 비교 기준(전월 등)을 작게 붙인다. 비교 값이 0 이면 '신규' */
export function DeltaBadge({ cur, prev, label, emptyText }: DeltaBadgeProps) {
  const dir = deltaDir(cur, prev);
  if (dir == null || cur == null || prev == null) {
    return emptyText ? (
      <span className="delta-line">
        <Delta value={null} size="xs" /> <small>{emptyText}</small>
      </span>
    ) : null;
  }
  if (prev === 0) {
    return (
      <span className="delta-line">
        <span className="its-delta up fs-xs">신규</span> <small>{label}</small>
      </span>
    );
  }
  const p = ((cur - prev) / Math.abs(prev)) * 100;
  return (
    <span className="delta-line">
      <Delta value={p} size="xs" /> <small>{label}</small>
    </span>
  );
}
