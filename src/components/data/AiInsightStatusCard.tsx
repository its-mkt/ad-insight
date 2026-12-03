import React, { useEffect, useState } from 'react';
import { fetchAiInsightStatus, type AiInsightStatus } from '../../lib/aiInsight';
import { fmt } from '../../utils/format';
import { Card } from '../common/Card';
import { KeyValueTable } from '../common/KeyValueTable';
import { Muted } from '../common/Muted';
import { Notice } from '../common/Notice';
import { SkelTableCard } from '../common/SkeletonView';

/** '방금 전' · 'n분 전' · 'n시간 전' · 'n일 전' (없으면 '기록 없음') */
const ago = (iso: string | null): string => {
  if (!iso) return '기록 없음';
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (min < 1) return '방금 전';
  if (min < 60) return `${min}분 전`;
  if (min < 48 * 60) return `${Math.floor(min / 60)}시간 전`;
  return `${Math.floor(min / 1440)}일 전`;
};

/** PC·클라우드 모두 이 시간 넘게 대기 줄을 확인하지 않았으면 점검 안내 (PC 30분·클라우드 1시간 주기) */
const WORKER_STALE_MIN = 90;

/**
 * 데이터 연결 화면 — AI 요약(Claude)을 어떻게 만들고 있는지.
 * 기본은 사무실 PC(30분마다)와 클라우드 예약 작업(1시간마다)의 Claude Code(구독)가 대기 줄을 채우는 방식이라 API 크레딧을 쓰지 않는다 (서버 함수 ai-insight, 2026-12-03)
 */
export const AiInsightStatusCard: React.FC = () => {
  const [st, setSt] = useState<AiInsightStatus | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    const load = () =>
      fetchAiInsightStatus()
        .then((s) => alive && (setSt(s), setFailed(false)))
        .catch(() => alive && setFailed(true));
    load();
    const id = window.setInterval(load, 60 * 1000); // 1분마다 새로 받아 대기 건수·처리 시각을 갱신
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, []);

  if (!st && !failed) return <SkelTableCard rows={4} />;

  const queue = st?.mode === 'queue';
  const workerStale = queue && (!st?.workerSeenAt || Date.now() - new Date(st.workerSeenAt).getTime() > WORKER_STALE_MIN * 60000);
  const models = Object.entries(st?.monthByModel || {}).sort((a, b) => b[1] - a[1]);

  return (
    <Card name="ai-status" id="data-ai-status" title="AI 요약 (Claude)" subtitle={st ? `(이번 달 ${fmt(st.monthCount)}건 · 1분마다 갱신)` : undefined}>
      {failed && !st ? (
        <Notice tone="warn">처리 현황을 불러오지 못했습니다. 서버 함수(ai-insight) 상태를 확인해 주세요.</Notice>
      ) : (
        st && (
          <>
            {workerStale && st.pending > 0 && (
              <Notice tone="warn">{ago(st.workerSeenAt)} 이후로 대기 줄을 확인한 곳이 없습니다. 사무실 PC 가 켜져 있는지, 클라우드 예약 작업이 켜져 있는지 확인해 주세요.</Notice>
            )}
            <KeyValueTable
              items={[
                [
                  '처리 방식',
                  queue ? (
                    <>
                      사무실 PC(30분마다)·클라우드 예약 작업(1시간마다)의 Claude Code(구독)가 채움 <Muted>— API 크레딧을 쓰지 않음</Muted>
                    </>
                  ) : (
                    <>
                      서버가 Claude API 를 바로 부름 <Muted>— API 크레딧 사용</Muted>
                    </>
                  ),
                ],
                [
                  '대기 중',
                  <>
                    {fmt(st.pending)}건{st.oldestPendingAt && <Muted> — 가장 오래된 것 {ago(st.oldestPendingAt)}</Muted>}
                    {st.failed > 0 && <Muted> · 3번 실패해 멈춘 {fmt(st.failed)}건</Muted>}
                  </>,
                ],
                ...(queue ? ([[<>마지막 확인 <Muted>(PC·클라우드)</Muted></>, ago(st.workerSeenAt)]] as [React.ReactNode, React.ReactNode][]) : []),
                ['마지막 요약 저장', ago(st.lastFilledAt)],
                [
                  '이번 달 만든 요약',
                  <>
                    {fmt(st.monthCount)}건
                    {models.length > 0 && <Muted> — {models.map(([m, n]) => `${m} ${fmt(n)}`).join(' · ')}</Muted>}
                  </>,
                ],
              ]}
            />
          </>
        )
      )}
    </Card>
  );
};
