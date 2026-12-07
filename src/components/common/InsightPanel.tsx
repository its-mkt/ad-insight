import React, { useState } from 'react';
import { ClipboardList, Lightbulb, RotateCw, Sparkles, TrendingDown, TrendingUp, type LucideIcon } from 'lucide-react';
import type { Insight, InsightTone } from '../../utils/insights';
import { AI_ERROR_TEXT } from '../../lib/aiInsight';
import { useAiInsight } from '../../hooks/useAiInsight';
import { Card } from './Card';
import { Muted } from './Muted';
import { Button } from './Button';
import { Notice } from './Notice';
import { MoreButton } from './MoreButton';

interface InsightPanelProps {
  /** 화면 이름 — 카드 id(`{name}-insight`)에 쓴다 */
  name: string;
  /** 보여 줄 인사이트 (요약 → 확대 → 축소 순서로 넘긴다). 비면 카드를 그리지 않는다 */
  items: Insight[];
  /** 제목 옆 기준 문구 (예: '11월') */
  basis: string;
  /** 카드 아래 기준 설명 (※ 문구) */
  foot?: React.ReactNode;
  /** 화면 제목 (예: '종합 요약') — 주면 화면을 열 때 이 카드의 문장만 Claude 에 보내 핵심 요약을 받아 둔다 */
  aiPage?: string;
  /** Claude 에 함께 보낼 화면 수치 요약 (utils/aiFacts) — 규칙 문장만으로 부족한 화면에서 쓴다 */
  aiData?: Record<string, unknown>;
  /** 끝난 기간(지난달·지난해)이면 true — 숫자가 더 바뀌지 않으므로 날짜가 바뀌어도 받아 둔 답을 계속 쓴다 (utils/aiFacts isClosedAiPeriod) */
  aiClosed?: boolean;
  /** 화면 필터 (카테고리·매체 선택 등을 이은 문자열) — 필터마다 따로 답을 저장한다. 기간·검색어는 basis·aiPage 로 이미 나뉜다 */
  aiScope?: string;
  /** 카테고리 이름을 누르면 그 카테고리로 검색한다 */
  onSelectCategory?: (cat1: string) => void;
  /** 키워드를 누르면 그 키워드로 검색한다 */
  onSelectKeyword?: (keyword: string) => void;
}

/** 자세히 보기 목록 최대 개수 (Claude 추천도 최대 4개로 받는다) */
const MAX_DETAILS = 4;

const ICONS: Record<InsightTone, LucideIcon> = {
  summary: ClipboardList,
  good: TrendingUp,
  bad: TrendingDown,
  info: Lightbulb,
};

/** 인사이트 한 줄 (규칙 결과·AI 결과 공용) */
const InsightLine: React.FC<{ tone: InsightTone; head: string; target?: React.ReactNode; text: string }> = ({ tone, head, target, text }) => {
  const Icon = ICONS[tone];
  return (
    <li className={`ins-item ins-${tone}`}>
      <Icon size="1rem" aria-hidden="true" className="ins-ic" />
      <div className="ins-body">
        <strong className="ins-head">{head}</strong>
        {target}
        <span className="ins-text">{text}</span>
      </div>
    </li>
  );
};

/**
 * KPI 아래의 자동 인사이트 — 핵심 요약 한 단락만 보이고, 추천은 「자세히 보기」로 펼친다.
 * aiPage 를 주면 화면을 열 때 Claude 요약을 받아 핵심 요약 자리에 둔다 (받는 동안·실패하면 규칙 요약).
 * 규칙 문장은 utils/insights 가 만든다.
 */
