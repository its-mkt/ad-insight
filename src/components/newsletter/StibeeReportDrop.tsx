import React, { useState } from 'react';
import { CircleHelp } from 'lucide-react';
import { Button } from '../common/Button';
import { FileDrop } from '../common/FileDrop';
import { countStibeeReport, folderDropOf, groupStibeeReportFiles, readStibeeReportFiles, stibeeReportTitleOf, type StibeeReportCounts, type StibeeReportGroup } from '../../utils/stibeeReport';

/** 파일에서 읽은 발송 성과 + 파일 이름에서 짐작한 제목 */
export interface StibeeReportRead extends StibeeReportCounts {
  /** zip·폴더 이름에서 짐작한 제목 (끝이 잘릴 수 있다) */
  title: string;
}

interface StibeeReportDropProps {
  /** 다 읽었을 때 — 메일 하나에 한 줄, 발송 시각 순 (zip 여러 개를 한 번에 올리면 여러 줄, 2026-12-08). 하나도 못 읽었으면 부르지 않는다 */
  onRead: (reads: StibeeReportRead[]) => void;
  /** 읽지 못한 파일이 있을 때 (이용자에게 보일 글자) — 일부만 못 읽으면 onRead 와 함께 부른다 */
  onError: (message: string) => void;
  /** '이용 방법' 버튼을 눌렀을 때 (없으면 버튼을 그리지 않는다) */
  onGuide?: () => void;
}

/**
 * 스티비 "전체 통계" zip · 압축 푼 폴더 · CSV 를 끌어다 놓거나 눌러 고르는 칸 — 뉴스레터 발송 성과 카드 안.
 * 기록 없는 달의 빈 자리와 표 아래 모두 같은 칸·같은 문구 (2026-12-08 통일).
 * zip 여러 개를 한 번에 놓거나 고르면 메일마다 따로 센다 (2026-12-08). 구독자 명단이라 이 브라우저에서 줄 수만 세고 어디에도 보내지 않는다. 폴더째 놓기는 FileDrop 이 받지 않아 먼저 가로챈다 (눌러서 고르기는 zip · CSV 만)
 */
export const StibeeReportDrop: React.FC<StibeeReportDropProps> = ({ onRead, onError, onGuide }) => {
  const [reading, setReading] = useState(false);

  // 묶음(메일 하나)마다 따로 센다 — 못 읽은 묶음은 이름과 까닭을 모아 한 번에 알리고, 읽은 것만 넘긴다
  const read = async (groups: StibeeReportGroup[]) => {
    if (!groups.length) return onError('올린 것 안에 zip 이나 CSV 가 없습니다. 스티비에서 내려받은 zip 을 올려 주세요.');
    setReading(true);
    const reads: StibeeReportRead[] = [];
    const errors: string[] = [];
    for (const g of groups) {
      try {
        reads.push({ ...countStibeeReport(await readStibeeReportFiles(g.files)), title: stibeeReportTitleOf(g.name) });
      } catch (e) {
        const msg = e instanceof Error ? e.message : '';
        const why = msg.startsWith('missing:') ? `스티비 "전체 통계" 파일이 아닙니다. 빠진 파일: ${msg.slice(8)}` : msg.startsWith('dup:') ? `메일 여러 통의 CSV 가 한 묶음에 섞여 있습니다 ("${msg.slice(4)}" 이 두 개). 메일마다 zip 이나 폴더를 따로 올려 주세요.` :'파일을 읽지 못했습니다. 스티비에서 내려받은 zip 이나 압축 푼 폴더를 올려 주세요.';
        errors.push(groups.length > 1 ? `${g.name || 'CSV'} — ${why}` : why);
      }
    }
    setReading(false);
    if (reads.length) onRead(reads.sort((x, y) => x.sent.localeCompare(y.sent)));
    if (errors.length) onError(reads.length ? `${errors.length}개는 읽지 못했습니다. ${errors.join(' / ')}` : errors.join(' / '));
  };

  return (
    <div
      className="stibee-report-drop"
      onDropCapture={(e) => {
        const folder = folderDropOf(e.dataTransfer);
        if (!folder) return;
        e.preventDefault();
        e.stopPropagation();
        void folder.then(read);
      }}
    >
      <FileDrop
        accept=".zip,.csv"
        multiple
        title="스티비 통계 파일을 끌어다 놓으세요"
        sub="zip 여러 개 · 압축 푼 폴더 · 눌러서 zip 고르기"
        hint="구독자 명단은 이 브라우저에서 세기만 하고 보내지 않습니다."
        busy={reading ? '파일 읽는 중…' : undefined}
        onFiles={(files) => void read(groupStibeeReportFiles(files))}
      />
      {/* 이용 방법 — 칸 오른쪽 위 아이콘 버튼. 칸(FileDrop) 밖 형제로 두어 눌러도 파일 고르기 창이 뜨지 않게, 마우스를 올리면 공용 툴팁(TipHost) (2026-12-08) */}
      {onGuide && (
        <Button type="button" size="sm" icon={CircleHelp} iconOnly aria-label="발송 성과 이용 방법" data-tip="발송 성과 이용 방법" className="stibee-report-guide" data-btn="newsletter-guide" onClick={onGuide} />
      )}
    </div>
  );
};
