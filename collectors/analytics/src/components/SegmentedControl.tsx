import { SegmentedControl as ItsSegmentedControl } from '@its-mkt/its-ui';

interface SegmentedControlProps<T extends string> {
  items: Array<[T, string]>;
  value: T;
  onChange: (next: T) => void;
  id?: string;
  className?: string;
  fullWidth?: boolean;
  /** sm: 카드 머리줄(버튼 24px) · md: 사이드바(버튼 32px, .seg-md 로 키운다) */
  size?: 'sm' | 'md';
  ariaLabel?: string;
}

/** its-ui SegmentedControl 을 감싼 구간 선택 — [값, 라벨] 배열을 받는다 */
export function SegmentedControl<T extends string>({
  items,
  value,
  onChange,
  id,
  className,
  fullWidth = false,
  size = 'sm',
  ariaLabel,
}: SegmentedControlProps<T>) {
  const cls = [fullWidth ? 'full' : '', size === 'md' ? 'seg-md' : '', className].filter(Boolean).join(' ');
  return (
    <ItsSegmentedControl
      options={items.map(([v, label]) => ({ value: v, label }))}
      value={value}
      onChange={onChange}
      id={id}
      className={cls || undefined}
      aria-label={ariaLabel}
    />
  );
}
