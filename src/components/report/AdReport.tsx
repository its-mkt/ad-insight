import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { AdReportModel, ReportDelta, ReportMetric, ReportTrendPoint } from '../../utils/adReport';
import type { Insight } from '../../utils/insights';
import { aiSlotKey, cachedAiInsight, requestAiInsight, type AiInsightResult } from '../../lib/aiInsight';
import { fmt, fmtWon } from '../../utils/format';

/**
 * 광고 성과 보고서 — 인쇄용 문서 화면 (2026-12-03 사용자 요청: 엑셀 표를 옮긴 PDF 대신 정리·디자인된 문서).
 * 화면 위에 A4 문서를 띄우고 'PDF로 저장' 을 누르면 브라우저 인쇄 창(대상: PDF로 저장)으로 저장한다 — 글자가 그림이 아니라 글자로 남는다.
 * 순서: 첫 쪽 결론(요약 문장 · 광고비 → 클릭 → 견적 → 판매) → 흐름·매체 → 견적·카테고리·키워드 → 유입 · 전환·다음 달 제안 → 기준.
 * 글꼴: 숫자·제목은 IBM Plex Sans KR, 해석 문장은 마루부리 (누를 때만 받는다). 스타일은 styles/_report.scss (.rp-*)
 */

interface AdReportProps {
  model: AdReportModel;
  /** 인쇄 창의 기본 파일 이름 (확장자 없이) */
  filename: string;
  onClose: () => void;
}

const FONT_LINKS = [
  'https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+KR:wght@400;500;600;700&display=swap',
  'https://hangeul.pstatic.net/hangeul_static/css/maru-buri.css',
];

/** 보고서 글꼴 — 처음 열 때 한 번만 붙인다 */
function useReportFonts(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    FONT_LINKS.forEach((href) => {
      if (document.querySelector(`link[data-rp-font="${href}"]`)) return;
      const l = document.createElement('link');
      l.rel = 'stylesheet';
      l.href = href;
      l.dataset.rpFont = href;
      document.head.appendChild(l);
    });
    let alive = true;
    // 글꼴을 못 받아도 4초 뒤에는 저장할 수 있게 한다 (기본 글꼴로 인쇄)
    const t = window.setTimeout(() => alive && setReady(true), 4000);
    Promise.all([document.fonts.load('600 16px "IBM Plex Sans KR"'), document.fonts.load('16px "MaruBuri"')])
      .then(() => document.fonts.ready)
      .finally(() => alive && setReady(true));
    return () => {
      alive = false;
      window.clearTimeout(t);
    };
  }, []);
  return ready;
}

type AiState = { loading: boolean; result?: AiInsightResult };

/** Claude 요약 — 화면 AI 요약과 같은 저장소(같은 기간이면 모두 같은 답), 못 받으면 규칙 문장으로 둔다 */
function useReportAi(model: AdReportModel): AiState {
  const [state, setState] = useState<AiState>(() => {
    const cached = cachedAiInsight(aiSlotKey(model.aiFacts, { site: model.site, scope: '' }));
    return cached ? { loading: false, result: cached } : { loading: !!model.insights.length };
  });
  useEffect(() => {
    if (state.result || !model.insights.length) return;
    let alive = true;
    requestAiInsight(model.aiFacts, { site: model.site, scope: '' })
      .then((result) => alive && setState({ loading: false, result }))
      .catch(() => alive && setState({ loading: false }));
    return () => {
      alive = false;
    };
  }, [model]); // eslint-disable-line react-hooks/exhaustive-deps
  return state;
}

const Delta: React.FC<{ d?: ReportDelta }> = ({ d }) =>
  d ? (
    <span className="rp-delta">
      <b className={`rp-dir-${d.dir}`}>{d.text}</b> {d.prev}
    </span>
  ) : null;

/** 첫 쪽 줄: 광고비 → 클릭 → 견적 → 판매, 사이에 단가 */
const Chain: React.FC<{ chain: AdReportModel['chain'] }> = ({ chain }) => {
  const step = (m: ReportMetric) => (
    <div className="rp-step">
      <span className="rp-step-label">{m.label}</span>
      <span className="rp-step-value">{m.value}</span>
      <Delta d={m.delta} />
      {m.note && <span className="rp-step-note">{m.note}</span>}
    </div>
  );
  const link = (label: string, value: string) => (
    <div className="rp-link" aria-label={`${label} ${value}`}>
      <span className="rp-link-text">
        {label}
        <b>{value}</b>
      </span>
      <svg viewBox="0 0 40 10" preserveAspectRatio="none" aria-hidden="true">
        <line x1="0" y1="5" x2="36" y2="5" />
        <polyline points="33,1.5 38,5 33,8.5" />
      </svg>
    </div>
  );
  return (
    <div className="rp-chain">
      {step(chain.spend)}
      {link('클릭당', chain.cpc)}
      {step(chain.clicks)}
      {link('견적당 광고비', chain.cpa)}
      {step(chain.quotes)}
      <div className="rp-link rp-link-gap" aria-hidden="true" />
      {step(chain.sales)}
    </div>
  );
};

