import React from 'react';
import { LiveStatus } from '@its-mkt/its-ui';
import type { DashboardData, SyncStatus as SyncState } from '../../types/dashboard';
import { Button } from '../common/Button';

interface SyncStatusProps {
  status: SyncState;
  /** 화면이 데이터를 받아 온 시각 (YYYY-MM-DD HH:mm) */
  updated: string;
  /** 매체별 마지막 수집 시각 — 마우스를 올리면 말풍선으로 보여 준다 */
  sources?: DashboardData['sources'];
  isSyncing: boolean;
  /** 화면 데이터는 있는데 마지막 동기화가 실패함 — 경고색 점과 다시 받기 버튼을 보인다 */
  syncFailed?: boolean;
  onReload: () => void;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** 받은 시각을 PC 용(월-일 시:분)과 휴대폰용(오늘이면 시:분, 아니면 월-일)으로 줄인다 */
const shortUpdated = (updated: string) => {
  const m = updated.match(/^(\d{4}-(\d{2}-\d{2})) (\d{2}:\d{2})/);
  if (!m) return { full: updated || '취합본', compact: updated || '취합본' };
  const now = new Date();
  const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  return { full: `${m[2]} ${m[3]}`, compact: m[1] === today ? m[3] : m[2] };
};

/** 헤더 오른쪽 수집 상태 — 점 + 흐린 글자. 정상은 수집 시각, 그 밖은 동기화 중 · 동기화 실패 · 연결 중 (2026-12-16 사이드바 아래에서 옮김) */
export const SyncStatus: React.FC<SyncStatusProps> = ({ status, updated, sources, isSyncing, syncFailed, onReload }) => {
  const live = status === 'live';
  const reload = (label: string) => (
    <Button variant="link" className="btn-reload" id="btn-reload" data-btn="reload" onClick={onReload}>
      {label}
    </Button>
  );

  if (!live)
    return (
      <span className="sync-status">
        {status === 'error' ? (
          <span className="upd">
            <span className="upd-text">연동 지연 (자동 재시도 중)</span>
          </span>
        ) : (
          <LiveStatus>
            <span className="upd-text">데이터 연결 중...</span>
          </LiveStatus>
        )}
        {reload('새로고침')}
      </span>
    );

  if (isSyncing)
    return (
      <span className="sync-status">
        <LiveStatus>
          <span className="upd-text">동기화 중...</span>
        </LiveStatus>
      </span>
    );

  // 표시 시각은 화면이 데이터를 받아 온 시각이다. 실제로 수집한 시각은 매체마다 다르므로 말풍선에서 나눠 보여 준다
  const sourceLines = [
    ['Google 광고비·키워드', sources?.google],
    ['네이버 광고비·키워드', sources?.naver],
    ['아이티켓 견적 접수', sources?.quote],
    // 고도몰 수집 시각은 수집기가 기록하기 시작한 뒤부터 있다
    ...(sources?.godo ? [['고도몰 주문·제품', sources.godo]] : []),
  ]
    .map(([label, at]) => `${label} · ${at || '기록 없음'}`)
    .join('\n');
  const restNote = `${sources?.godo ? '' : '고도몰 주문·'}GA4 등 나머지 값은 각 화면 안내 문구의 기준일을 따릅니다`;
  const tip = `${updated || '취합본'} 기준 데이터${syncFailed ? ' (최신 동기화 실패, 이전 데이터 표시 중)' : ''}|${sourceLines}\n${restNote}`;
  const at = shortUpdated(updated);
  return (
    <span className="sync-status">
      <span className={`upd${syncFailed ? '' : ' live'}`} data-tip={tip} data-tip-desc="">
        {syncFailed ? (
          <span className="upd-text">동기화 실패</span>
        ) : (
          <>
            <span className="upd-full">{at.full} 수집</span>
            <span className="upd-compact">{at.compact}</span>
          </>
        )}
      </span>
      {syncFailed && reload('다시 받기')}
    </span>
  );
};
