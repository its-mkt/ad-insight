import React from 'react';
import { Button, MonthPicker as ItsMonthPicker } from '@its-mkt/its-ui';
import { monthLabel } from '../utils/format';

interface MonthPickerProps {
  /** 선택된 달 (YYYY-MM) 또는 연간 합계 (YYYY) */
  value: string;
  min: string;
  max: string;
  onChange: (month: string) => void;
}

/**
 * its-ui MonthPicker + [당월] 버튼. 연간 합계는 이 대시보드에서 'YYYY' 값으로 다루므로,
 * its-ui 의 yearTotal(선택 연도 합계)로 옮겨 그리고 고른 결과를 다시 'YYYY' 로 돌려준다
 */
export const MonthPicker: React.FC<MonthPickerProps> = ({ value, min, max, onChange }) => {
  const isYearMode = /^\d{4}$/.test(value);
  const clamp = (m: string) => (m < min ? min : m > max ? max : m);
  const monthValue = isYearMode ? clamp(`${value}-12`) : value;
  const maxLabel = monthLabel(max);

  return (
    <>
      <ItsMonthPicker
        value={monthValue}
        min={min}
        max={max}
        onChange={onChange}
        yearTotal={isYearMode}
        onSelectYearTotal={(m) => onChange(m.slice(0, 4))}
      />
      <Button
        className="mp-today"
        aria-label={`당월(${maxLabel})로 이동`}
        title={value === max ? `당월(${maxLabel}) 조회 중` : `당월(${maxLabel})로 이동`}
        disabled={value === max}
        onClick={() => onChange(max)}
      >
        당월
      </Button>
    </>
  );
};