/** 월별 흐름 — 광고비·견적·CPA 를 같은 달 축에 세 줄로 (보고 기간은 진하게, 앞 달은 흐리게) */
const Trend: React.FC<{ points: ReportTrendPoint[] }> = ({ points }) => {
  const W = 520;
  const left = 64;
  const colW = (W - left) / Math.max(points.length, 1);
  const barW = Math.min(30, colW * 0.56);
  const rowH = 80;
  const rows: { key: 'spend' | 'quotes' | 'cpa'; label: string; fmt: (n: number) => string; line?: boolean }[] = [
    { key: 'spend', label: '광고비', fmt: fmtWon },
    { key: 'quotes', label: '견적', fmt: (n) => `${fmt(n)}건` },
    { key: 'cpa', label: 'CPA', fmt: fmtWon, line: true },
  ];
  const H = rows.length * rowH + 22;
  const cx = (i: number) => left + colW * i + colW / 2;
  return (
    <svg className="rp-trend" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="월별 광고비·견적·CPA">
      {rows.map((row, r) => {
        const top = r * rowH;
        const vals = points.map((p) => p[row.key]);
        const max = Math.max(1, ...vals.map((v) => v || 0));
        const y = (v: number) => top + rowH - 16 - (v / max) * (rowH - 34);
        const linePts = points.map((p, i) => (p[row.key] != null ? `${cx(i)},${y(p[row.key] as number)}` : null)).filter(Boolean);
        return (
          <g key={row.key}>
            <text className="rp-trend-row" x={0} y={top + rowH - 18}>
              {row.label}
            </text>
            <line className="rp-trend-base" x1={left} x2={W} y1={top + rowH - 16} y2={top + rowH - 16} />
            {row.line && linePts.length > 1 && <polyline className="rp-trend-line" points={linePts.join(' ')} />}
            {points.map((p, i) => {
              const v = p[row.key];
              if (v == null) return null;
              return (
                <g key={p.month} className={p.inPeriod ? 'is-in' : 'is-out'}>
                  {row.line ? (
                    <circle cx={cx(i)} cy={y(v)} r={3} />
                  ) : (
                    <rect x={cx(i) - barW / 2} y={y(v)} width={barW} height={Math.max(0.5, top + rowH - 16 - y(v))} />
                  )}
                  <text className="rp-trend-val" x={cx(i)} y={y(v) - 5}>
                    {row.fmt(v)}
                  </text>
                </g>
              );
            })}
          </g>
        );
      })}
      {points.map((p, i) => (
        <text key={p.month} className={`rp-trend-x${p.inPeriod ? ' is-in' : ''}`} x={cx(i)} y={H - 4}>
          {p.label}
        </text>
      ))}
    </svg>
  );
};

/** 표 옆 해석 줄 — 규칙 문장 (없으면 그리지 않는다) */
const Reading: React.FC<{ items: Insight[]; max?: number }> = ({ items, max = 3 }) =>
  items.length ? (
    <ul className="rp-reading">
      {items.slice(0, max).map((it, i) => (
        <li key={i}>
          <b>{it.target ? `${it.head}: ${it.target}` : it.head}</b> {it.text}
        </li>
      ))}
    </ul>
  ) : null;

const Section: React.FC<{ title: string; aside?: React.ReactNode; children: React.ReactNode; className?: string }> = ({ title, aside, children, className }) => (
  <section className={`rp-section${className ? ` ${className}` : ''}`}>
    <header className="rp-section-head">
      <h2>{title}</h2>
      {aside && <p>{aside}</p>}
    </header>
    <div className="rp-section-body">{children}</div>
  </section>
);

const Empty: React.FC<{ children: React.ReactNode }> = ({ children }) => <p className="rp-empty">{children}</p>;

const won = (n: number | null) => (n == null ? '–' : `${fmt(Math.round(n))}원`);

