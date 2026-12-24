import React, { useMemo, useState } from 'react';
import type { KeywordRow } from '../../types/dashboard';
import { proposalKey } from '../../lib/proposals';
import { mergeKeywordMonths } from '../../utils/allPeriod';
import { fmt } from '../../utils/format';
import { EmptyState } from '../common/EmptyState';
import { MediaPill } from '../common/MediaPill';
import { Modal } from '../common/Modal';
import { Muted } from '../common/Muted';
import { TextInput } from '../common/TextInput';

/** 한 번에 보여 줄 키워드 수 */
const PICK_LIMIT = 30;
const norm = (s: string) => s.replace(/\s+/g, '').toLowerCase();

interface ProposalPickModalProps {
  /** 고를 수 있는 키워드 (한 달 실적) */
  keywords: KeywordRow[];
  /** 실적 기간 글자 (2026년 12월) */
  periodLabel: string;
  onClose: () => void;
  onPick: (k: KeywordRow) => void;
}

/** 의견 · 메모 화면의 '의견 남기기' — 어느 키워드에 남길지 먼저 고른다 (광고비 많은 순) */
export const ProposalPickModal: React.FC<ProposalPickModalProps> = ({ keywords, periodLabel, onClose, onPick }) => {
  const [text, setText] = useState('');
  const all = useMemo(() => mergeKeywordMonths(keywords.filter((k) => k.keyword)).sort((a, b) => b.cost - a.cost || b.clk - a.clk), [keywords]);
  const q = norm(text);
  const hits = q ? all.filter((k) => norm(`${k.keyword} ${k.campaign} ${k.adgroup}`).includes(q)) : all;
  return (
    <Modal open onClose={onClose} title="어떤 키워드에 의견을 남길까요?" size="lg" className="proposal-modal">
      <div className="proposal-body">
        <TextInput icon="search" value={text} onChange={(e) => setText(e.target.value)} onClear={() => setText('')} placeholder="키워드·캠페인 이름 (예: 레노버)" aria-label="키워드 찾기" autoFocus />
        <Muted as="p" small>
          {periodLabel} · 광고비 많은 순 · {fmt(hits.length)}개{hits.length > PICK_LIMIT ? ` 중 ${PICK_LIMIT}개 표시` : ''}
        </Muted>
        {hits.length ? (
          <ul className="proposal-pick">
            {hits.slice(0, PICK_LIMIT).map((k) => (
              <li key={proposalKey(k)}>
                <button type="button" data-btn="proposal-pick" onClick={() => onPick(k)}>
                  <MediaPill media={k.media} iconOnly size="0.875rem" />
                  <span className="proposal-pick-name">
                    <b>{k.keyword}</b>
                    <Muted small>
                      {k.campaign} › {k.adgroup}
                    </Muted>
                  </span>
                  <span className="proposal-pick-num">
                    {fmt(k.cost)}원<Muted small>광고전환 {fmt(k.conv)}건</Muted>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState message="일치하는 키워드가 없습니다." description="다른 이름으로 찾아 보세요." />
        )}
      </div>
    </Modal>
  );
};