export const InsightPanel: React.FC<InsightPanelProps> = ({ name, items, basis, foot, aiPage, aiData, aiClosed, aiScope = '', onSelectCategory, onSelectKeyword }) => {
  // Claude 요약 받기·대기 줄 재확인은 훅이 맡고, 카드는 그 상태를 그리기만 한다
  const { view, pending, retry } = useAiInsight({ page: aiPage, basis, items, data: aiData, closed: aiClosed, scope: aiScope });
  const [open, setOpen] = useState(false);

  if (!items.length) return null;

  const ruleSummary = items.find((it) => it.tone === 'summary');
  // Claude 답이 있으면 추천이 규칙 문장을 이미 반영하므로 규칙 목록은 보여 주지 않는다.
  // 없으면(받는 중·실패·aiPage 없음) 규칙 요약(없으면 첫 줄)을 핵심 요약 자리에 쓰고 나머지를 자세히 보기에 둔다
  const ruleKey = ruleSummary ?? items[0];
  // 목록은 최대 4개 — 규칙 문장은 요약 → 확대 → 축소 순서로 오므로 앞에서부터 자른다
  const details = view.result ? [] : items.filter((it) => it !== ruleKey).slice(0, MAX_DETAILS);
  const detailCount = Math.min(view.result?.actions.length ?? 0, MAX_DETAILS) + details.length;
  const targetOf = (it: Insight) => {
    if (!it.target) return undefined;
    // search 가 있으면 그 검색어로, false 면 누를 수 없게, 없으면 카테고리 단계 또는 대상 이름으로 검색한다
    const query = it.search;
    const onSelect =
      query === false
        ? undefined
        : query
          ? onSelectKeyword && (() => onSelectKeyword(query))
          : it.category
            ? onSelectCategory && (() => onSelectCategory(it.category!))
            : onSelectKeyword && (() => onSelectKeyword(it.target!));
    return onSelect ? (
      <button type="button" className="ins-target" onClick={onSelect}>
        {it.target}
      </button>
    ) : (
      <span className="ins-target">{it.target}</span>
    );
  };

  return (
    <Card name="insight" id={`${name}-insight`}>
      {/* 제목 · 핵심 요약 · 자세히 보기를 한 줄에 — 카드 높이를 줄이려고 요약을 제목 줄로 올림 (2026-12-04 사용자 지시).
          Card 의 title 은 h3 안에 모두 넣으므로 쓰지 않고 같은 h3 모양을 직접 둔다 */}
      <div className="ins-top">
        {/* Claude 답을 받았을 때만 'AI 요약' — 받는 중·실패·aiPage 없음은 규칙 문장이므로 '자동 인사이트' */}
        {/* 기준·분석 방식은 부제로 두면 줄 폭만 차지해 빼고, 제목에 마우스를 올리면 보이게 둔다 (2026-12-04 사용자 지시) */}
        <h3 className="ins-title" title={`${basis}${view.result ? ' · Claude 분석' : pending ? ' · 규칙 분석 · Claude 요약 준비 중' : ' · 수집 데이터 규칙 분석'}`}>
          {view.result ? (
            <>
              <Sparkles size="1rem" aria-hidden="true" className="ins-title-ic" />
              AI 요약
            </>
          ) : (
            <>
              <Lightbulb size="1rem" aria-hidden="true" className="ins-title-ic" />
              자동 인사이트
            </>
          )}
        </h3>
        {/* 핵심 요약 — 항상 보인다. 제목에 이미 아이콘이 있어 문장 앞 아이콘은 두지 않는다 (2026-12-04) */}
        {/* Claude 요약을 받는 동안에도 규칙 요약이 이미 보이므로 스켈레톤은 두지 않는다 — 받으면 이 자리가 AI 요약으로 바뀐다 */}
        <div className="ins-key" aria-live="polite" aria-busy={view.loading || undefined}>
          {view.result ? (
            <p className="ins-key-text">{view.result.summary}</p>
          ) : (
            <p className="ins-key-text">
              {ruleKey.tone !== 'summary' && <strong className="ins-head">{ruleKey.head}</strong>}
              {ruleKey.tone !== 'summary' && targetOf(ruleKey)}
              {ruleKey.text}
            </p>
          )}
        </div>
        {/* 오른쪽 끝: 다시 시도 — 답을 받으면 다시 묻지 않는다 (같은 날 같은 자료는 같은 답). 실패했을 때만 둔다 */}
        {retry && view.error && (
          <div className="its-card-tools ins-tools">
            <Button size="xs" icon={RotateCw} onClick={retry} className="ins-ai-btn">
              {pending ? '다시 확인' : '다시 시도'}
            </Button>
          </div>
        )}
      </div>

      {/* AI 분석 실패 안내 — 자세히 보기가 없는 화면에서도 보이게 요약 바로 아래 (2026-12-03 크레딧 소진 때 안내가 숨던 일) */}
      {view.error && !pending && <Notice tone={pending ? 'info' : 'warn'}>{AI_ERROR_TEXT[view.error] || `AI 분석에 실패했습니다. (${view.error})`}</Notice>}

      {open && (
        <div className="ins-detail">
          {view.result && (
            <div className="ins-ai">
              {/* 'AI 추천' 머리말은 제목(AI 요약)과 겹쳐 뺐다 (2026-12-04 사용자 지시) */}
              <ul className="ins-list">
                {view.result.actions.slice(0, MAX_DETAILS).map((a, i) => (
                  <InsightLine key={i} tone={a.tone} head={a.title} text={a.text} />
                ))}
              </ul>
              {view.result.caution && (
                <Muted as="p" className="ins-foot">
                  ※ {view.result.caution}
                </Muted>
              )}
            </div>
          )}
          {details.length > 0 && (
            <ul className="ins-list">
              {details.map((it, i) => (
                <InsightLine key={i} tone={it.tone} head={it.head} target={targetOf(it)} text={it.text} />
              ))}
            </ul>
          )}
          {foot && !view.result && (
            <Muted as="p" className="ins-foot">
              {foot}
            </Muted>
          )}
        </div>
      )}

      {/* 자세히 보기 — 요약을 제목 줄로 올려 제목 줄 폭이 모자라 다시 카드 아래 가운데로 (2026-12-04 사용자 지시). 펼친 목록 아래에 두어 접기도 맨 아래 */}
      {detailCount > 0 && (
        <div className="ins-more">
          <MoreButton
            label={open ? '접기' : `자세히 보기 (${view.result ? '추천' : '인사이트'} ${detailCount}건)`}
            open={open}
            onClick={() => setOpen((v) => !v)}
            dataBtn={`${name}-insight-more`}
          />
        </div>
      )}
    </Card>
  );
};