/** 제안 묶음 — Claude 답(늘릴 것·줄일 것·살펴볼 것) 또는 규칙 문장 */
function proposalsOf(ai: AiInsightResult | undefined, insights: Insight[]) {
  const groups: Record<'good' | 'bad' | 'info', { title: string; text: string }[]> = { good: [], bad: [], info: [] };
  if (ai) ai.actions.forEach((a) => groups[a.tone]?.push({ title: a.title, text: a.text }));
  else
    insights
      .filter((it) => it.tone !== 'summary')
      .forEach((it) => groups[it.tone as 'good' | 'bad' | 'info'].push({ title: it.target ? `${it.head}: ${it.target}` : it.head, text: it.text }));
  return groups;
}

export const AdReport: React.FC<AdReportProps> = ({ model: m, filename, onClose }) => {
  const fontsReady = useReportFonts();
  const ai = useReportAi(m);

  // 문서가 열린 동안 바깥 화면은 인쇄에서 빼고 스크롤을 잠근다. Esc 로 닫는다
  useEffect(() => {
    document.documentElement.classList.add('rp-open');
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => {
      document.documentElement.classList.remove('rp-open');
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const print = () => {
    // 인쇄 창의 기본 파일 이름은 문서 제목을 따른다
    const title = document.title;
    document.title = filename;
    const restore = () => {
      document.title = title;
      window.removeEventListener('afterprint', restore);
    };
    window.addEventListener('afterprint', restore);
    window.print();
  };

  const lead = ai.result?.summary || m.insightBy.summary?.text || '이 기간에는 요약할 광고·견적 자료가 없습니다.';
  const keyPoints = ai.result ? ai.result.actions.slice(0, 3).map((a) => ({ head: a.title, text: a.text })) : m.insights.filter((it) => it.tone !== 'summary').slice(0, 3).map((it) => ({ head: it.target ? `${it.head}: ${it.target}` : it.head, text: it.text }));
  const proposals = proposalsOf(ai.result, m.insights);
  const originTotal = m.origins.reduce((a, o) => a + o.count, 0);

  return createPortal(
    <div className="rp-shell" role="dialog" aria-modal="true" aria-label="광고 성과 보고서 미리보기">
      <div className="rp-toolbar">
        <div className="rp-toolbar-title">
          <strong>광고 성과 보고서</strong>
          <span>{ai.loading ? 'AI 요약을 받는 중입니다. 받으면 첫 쪽 문장이 바뀝니다.' : '인쇄 창에서 대상을 ‘PDF로 저장’으로 고르세요.'}</span>
        </div>
        <button type="button" className="rp-btn rp-btn-primary" onClick={print} disabled={!fontsReady}>
          {fontsReady ? 'PDF로 저장' : '글꼴 받는 중'}
        </button>
        <button type="button" className="rp-btn" onClick={onClose}>
          닫기
        </button>
      </div>

      <article className="rp-doc">
        {/* 첫 쪽 — 결론 */}
        <div className="rp-page rp-page-first">
          <header className="rp-mast">
            <div className="rp-mast-name">
              <span>{m.siteName}</span>
              <span>광고 성과 보고서</span>
            </div>
            <dl className="rp-mast-meta">
              <div>
                <dt>보고 기간</dt>
                <dd>{m.rangeLabel || m.periodLabel}</dd>
              </div>
              <div>
                <dt>비교</dt>
                <dd>{m.cmpLabel ? `${m.cmpLabel} (${m.cmpRange})` : '비교 없음'}</dd>
              </div>
              <div>
                <dt>작성</dt>
                <dd>{m.generatedAt}</dd>
              </div>
            </dl>
          </header>

          <h1 className="rp-period">{m.periodLabel}</h1>
          <p className="rp-lead">{lead}</p>
          {m.openNote && <p className="rp-open-note">{m.openNote}</p>}

          <Chain chain={m.chain} />

          <dl className="rp-metrics">
            {m.metrics.map((x) => (
              <div key={x.label}>
                <dt>{x.label}</dt>
                <dd>
                  <span className="rp-metric-value">{x.value}</span>
                  <Delta d={x.delta} />
                  {x.note && <span className="rp-metric-note">{x.note}</span>}
                </dd>
              </div>
            ))}
          </dl>

          {keyPoints.length > 0 && (
            <div className="rp-points">
              <h2>이번 기간에 볼 것</h2>
              <ul>
                {keyPoints.map((p, i) => (
                  <li key={i}>
                    <b>{p.head}</b>
                    <span>{p.text}</span>
                  </li>
                ))}
              </ul>
              {ai.result?.caution && <p className="rp-caution">{ai.result.caution}</p>}
              <p className="rp-source">{ai.result ? '문장: Claude가 아래 숫자와 대시보드 규칙 문장을 읽고 정리' : '문장: 대시보드 자동 인사이트 규칙'}</p>
            </div>
          )}
        </div>

        {/* 둘째 쪽부터 — 근거. 한 흐름으로 두고 인쇄할 때 쪽은 브라우저가 나눈다 (단락은 쪽에서 쪼개지지 않게) */}
        <div className="rp-page rp-page-body">
          <Section title="흐름" aside={m.trend.length > 1 ? '진한 막대가 보고 기간, 흐린 막대는 앞 달입니다.' : undefined}>
            {m.trend.length ? <Trend points={m.trend} /> : <Empty>이 기간에는 월별 자료가 없습니다.</Empty>}
          </Section>

          <Section title="매체별 광고" aside="광고비 큰 순">
            {m.media.length ? (
              <table className="rp-table">
                <thead>
                  <tr>
                    <th>매체</th>
                    <th className="num">광고비</th>
                    <th className="rp-col-share">비중</th>
                    <th className="num">클릭</th>
                    <th className="num">CPC</th>
                    <th className="num">광고전환</th>
                    <th className="num">전환당 비용</th>
                  </tr>
                </thead>
                <tbody>
                  {m.media.map((r) => (
                    <tr key={r.name}>
                      <td>{r.name}</td>
                      <td className="num">{fmtWon(r.cost)}</td>
                      <td className="rp-col-share">
                        <span className="rp-bar">
                          <i style={{ width: `${Math.max(1, r.share)}%` }} />
                        </span>
                        <span className="rp-bar-num">{Math.round(r.share)}%</span>
                      </td>
                      <td className="num">{fmt(r.clk)}</td>
                      <td className="num">{won(r.cpc)}</td>
                      <td className="num">{r.conv ? fmt(Math.round(r.conv)) : '–'}</td>
                      <td className="num">{won(r.cpConv)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <Empty>이 기간에는 광고비 자료가 없습니다.</Empty>
            )}
            <Reading items={m.insightBy.media} />
          </Section>

        {/* 견적 · 카테고리 · 키워드 */}
          <Section title="견적이 들어온 곳" aside={originTotal ? `모두 ${fmt(originTotal)}건` : undefined}>
            {originTotal ? (
              <>
                <div className="rp-stack" role="img" aria-label={m.origins.map((o) => `${o.name} ${o.count}건`).join(', ')}>
                  {m.origins.map((o, i) => (
                    <i key={o.name} className={`rp-tone-${i % 5}`} style={{ flexGrow: o.count }} />
                  ))}
                </div>
                <ul className="rp-stack-legend">
                  {m.origins.map((o, i) => (
                    <li key={o.name}>
                      <i className={`rp-tone-${i % 5}`} />
                      {o.name} <b>{fmt(o.count)}건</b> <span>{Math.round((o.count / originTotal) * 100)}%</span>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <Empty>이 기간에는 접수된 견적이 없습니다.</Empty>
            )}
            <Reading items={m.insightBy.quote} />
          </Section>

          <Section title="카테고리 효율" aside="광고비를 카테고리 배분표로 나눠 견적과 맞춘 값">
            <div className="rp-pair">
              <CatTable title="견적당 광고비가 낮은 곳" rows={m.catGood} empty="견적 3건 이상인 카테고리가 없습니다." />
              <CatTable title="광고비에 비해 견적이 적은 곳" rows={m.catWeak} empty="광고비 비중 3% 이상인 다른 카테고리가 없습니다." />
            </div>
            <Reading items={m.insightBy.category} />
          </Section>

          <Section title="키워드" aside="같은 키워드는 기간 안에서 합침">
            <div className="rp-pair">
              <KwTable title="광고전환을 낸 키워드" rows={m.kwWinners} empty="광고전환을 낸 키워드가 없습니다." showConv />
              <KwTable title="전환 없이 광고비를 쓴 키워드" rows={m.kwIdle} empty="전환 없이 광고비를 쓴 키워드가 없습니다." />
            </div>
            <Reading items={m.insightBy.keyword} />
          </Section>

        {/* 유입 · 전환 · 제안 · 기준 */}
          <Section title="유입 · 전환" aside="쇼핑몰 GA4 기준">
            {m.visit ? (
              <>
                <dl className="rp-metrics rp-metrics-visit">
                  <div>
                    <dt>방문자</dt>
                    <dd>
                      <span className="rp-metric-value">{fmt(m.visit.visitors)}명</span>
                      <span className="rp-metric-note">신규 {fmt(m.visit.newUsers)}명</span>
                    </dd>
                  </div>
                  <div>
                    <dt>재방문자</dt>
                    <dd>
                      <span className="rp-metric-value">{fmt(m.visit.revisit)}명</span>
                    </dd>
                  </div>
                  <div>
                    <dt>세션</dt>
                    <dd>
                      <span className="rp-metric-value">{fmt(m.visit.sessions)}회</span>
                      {m.visit.engagedRate != null && <span className="rp-metric-note">참여율 {m.visit.engagedRate.toFixed(1)}%</span>}
                    </dd>
                  </div>
                  <div>
                    <dt>회원가입</dt>
                    <dd>
                      <span className="rp-metric-value">{fmt(m.visit.signups)}건</span>
                      <span className="rp-metric-note">{m.visit.signupBasis}</span>
                    </dd>
                  </div>
                </dl>
                {m.visit.sources.length > 0 && (
                  <table className="rp-table rp-table-sources">
                    <thead>
                      <tr>
                        <th>유입 경로 (소스/매체)</th>
                        <th className="num">세션</th>
                        <th className="rp-col-share">비중</th>
                      </tr>
                    </thead>
                    <tbody>
                      {m.visit.sources.map((s) => (
                        <tr key={s.name}>
                          <td>{s.name}</td>
                          <td className="num">{fmt(s.sessions)}</td>
                          <td className="rp-col-share">
                            <span className="rp-bar">
                              <i style={{ width: `${Math.max(1, s.share)}%` }} />
                            </span>
                            <span className="rp-bar-num">{Math.round(s.share)}%</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </>
            ) : (
              <Empty>방문 자료를 받지 못했습니다. 잠시 뒤 다시 만들면 이 단락이 채워집니다.</Empty>
            )}
          </Section>

          <Section title="다음 달 제안" className="rp-section-proposals">
            <div className="rp-proposals">
              {(
                [
                  ['good', '늘릴 것'],
                  ['bad', '줄일 것'],
                  ['info', '살펴볼 것'],
                ] as const
              ).map(([k, title]) => (
                <div key={k} className={`rp-proposal rp-proposal-${k}`}>
                  <h3>{title}</h3>
                  {proposals[k].length ? (
                    <ul>
                      {proposals[k].slice(0, 4).map((p, i) => (
                        <li key={i}>
                          <b>{p.title}</b>
                          <span>{p.text}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="rp-empty">해당하는 항목이 없습니다.</p>
                  )}
                </div>
              ))}
            </div>
          </Section>

          <Section title="기준" className="rp-section-notes">
            <ul className="rp-notes">
              {m.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
              <li>데이터 갱신 {m.updated}</li>
            </ul>
          </Section>
        </div>
      </article>
    </div>,
    document.body,
  );
};

const CatTable: React.FC<{ title: string; rows: AdReportModel['catGood']; empty: string }> = ({ title, rows, empty }) => (
  <div>
    <h3 className="rp-sub">{title}</h3>
    {rows.length ? (
      <table className="rp-table">
        <thead>
          <tr>
            <th>카테고리</th>
            <th className="num">광고비</th>
            <th className="num">견적</th>
            <th className="num">CPA</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name}>
              <td>{r.name}</td>
              <td className="num">{fmtWon(r.cost)}</td>
              <td className="num">{fmt(r.quotes)}건</td>
              <td className="num">{r.cpa == null ? '견적 없음' : won(r.cpa)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    ) : (
      <Empty>{empty}</Empty>
    )}
  </div>
);

const KwTable: React.FC<{ title: string; rows: AdReportModel['kwWinners']; empty: string; showConv?: boolean }> = ({ title, rows, empty, showConv }) => (
  <div>
    <h3 className="rp-sub">{title}</h3>
    {rows.length ? (
      <table className="rp-table">
        <thead>
          <tr>
            <th>키워드</th>
            <th className="num">광고비</th>
            <th className="num">{showConv ? '전환' : '클릭'}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={`${r.media}-${r.keyword}`}>
              <td>
                {r.keyword}
                <span className="rp-cell-sub">{r.media}</span>
              </td>
              <td className="num">{fmtWon(r.cost)}</td>
              <td className="num">{showConv ? fmt(Math.round(r.conv * 10) / 10) : fmt(r.clk)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    ) : (
      <Empty>{empty}</Empty>
    )}
  </div>
);
