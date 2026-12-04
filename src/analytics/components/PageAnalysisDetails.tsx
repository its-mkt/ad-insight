import type { ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import type { PageAnalysisResult } from '../types/analytics';
import { fmt, pct } from '../utils/format';
import { ProgressBar } from './ProgressBar';
import { Card } from './Card';
import { TableFootnote } from '../../components/common/TableFootnote';
import { TableWrap } from './TableWrap';
import { NumTd } from '../../components/common/TableRows';
import { Muted } from '../../components/common/Muted';
import { ga4SourceLabel } from '../../utils/ga4Source';
import { Th } from '../../components/common/Th';

interface DetailCardProps {
  /** id 접미사 (cardPage{name} / headingPage{name}) */
  name: string;
  /** 카드 클래스 접미사 (card-page-{cls}) */
  cls: string;
  title: string;
  isEmpty: boolean;
  empty?: ReactNode;
  children: ReactNode;
}

/** 페이지 분석 하단의 제목 + 표 카드 */
function DetailCard({ name, cls, title, isEmpty, empty, children }: DetailCardProps) {
  return (
    <Card
      className={`card-page-${cls}`}
      id={`cardPage${name}`}
      labelledBy={`headingPage${name}`}
    >
      <h2 id={`headingPage${name}`}>{title}</h2>
      <TableWrap isEmpty={isEmpty} empty={empty}>
        {children}
      </TableWrap>
    </Card>
  );
}

interface PageAnalysisDetailsProps {
  result: PageAnalysisResult;
  currentMonth: string;
  query: string;
  onOpenPage: (query: string, month?: string) => void;
}

export function PageAnalysisDetails({
  result: r,
  currentMonth,
  query,
  onOpenPage,
}: PageAnalysisDetailsProps) {
  const mrows = (r.monthly || []).slice(-14).reverse();
  const mmx = Math.max(1, ...(mrows || []).map((x) => x.screenPageViews));
  const sources = r.sources || [];
  const devices = r.devices || [];
  const urls = r.urls || [];
  const events = r.events || [];
  const smax = Math.max(1, ...sources.map((x) => x.sessions));
  const en = r.entry || { sessions: 0, conv: {}, byMedium: {} };

  return (
    <>
      <div className="grid">
        <DetailCard name="Monthly" cls="monthly" title="월별 추이" isEmpty={mrows.length === 0}>
          <table>
            <thead>
              <tr>
                <Th>월 (누르면 이동)</Th>
                <Th className="num">조회수</Th>
                <Th className="num">방문자</Th>
              </tr>
            </thead>
            <tbody>
              {mrows.map((x) => {
                const isCur = x.month === currentMonth;
                return (
                  <tr
                    key={x.month}
                    className={isCur ? '' : 'link'}
                    onClick={
                      isCur ? undefined : () => onOpenPage(query, x.month)
                    }
                  >
                    <td>
                      {x.month}
                      {isCur && (
                        <>
                          {' '}
                          <ArrowLeft size={12} aria-label="현재 월" />
                        </>
                      )}
                      <ProgressBar value={x.screenPageViews} max={mmx} />
                    </td>
                    <NumTd className="num">{fmt(x.screenPageViews)}</NumTd>
                    <NumTd className="num">{fmt(x.activeUsers)}</NumTd>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </DetailCard>

        <DetailCard name="Sources" cls="sources" title="유입 매체" isEmpty={sources.length === 0}>
          <table>
            <thead>
              <tr>
                <Th>유입 매체</Th>
                <Th className="num">세션</Th>
                <Th className="num">조회수</Th>
              </tr>
            </thead>
            <tbody>
              {sources.map((x) => (
                <tr key={x.sessionSourceMedium}>
                  <td>
                    <span className="cell-text" title={x.sessionSourceMedium}>
                      {/* 화면 이름 + 흐린 원래 값 (전환 분석과 같은 이름) */}
                      {ga4SourceLabel(x.sessionSourceMedium)}
                      {ga4SourceLabel(x.sessionSourceMedium) !== x.sessionSourceMedium && <Muted> · {x.sessionSourceMedium}</Muted>}
                    </span>
                    <ProgressBar value={x.sessions} max={smax} />
                  </td>
                  <NumTd className="num">{fmt(x.sessions)}</NumTd>
                  <NumTd className="num">{fmt(x.screenPageViews)}</NumTd>
                </tr>
              ))}
            </tbody>
          </table>
        </DetailCard>
      </div>

      <div className="grid">
        <DetailCard
          name="Conversions"
          cls="conversions"
          title="전환 (이 페이지로 시작한 방문)"
          isEmpty={!(en.sessions > 0)}
          empty="이 페이지로 처음 들어온 방문이 없어 전환율을 계산할 수 없습니다 (다른 페이지에서 넘어온 조회만 있음)."
        >
          <table>
            <thead>
              <tr>
                <Th tip="">전환</Th>
                <Th className="num">전환 세션</Th>
                <Th className="num">전환율</Th>
                <Th className="hide-mobile">많이 전환한 유입</Th>
              </tr>
            </thead>
            <tbody>
              {(r.defs || []).map((d) => {
                const s = en.conv[d.id] || 0;
                const meds = (en.byMedium[d.id] || [])
                  .slice(0, 3)
                  .map((x) => `${x.k} ${fmt(x.s)}`)
                  .join(' · ');
                return (
                  <tr key={d.id}>
                    <td>{d.name}</td>
                    <NumTd className="num">{fmt(s)}</NumTd>
                    <NumTd className="num rate">{pct(s, en.sessions)}</NumTd>
                    <td className="hide-mobile its-muted">{meds || '―'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <TableFootnote unit="세션·%">
            <span>
              첫 랜딩 방문({fmt(en.sessions)}회) 기준 전환 도달 세션 및 전환율 (GA4)
            </span>
          </TableFootnote>
        </DetailCard>

        <DetailCard name="Devices" cls="devices" title="기기" isEmpty={devices.length === 0}>
          <table>
            <thead>
              <tr>
                <Th>기기</Th>
                <Th className="num">방문자</Th>
                <Th className="num">조회수</Th>
              </tr>
            </thead>
            <tbody>
              {devices.map((x) => (
                <tr key={x.deviceCategory}>
                  <td>{x.deviceCategory}</td>
                  <NumTd className="num">{fmt(x.activeUsers)}</NumTd>
                  <NumTd className="num">{fmt(x.screenPageViews)}</NumTd>
                </tr>
              ))}
            </tbody>
          </table>
        </DetailCard>
      </div>

      <div className="grid">
        <DetailCard name="Urls" cls="urls" title="합쳐진 주소 (상위 15)" isEmpty={urls.length === 0}>
          <table>
            <thead>
              <tr>
                <Th>주소(쿼리 포함)</Th>
                <Th className="num">조회수</Th>
                <Th className="num">방문자</Th>
              </tr>
            </thead>
            <tbody>
              {urls.map((x) => (
                <tr key={x.pagePathPlusQueryString}>
                  <td>
                    <span className="cell-text" title={x.pagePathPlusQueryString}>
                      {x.pagePathPlusQueryString}
                    </span>
                  </td>
                  <NumTd className="num">{fmt(x.screenPageViews)}</NumTd>
                  <NumTd className="num">{fmt(x.activeUsers)}</NumTd>
                </tr>
              ))}
            </tbody>
          </table>
        </DetailCard>

        <DetailCard
          name="Events"
          cls="events"
          title="이 페이지에서 발생한 이벤트"
          isEmpty={events.length === 0}
        >
          <table>
            <thead>
              <tr>
                <Th>이벤트</Th>
                <Th className="num">횟수</Th>
              </tr>
            </thead>
            <tbody>
              {events.map((x) => (
                <tr key={x.eventName}>
                  <td>{x.eventName}</td>
                  <NumTd className="num">{fmt(x.eventCount)}</NumTd>
                </tr>
              ))}
            </tbody>
          </table>
        </DetailCard>
      </div>
    </>
  );
}
