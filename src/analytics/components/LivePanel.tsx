import { createContext, useContext, type ComponentProps, type ReactNode } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { useLivePolling } from '../hooks/useLivePolling';
import { TabButton } from '../../components/common/TabButton';
import { agoText, computeOdometer, fmt } from '../utils/format';
import { LivePanelSkeleton } from './LivePanelSkeleton';
import { Muted } from '../../components/common/Muted';

/** 실시간 접속 값 — 화면(AnalyticsView)이 15초마다 받아 탭 이름의 숫자와 '실시간 접속' 탭 본문이 함께 쓴다 */
export type LiveState = ReturnType<typeof useLivePolling>;
export const LiveContext = createContext<LiveState | null>(null);

/** 탭 이름 옆 숫자 — 받은 값이 있을 때만 (불러오는 중·연결 대기·일시정지는 숫자 없이) */
const liveTabCount = (s: LiveState | null): number | undefined =>
  s && s.live && !s.paused ? s.live.activeUsers : undefined;

/**
 * 실시간 값을 받아 아래에 나눠 준다. 값은 1초마다 바뀌므로(경과 시간) 받는 곳을 여기 하나로 모아
 * 화면 전체가 아니라 탭 버튼·탭 본문만 다시 그리게 한다
 */
export function LiveProvider({ liveUrl, children }: { /** 실시간 수집 주소 (없으면 받지 않는다) */ liveUrl: string; children: ReactNode }) {
  const state = useLivePolling(liveUrl);
  return <LiveContext.Provider value={state}>{children}</LiveContext.Provider>;
}

/** '실시간 접속' 탭 버튼 — 이름 뒤에 '· 지금 접속 수' 를 글자로 (건수 배지 대신, 2026-12-03 사용자 요청) */
export function LiveTabButton({ label, ...props }: Omit<ComponentProps<typeof TabButton>, 'count'>) {
  const n = liveTabCount(useContext(LiveContext));
  return (
    <TabButton
      {...props}
      label={
        n === undefined ? (
          label
        ) : (
          <>
            {label} · <span className="live-tab-num">{fmt(n)}</span>
          </>
        )
      }
    />
  );
}

const DEVICE_LABELS: Record<string, string> = {
  desktop: 'PC',
  mobile: '모바일',
  tablet: '태블릿',
};

/** 실시간 접속자 증감 칩 */
function DeltaChip({ d }: { d: number }) {
  return (
    <span className={`chip ${d > 0 ? 'up' : 'down'}`}>
      {d > 0 ? (
        <>
          <ArrowUp size={12} aria-hidden="true" /> +
        </>
      ) : (
        <>
          <ArrowDown size={12} aria-hidden="true" />{' '}
        </>
      )}
      {d}
    </span>
  );
}

interface LiveNoticeProps {
  title: string;
  msg: string;
  hint?: string;
}

/** 실시간 데이터가 없을 때(일시정지·연결 대기)의 안내 패널 */
function LiveNotice({ title, msg, hint }: LiveNoticeProps) {
  return (
    <div id="liveBox">
      <div className="live">
        <div>
          <div className="label live-head">
            <span className="dot off" />
            {title}
          </div>
          <div className="num msg">{msg}</div>
          {hint && <div className="label">{hint}</div>}
        </div>
      </div>
    </div>
  );
}

/**
 * '실시간 접속' 탭 본문 (2026-12-03 — 탭 위 접힌 줄을 #analyticsTabs 의 탭으로 옮김).
 * 지금 접속 수(최근 30분)·기기·지금 보는 페이지. 기간 선택과 상관없이 지금 기준이다
 */
export function LivePanel({ liveUrl }: { /** 실시간 수집 주소 — 없으면 아무것도 그리지 않는다 */ liveUrl: string }) {
  const state = useContext(LiveContext);
  if (!liveUrl || !state) return null;
  const { live, err, paused, rollFrom, deltaInfo, nowMs } = state;

  if (paused) {
    return (
      <LiveNotice
        title="실시간 일시정지"
        msg="오래 사용하지 않아 갱신을 멈췄습니다"
        hint="화면을 누르거나 움직이면 다시 시작합니다"
      />
    );
  }

  if (!live) {
    if (err) return <LiveNotice title="실시간" msg="연결 대기 중…" />;
    return <LivePanelSkeleton />;
  }

  const dev = (live.devices || [])
    .map(
      (r) =>
        `${DEVICE_LABELS[r.deviceCategory] || r.deviceCategory} ${fmt(r.activeUsers)}`,
    )
    .join(' · ');

  const ago = Math.max(
    0,
    Math.round((nowMs - new Date(live.at).getTime()) / 1000),
  );
  const showDelta = deltaInfo && deltaInfo.until > nowMs;
  const odoDigits =
    rollFrom != null ? computeOdometer(rollFrom, live.activeUsers) : null;

  return (
    <div id="liveBox">
      <section className="live" id="livePanel" aria-label="실시간 접속 현황">
        <div className="live-stat" id="liveStatBox">
          <div className="label live-head">
            <span className={`dot${live.stale ? ' off' : ''}`} />
            지금 접속 중 (최근 30분)
          </div>
          <div className="num">
            {odoDigits
              ? odoDigits.map((d, idx) =>
                  d.same ? (
                    <span key={idx}>{d.newChar}</span>
                  ) : (
                    <span
                      key={idx}
                      className={`roll ${d.dir}${d.gone ? ' gone' : ''}`}
                    >
                      <i aria-hidden="true">{d.oldChar}</i>
                      <b>{d.newChar}</b>
                    </span>
                  ),
                )
              : fmt(live.activeUsers)}
            명
            {showDelta && (
              <DeltaChip d={deltaInfo.d} />
            )}
          </div>
          <div className="label">
            {dev || '\u00a0'} ·{' '}
            <time id="liveAgo" data-at={live.at} dateTime={live.at}>
              {agoText(ago)}
            </time>{' '}
            갱신{live.stale ? ' · 조회 한도로 지연(최근 성공값)' : ''}
          </div>
        </div>

        <div className="live-pages" id="livePagesBox">
          <div className="label live-head">지금 보는 페이지</div>
          <ul>
            {(live.pages || []).length > 0 ? (
              (live.pages || []).slice(0, 5).map((r, idx) => (
                <li key={idx}>
                  <span title={r.unifiedScreenName}>
                    {r.unifiedScreenName || '(제목 없음)'}
                  </span>
                  <span>{fmt(r.activeUsers)}명</span>
                </li>
              ))
            ) : (
              <li>
                <Muted>지금 보는 페이지 없음</Muted>
              </li>
            )}
          </ul>
        </div>
      </section>
    </div>
  );
}
