import React, { useEffect, useId, useRef } from 'react';
import { fmt } from '../../utils/format';
import { mediaKo } from '../../utils/constants';
import { PROPOSAL_MAX_TEXT, statusOf, targetName, targetOf, type ProposalSnapshot, type ProposalStatus, type ProposalTarget } from '../../lib/proposals';
import { IconLabel } from '../common/IconLabel';
import { MediaPill } from '../common/MediaPill';
import { Muted } from '../common/Muted';
import { StatusBadge } from '../common/StatusBadge';

/** 글 쓴 시각 — '2026.12.15 14:20' (한국 시간) */
export const proposalTime = (iso: string): string =>
  new Date(iso).toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' }).slice(0, 16).replace(/-/g, '.');

/** 새 답글·상태 변경이 있다는 점 */
export const ProposalNewDot: React.FC = () => (
  <span className="proposal-new" title="새 답글·상태 변경">
    <span className="its-sr-only">새 글 있음</span>
  </span>
);

/** 광고 표 맨 끝 '제안' 칸 — 안의 버튼을 눌러도 줄은 펼쳐지지 않는다. 제안할 대상이 없는 줄(합계 등)은 비워 둔다 */
export const ProposalTd: React.FC<{ children?: React.ReactNode }> = ({ children }) => (
  <td className="its-center" onClick={children ? (e) => e.stopPropagation() : undefined}>
    {children}
  </td>
);

/** 처리 상태 뱃지 */
export const ProposalStatusBadge: React.FC<{ status: ProposalStatus }> = ({ status }) => (
  <StatusBadge level={statusOf(status).level} size="sm">{statusOf(status).label}</StatusBadge>
);

/** 창 위쪽 대상 이름 + 매체·캠페인·광고그룹 (오른쪽 끝에 children) */
export const ProposalKeyword: React.FC<{ target: ProposalTarget; children?: React.ReactNode }> = ({ target, children }) => (
  <div className="proposal-keyword">
    <div>
      <IconLabel icon={target.media && <MediaPill media={target.media} iconOnly size="0.875rem" />} title={<b>{targetName(target)}</b>} />
      <Muted as="p" small>
        {[targetOf(target).label, target.media && mediaKo(target.media), [target.campaign, target.adgroup].filter((n) => n && n !== targetName(target)).join(' › ')].filter(Boolean).join(' · ')}
      </Muted>
    </div>
    {children}
  </div>
);

/** 제안과 함께 저장한 수치 */
export const ProposalSnapshotBox: React.FC<{ label: string; snapshot: ProposalSnapshot }> = ({ label, snapshot: s }) => (
  <div className="proposal-snapshot">
    <p className="proposal-label">
      {label} ({s.period})
    </p>
    <dl>
      {[
        ['광고비', `${fmt(s.cost)}원`],
        ['클릭', `${fmt(s.clk)}회`],
        ['광고전환', `${fmt(s.conv)}건`],
        s.quotes != null ? ['총 접수 견적', `${fmt(s.quotes)}건`] : ['평균 CPC', s.clk > 0 ? `${fmt(s.cost / s.clk)}원` : '–'],
      ].map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  </div>
);

interface ProposalTextareaProps {
  /** 입력칸 위 이름표 */
  label: string;
  value: string;
  onChange: (v: string) => void;
  /** 처음 보일 줄 수 (기본 2) */
  rows?: number;
  placeholder?: string;
  /** 입력칸 아래 흐린 도움말 */
  help?: string;
  /** 댓글 칸 모양 — 이름표를 숨기고 밑줄만, 쓰는 만큼 늘어난다 */
  compact?: boolean;
  /** 나타날 때 글 끝에 커서를 둔다 — '고치기' 처럼 눌러서 연 칸에만 */
  focusOnMount?: boolean;
  /** Enter 를 누르면 할 일 (줄바꿈은 Shift+Enter). 댓글 칸(compact)은 주지 않아도 폼을 보낸다 */
  onEnter?: () => void;
}

/** 남은 글자가 이만큼 이하일 때부터 알려 준다 */
const LEFT_NOTICE = 50;

/** 이름표 + 여러 줄 입력칸 */
export const ProposalTextarea: React.FC<ProposalTextareaProps> = ({ label, value, onChange, rows = 2, placeholder, help, compact, focusOnMount, onEnter }) => {
  const id = useId();
  const ref = useRef<HTMLTextAreaElement>(null);
  const left = PROPOSAL_MAX_TEXT - value.length;
  useEffect(() => {
    if (!focusOnMount) return;
    // 고치기 메뉴가 닫히며 포커스를 되돌린 다음에
    const t = setTimeout(() => {
      const el = ref.current;
      el?.focus();
      el?.setSelectionRange(el.value.length, el.value.length);
    }, 0);
    return () => clearTimeout(t);
  }, [focusOnMount]);
  // Enter 로 등록 — 줄바꿈이 실제로 들어가려는 순간에 가로챈다 (keydown 은 한글 조합을 끝내는 Enter 에도 일어나 글자가 빠지거나 두 번 등록될 수 있다)
  const enterRef = useRef(onEnter);
  useEffect(() => {
    enterRef.current = onEnter;
  });
  const enterSends = compact || !!onEnter;
  useEffect(() => {
    const el = ref.current;
    if (!el || !enterSends) return;
    let shift = false;
    const onKey = (e: KeyboardEvent) => {
      shift = e.shiftKey;
    };
    const onBefore = (e: InputEvent) => {
      if (shift || (e.inputType !== 'insertLineBreak' && e.inputType !== 'insertParagraph')) return;
      e.preventDefault();
      if (enterRef.current) enterRef.current();
      else el.form?.requestSubmit();
    };
    el.addEventListener('keydown', onKey);
    el.addEventListener('beforeinput', onBefore);
    return () => {
      el.removeEventListener('keydown', onKey);
      el.removeEventListener('beforeinput', onBefore);
    };
  }, [enterSends]);
  return (
    <div>
      {!compact && (
        <label className="proposal-label" htmlFor={id}>
          {label}
        </label>
      )}
      <textarea
        ref={ref}
        spellCheck={false} // 광고 용어·제품명마다 빨간 밑줄이 생겨 끈다
        id={id}
        aria-label={compact ? label : undefined}
        className={compact ? 'proposal-comment-input' : 'its-input its-textarea'}
        rows={rows}
        enterKeyHint={enterSends ? 'send' : undefined}
        maxLength={PROPOSAL_MAX_TEXT}
        value={value}
        placeholder={placeholder}
        aria-describedby={help ? `${id}-help` : undefined}
        onChange={(e) => onChange(e.target.value)}
      />
      {help && (
        <Muted as="p" small>
          <span id={`${id}-help`}>{help}</span>
        </Muted>
      )}
      {left <= LEFT_NOTICE && (
        <p className="proposal-left" role="status">
          {left > 0 ? `${left}자 더 쓸 수 있습니다.` : `최대 ${PROPOSAL_MAX_TEXT}자까지 쓸 수 있습니다.`}
        </p>
      )}
    </div>
  );
};
