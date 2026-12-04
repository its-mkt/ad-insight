import { useContext, useEffect, useMemo, useState } from 'react';
import type { Insight } from '../utils/insights';
import { AI_PENDING, AiInsightContext, aiSlotKey, cachedAiInsight, requestAiInsight, todayKey, type AiInsightFacts, type AiInsightResult } from '../lib/aiInsight';

/** 화면에 보일 Claude 요약 상태 — result(받은 답)·error(실패 코드, AI_PENDING 이면 대기 줄)·loading(받는 중) */
export type AiInsightView = { key: string; result?: AiInsightResult; error?: string; loading?: boolean };

interface UseAiInsightOptions {
  /** 화면 제목 — 없으면 Claude 에 묻지 않는다 */
  page?: string;
  /** 기준 문구 (예: '11월') */
  basis: string;
  /** 규칙으로 만든 인사이트 — 비면 묻지 않는다 */
  items: Insight[];
  /** 함께 보낼 화면 수치 요약 (utils/aiFacts) */
  data?: Record<string, unknown>;
  /** 끝난 기간이면 true — 날짜가 바뀌어도 받아 둔 답을 계속 쓴다 */
  closed?: boolean;
  /** 화면 필터 — 필터마다 따로 답을 저장한다 */
  scope?: string;
}

/**
 * 화면 인사이트의 Claude 요약을 받아 둔다 (InsightPanel 이 그린다).
 * 이 브라우저에 받아 둔 답이 있으면 바로 쓰고, 없으면 서버에 묻는다. 대기 줄에서 기다리는 중이면 3분마다 다시 확인한다.
 * retry 는 물을 수 있을 때만(page·items 가 있을 때) 있다
 */
export function useAiInsight({ page, basis, items, data, closed, scope = '' }: UseAiInsightOptions): { view: AiInsightView; pending: boolean; retry?: () => void } {
  const facts = useMemo<AiInsightFacts | null>(
    () =>
      page && items.length
        ? { page, basis, ...(closed ? { 기간상태: '마감' as const } : { today: todayKey() }), insights: items.map((it) => ({ type: it.tone, head: it.head, target: it.target, text: it.text })), ...(data && { data }) }
        : null,
    [page, data, closed, basis, items]
  );
  const { ready, site } = useContext(AiInsightContext);
  const slot = { site, scope };
  // 답의 자리 — 진행 중인 기간은 하루, 끝난 기간은 계속 같은 답 (서버 저장소와 같은 키라 모두 같은 답을 본다)
  const slotKey = facts ? aiSlotKey(facts, slot) : '';
  const [ai, setAi] = useState<AiInsightView>({ key: '' });

  const run = (f: AiInsightFacts, key: string) => {
    setAi({ key, loading: true });
    requestAiInsight(f, slot)
      .then((result) => setAi((prev) => (prev.key === key ? { key, result } : prev)))
      .catch((e: Error) => setAi((prev) => (prev.key === key ? { key, error: e.message } : prev)));
  };

  // 서버가 저장한 답이 있으면 Claude 를 부르지 않는다.
  // 데이터가 최신이 되기 전(받아 둔 데이터로 먼저 그린 동안·동기화 중)에는 묻지 않는다 — 그날 처음 만드는 답이 옛 숫자로 고정되지 않게
  useEffect(() => {
    if (!facts) return;
    const cached = cachedAiInsight(slotKey);
    if (cached) setAi({ key: slotKey, result: cached });
    else if (ready) run(facts, slotKey);
    // facts 는 slotKey 가 바뀔 때의 값을 쓴다 (같은 자리면 숫자가 바뀌어도 다시 묻지 않는다)
  }, [slotKey, ready]); // eslint-disable-line react-hooks/exhaustive-deps

  // 대기 줄에서 기다리는 중이면 3분마다 다시 확인한다 — PC 가 채우면 이 화면에서 바로 AI 요약으로 바뀐다
  const waiting = ai.key === slotKey && ai.error === AI_PENDING;
  useEffect(() => {
    if (!waiting || !facts) return;
    const id = window.setInterval(() => run(facts, slotKey), 3 * 60 * 1000);
    return () => window.clearInterval(id);
  }, [waiting, slotKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const view: AiInsightView = ai.key === slotKey ? ai : { key: slotKey, loading: !!facts };
  return { view, pending: view.error === AI_PENDING, retry: facts ? () => run(facts, slotKey) : undefined };
}
