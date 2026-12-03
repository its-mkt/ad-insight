import { SkelBar } from '../../components/common/SkeletonView';

/** '실시간 접속' 탭 본문 로딩 모양 — 실제 상자(지금 접속 수 · 지금 보는 페이지)와 같은 틀 */
export function LivePanelSkeleton() {
  return (
    <div id="liveBox">
      <div className="skel-live">
        <div className="skel-live-summary">
          <div className="skel-live-title-row">
            <SkelBar className="skel-dot circle" />
            <SkelBar className="skel-title-text" />
          </div>
          <SkelBar className="skel-live-count" />
          <SkelBar className="skel-live-sub" />
          <SkelBar className="skel-live-bar" />
        </div>

        <div className="skel-live-pages-wrap">
          <SkelBar className="skel-pages-title" />
          <div className="skel-pages-list">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="skel-page-row">
                <SkelBar className="skel-page-name" width={`${60 + (i % 3) * 15}%`} />
                <SkelBar className="skel-page-count" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
