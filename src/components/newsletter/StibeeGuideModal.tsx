import React from 'react';
import { ExternalLink } from 'lucide-react';
import { Modal } from '../common/Modal';
import { ButtonLink } from '../common/Button';
import { Notice } from '../common/Notice';
import { EXTERNAL_LINKS } from '../../utils/constants';

interface StibeeGuideModalProps {
  /** 열려 있는지 */
  open: boolean;
  /** 닫기 (바탕·닫기 버튼·Esc) */
  onClose: () => void;
}

/** 올리는 순서 — [굵은 한 줄, 설명] */
const STEPS: [string, string][] = [
  ['스티비에서 통계 파일 받기', '스티비 → 이메일 → 메일 대시보드 → 성과에서 「상세 통계 한 번에 내보내기」를 눌러 zip 을 내려받습니다.'],
  ['파일 올리기', 'zip 이나 압축 푼 폴더를 발송 성과 카드의 올리기 칸에 끌어다 놓거나, 칸을 눌러 zip 을 고릅니다. 그 달 메일들의 zip 을 여러 개 한 번에 올려도 메일마다 따로 셉니다.'],
  ['주소록 · 제목 확인 후 저장', '숫자는 파일에서 그대로 읽습니다. 파일에 없는 주소록은 발송 대상 수와 구독자 수가 가장 가까운 것으로 골라 두니 맞는지 확인하고 저장합니다.'],
  ['오픈이 늘면 다시 올리기', '오픈 · 클릭은 파일을 내려받은 날 기준이라 그 뒤에도 늘 수 있습니다. 새로 내려받아 다시 올리면 같은 주소록 · 발송 시각 기록이 새 값으로 바뀝니다.'],
  ['잘못 올렸으면 지우기', '표 줄 끝 휴지통을 누르면 지워집니다. 되돌릴 수 없고, 파일을 다시 올리면 다시 저장됩니다.'],
];

/** 표 숫자 읽는 법 — [이름, 뜻] */
const TERMS: [string, string][] = [
  ['발송 대상', '발송 성공 + 발송 실패'],
  ['오픈율', '오픈 ÷ 발송 성공 (스티비 리포트와 같은 기준)'],
  ['클릭률', '클릭 ÷ 발송 성공'],
];

/**
 * 뉴스레터 발송 성과 이용 방법 창 — 발송 성과 카드 제목 줄의 '이용 방법' 버튼으로 연다.
 * 올리는 순서 · 숫자 읽는 법 · 개인정보 안내 (올리기 · 지우기는 에디터 이상)
 */
export const StibeeGuideModal: React.FC<StibeeGuideModalProps> = ({ open, onClose }) => (
  <Modal open={open} onClose={onClose} size="lg" title="발송 성과 이용 방법" description="스티비 통계 파일을 올리면 주소록별 발송 · 오픈 · 클릭이 이 달 표에 기록됩니다. 올리기 · 지우기는 에디터 이상만 할 수 있습니다." className="stibee-guide-modal">
    <h3 className="stibee-guide-heading">올리는 순서</h3>
    <ol className="stibee-guide-steps">
      {STEPS.map(([title, desc]) => (
        <li key={title}>
          <strong>{title}</strong>
          <span>{desc}</span>
        </li>
      ))}
    </ol>
    <ButtonLink href={EXTERNAL_LINKS.stibeeEmails} size="sm" icon={ExternalLink} iconPosition="end" className="stibee-guide-link" data-btn="stibee-guide-link">
      스티비 이메일 목록 열기
    </ButtonLink>

    <h3 className="stibee-guide-heading">숫자 읽는 법</h3>
    <dl className="stibee-guide-terms">
      {TERMS.map(([term, desc]) => (
        <div key={term}>
          <dt>{term}</dt>
          <dd>{desc}</dd>
        </div>
      ))}
    </dl>

    <Notice tone="info">파일 속 구독자 명단(이메일 · 이름)은 이 브라우저에서 줄 수만 세고 어디에도 보내거나 남기지 않습니다.</Notice>
  </Modal>
);
