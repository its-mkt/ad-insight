import { FolderOpen, Search, ShoppingBag } from 'lucide-react';
import { CategoryFilter, type CategoryFilterModel } from '../../components/common/CategoryFilter';
import { Muted } from '../../components/common/Muted';
import { monthLabel } from '../utils/format';
import { Button as ItsButton, TextInput } from '@its-mkt/its-ui';
import { Button } from './Button';
import { Card } from './Card';
import { Dropdown } from './Dropdown';

interface PageSearchCardProps {
  inputQ: string;
  pageM: string;
  validMonths: string[];
  topPages: string[];
  topGoods: ReadonlyArray<readonly [string, string]>;
  /** 카테고리를 골랐을 때 보여 줄 카테고리 목록 페이지 [카테고리 코드, 이름] */
  topCategories: ReadonlyArray<readonly [string, string]>;
  /** 빠른 검색 1차·2차 카테고리 필터 */
  catFilter: CategoryFilterModel;
  onInputChange: (val: string) => void;
  onSubmit: (q: string, m: string) => void;
  onSelectQuickTag: (q: string) => void;
  onChangeMonth: (m: string) => void;
}

export function PageSearchCard({
  inputQ,
  pageM,
  validMonths,
  topPages,
  topGoods,
  topCategories,
  catFilter,
  onInputChange,
  onSubmit,
  onSelectQuickTag,
  onChangeMonth,
}: PageSearchCardProps) {
  return (
    <Card
      className="card-page-search"
      id="sectionPageSearch"
      labelledBy="headingPageSearch"
    >
      <div className="card-top-bar">
        <h2 id="headingPageSearch">
          <span>
            페이지 분석{' '}
            <span className="sub-title">
              특정 페이지·상품 하나의 조회·유입·전환을 따로 봅니다
            </span>
          </span>
        </h2>
      </div>

      <form
        className="sbox"
        id="pgForm"
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit(inputQ, pageM);
        }}
      >
        <div className="search-wrap">
          <TextInput
            id="pgQ"
            value={inputQ}
            onChange={(e) => onInputChange(e.target.value)}
            placeholder="경로·주소 일부·상품번호  예) /dbk/dbk_estimate_form.php · goodsNo=11166 · /huawei/"
            aria-label="페이지 검색어"
            list="pgList"
            autoComplete="off"
          />
          {inputQ && (
            <ItsButton
              size="xs"
              iconOnly
              icon="close"
              className="btn-clear"
              aria-label="검색어 지우기"
              title="검색어 지우기"
              onClick={() => onInputChange('')}
            />
          )}
        </div>
        <datalist id="pgList">
          {topPages.map((p) => (
            <option key={p} value={p} />
          ))}
        </datalist>
        <Dropdown
          className="search-month-select"
          ariaLabel="분석 월"
          value={pageM}
          options={validMonths.map((k) => ({ value: k, label: monthLabel(k) }))}
          onChange={onChangeMonth}
        />
        <Button
          type="submit"
          variant="primary"
          className="btn-search"
          icon={<Search size={14} aria-hidden="true" />}
        >
          조회
        </Button>
      </form>

      <div className="quick-filter">
        <span className="quick-filter-label">빠른 검색</span>
        <CategoryFilter filter={catFilter} />
      </div>

      <div className="chips">
        {!topPages.length && !topCategories.length && !topGoods.length && (
          <Muted small>이 카테고리는 이번 달 조회 기록이 있는 상품·카테고리 페이지가 없습니다.</Muted>
        )}
        {topCategories.map(([id, t]) => (
          <ItsButton key={id} size="xs" title={t} className="chip-category" icon={FolderOpen} onClick={() => onSelectQuickTag(`cateCd=${id}`)}>
            {t}
          </ItsButton>
        ))}
        {topPages.map((p) => (
          <ItsButton key={p} size="xs" title={p} onClick={() => onSelectQuickTag(p)}>
            {p}
          </ItsButton>
        ))}
        {topGoods.map(([id, t]) => (
          <ItsButton key={id} size="xs" title={t} className="chip-goods" icon={ShoppingBag} onClick={() => onSelectQuickTag(`goodsNo=${id}`)}>
            {t}
          </ItsButton>
        ))}
      </div>

      <p className="hint">
        검색어가 <b>들어 있는 모든 주소</b>(쿼리 포함)를 합쳐 봅니다. 예:{' '}
        <code>goodsNo=11166</code> 은 그 상품 상세 페이지,{' '}
        <code>/huawei/</code> 는 화웨이 하위 페이지 전체. 결과는 수집기가 직접 GA4에서 가져와 몇 분간 캐시합니다(조회가 몰리면 잠시 쉴 수 있음).
      </p>
    </Card>
  );
}
