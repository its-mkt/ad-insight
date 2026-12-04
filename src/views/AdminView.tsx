import React, { useState } from 'react';
import type { DashboardData, QuoteRawRow } from '../types/dashboard';
import { ViewHeader } from '../components/common/ViewHeader';
import { QuotesRawAdminTable, type QuoteChannel } from '../components/admin/QuotesRawAdminTable';
import { TabBar, TabButton } from '../components/common/TabButton';
import { quoteDetailsPending } from '../utils/quoteStats';
import { getCfg } from '../lib/webApp';
import { useAuth } from '../context/AuthContext';
import { currentAccessToken, postMemberAction } from '../lib/access';
import { quoteKey } from '../utils/format';
import { setUnsavedEdits } from '../utils/monthRollover';
import type { DayRange } from '../utils/dayRange';
import { showToast } from '../components/common/Toast';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { View } from '../components/common/View';
import { Notice } from '../components/common/Notice';

/** 카테고리 저장 실패 → 알림 문구 */
const saveErrorText = (error?: string): string =>
  error === 'forbidden'
    ? '카테고리를 저장할 권한이 없습니다. 마스터·에디터 등급만 저장할 수 있습니다.'
    : error === 'network'
      ? '네트워크 문제로 저장하지 못했습니다. 잠시 뒤 다시 시도해 주세요.'
      : '카테고리를 저장하지 못했습니다. 잠시 뒤 다시 시도해 주세요.';

const CHANNEL_OPTIONS: { value: QuoteChannel; label: string }[] = [
  { value: 'live', label: '견적문의' },
  { value: 'phone', label: '전화문의' },
];

/** 표에 올릴 행 — 사이트·기간 구분 없이 원장 전체를 올린다 (보는 범위는 상단 기간 바·표 필터로 고른다) */
const toAdminRows = (raw: QuoteRawRow[], sites: QuoteRawRow[]): QuoteRawRow[] => [
  ...raw,
  ...sites,
];

interface AdminViewProps {
  data: DashboardData;
  /** 실데이터를 받는 중 (화면은 저장해 둔 이전 데이터로 먼저 그린다) */
  isSyncing?: boolean;
  /** 상단 기간 바에서 고른 달 (YYYY-MM) */
  selectedMonth: string;
  /** 상단 기간 바의 전체 기간 */
  allPeriod?: boolean;
  /** 상단 기간 바의 연도 합계 */
  yearTotal?: boolean;
  /** 상단 기간 바의 일·기간 선택 */
  dayRange?: DayRange | null;
  onUpdateQuotesRaw?: (newQuotes: QuoteRawRow[]) => void;
  onUpdateQuotesSites?: (newQuotes: QuoteRawRow[]) => void;
  /** 저장 후 서버에서 다시 계산한 데이터를 받아 온다 */
  onReload?: () => void;
}

export const AdminView: React.FC<AdminViewProps> = ({ data, isSyncing = false, selectedMonth, allPeriod, yearTotal, dayRange, onUpdateQuotesRaw, onUpdateQuotesSites, onReload }) => {
  const [localQuotes, setLocalQuotes] = useState<QuoteRawRow[]>(() =>
    toAdminRows(data.quotesRaw || [], data.quotesSites || [])
  );
  const [isDirty, setIsDirty] = useState<boolean>(false);
  const [channel, setChannel] = useState<QuoteChannel>('live');
  // 수동 변경된 행(quoteKey) → 새 카테고리 추적 (저장 시 Apps Script로 전송)
  const [pendingOverrides, setPendingOverrides] = useState<Map<string, string>>(new Map());
  // 저장 전 변경의 원래 값 (quoteKey → 처음 바꾸기 전 카테고리) — 표에 '이전: ○○' 흔적으로 보여 준다
  const [originals, setOriginals] = useState<Map<string, string>>(new Map());
  const { user, can } = useAuth();
  // 카테고리 수동 지정은 아이티켓 웹앱(postMemberAction)의 manual_categories 에 저장된다 — 온코어 견적은 'oncore:번호' 로 쌓이기만 하고
  // 온코어 통계는 온코어 웹앱이 자기 시트로 계산하므로 반영되지 않는다(11-19 저장 3건이 그 상태). 온코어 웹앱으로 보내도록 고치기 전까지 보기만 한다
  const categoryStore = (data.site || 'itket') === 'itket';
  const canEditCategory = can('categories') && categoryStore;

  // 수정을 시작하기 전 전체 원장 — 되돌리기 때 이 상태로 돌린다
  const baseQuotes = React.useRef<QuoteRawRow[]>(data.quotesRaw || []);
  const baseSites = React.useRef<QuoteRawRow[]>(data.quotesSites || []);

  // 저장해 둔 이전 데이터로 먼저 그린 뒤 실데이터가 오면 바꿔 끼운다 (수정 중이면 그대로 둔다).
  // 빈 원장도 그대로 따른다 — 사이트를 바꾸면 비운 뒤 다시 받으므로, 받는 동안 이전 사이트 견적이 남지 않게
  React.useEffect(() => {
    if (!isDirty) {
      baseQuotes.current = data.quotesRaw || [];
      baseSites.current = data.quotesSites || [];
      setLocalQuotes(toAdminRows(data.quotesRaw || [], data.quotesSites || []));
    }
  }, [data.quotesRaw, data.quotesSites, isDirty]);

  // 저장 전 수정이 있으면 달이 바뀌어도 자동 새로고침하지 않는다
  React.useEffect(() => {
    setUnsavedEdits(isDirty);
    return () => setUnsavedEdits(false);
  }, [isDirty]);

  const [saving, setSaving] = useState(false);
  const [resetAsk, setResetAsk] = useState(false);

  // 개별 행 카테고리 수동 지정 변경 — 변경된 행을 pendingOverrides에 기록
  const handleUpdateQuoteCategory = (idOrIndex: string | number, newCategory: string) => {
    let changedSno: string | undefined;
    let changedId: string | undefined;
    let changedIsSite = false;
    let prevCategory = '';
    const updated = localQuotes.map((q, idx) => {
      const match = typeof idOrIndex === 'string' ? q.id === idOrIndex : idx === idOrIndex;
      if (match) {
        changedSno = q.sno != null && q.sno !== '' ? quoteKey(q) : '';
        changedId = q.id;
        changedIsSite = !!q.site;
        prevCategory = q.category;
        return { ...q, category: newCategory };
      }
      return q;
    });
    setLocalQuotes(updated);
    setIsDirty(true);
    if (changedSno) {
      const sno = changedSno;
      const original = originals.has(sno) ? originals.get(sno)! : prevCategory;
      // 원래 값으로 되돌리면 저장할 변경에서 뺀다
      if (newCategory === original) {
        setPendingOverrides((prev) => {
          const next = new Map(prev);
          next.delete(sno);
          return next;
        });
        setOriginals((prev) => {
          const next = new Map(prev);
          next.delete(sno);
          return next;
        });
      } else {
        setPendingOverrides((prev) => new Map(prev).set(sno, newCategory));
        setOriginals((prev) => (prev.has(sno) ? prev : new Map(prev).set(sno, original)));
      }
    }
    // 화면에는 10월 이후만 보이지만 앱 전체 원장은 지난달까지 들고 있다 — 바뀐 한 건만 갈아 끼운다
    if (changedId) {
      const withChange = (rows: QuoteRawRow[]) => rows.map((q) => (q.id === changedId ? { ...q, category: newCategory } : q));
      if (changedIsSite) onUpdateQuotesSites?.(withChange(data.quotesSites || []));
      else onUpdateQuotesRaw?.(withChange(data.quotesRaw));
    }
  };

  // Apps Script manual_categories 시트에 오버라이드 저장 → 서버가 바로 quotes_monthly 재산출 (실패하면 다음 정기 수집 때)
  const handleSaveOverrides = async () => {
    if (pendingOverrides.size === 0) {
      showToast('저장할 변경사항이 없습니다.', 'warn');
      return;
    }
    setSaving(true);

    const { key } = getCfg('itket');
    const overrides = Array.from(pendingOverrides.entries()).map(([sno, category]) => ({ sno, category }));
    try {
      // 웹앱이 관리자 로그인 토큰을 확인한 뒤에만 저장한다 (키는 화면 코드에 있어 누구나 볼 수 있다)
      const json = await postMemberAction<{ success?: boolean; recalculated?: boolean }>({
        key,
        access_token: await currentAccessToken(),
        action: 'saveManualCategories',
        overrides,
        by: user?.name || user?.email || '', // 흔적 줄에 보일 이름 (예전 기록의 아이디·이메일은 화면에서 이름으로 바꿔 보여 준다)
      });
      if (json.success) {
        // recalculated 가 없으면 아직 이전 버전 웹앱이다 — 정기 수집 때 반영된다
        if (json.recalculated === true) {
          showToast(`카테고리 ${overrides.length}건을 저장하고 통계에 반영했습니다.`);
        } else if (json.recalculated === false) {
          showToast(`카테고리 ${overrides.length}건을 저장했지만 통계 반영은 실패했습니다. 다음 동기화(최대 1시간) 때 반영됩니다.`, 'warn');
        } else {
          showToast(`카테고리 ${overrides.length}건을 저장했습니다. 다음 동기화(최대 1시간) 때 통계에 반영됩니다.`);
        }
        // 저장한 행은 '수동 지정' 흔적으로 바로 바꿔 보여 준다 (다음 동기화 전에도)
        const at = new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' }).slice(0, 19);
        const by = user?.email || user?.name || undefined;
        const withMark = (rows: QuoteRawRow[]) =>
          rows.map((q) => {
            const cat = pendingOverrides.get(quoteKey(q));
            return cat ? { ...q, manual: { category: cat, at, ...(by ? { by } : {}) } } : q;
          });
        setLocalQuotes(withMark);
        // 앱 원장에도 흔적을 넣는다 — 저장 직후 표를 원장에서 다시 그릴 때 흔적이 사라지지 않게
        onUpdateQuotesRaw?.(withMark(data.quotesRaw));
        if (data.quotesSites?.length) onUpdateQuotesSites?.(withMark(data.quotesSites));
        setPendingOverrides(new Map());
        setOriginals(new Map());
        setIsDirty(false);
        if (json.recalculated === true) onReload?.();
      } else {
        showToast(saveErrorText(json.error), 'error');
      }
    } catch {
      showToast(saveErrorText('network'), 'error');
    }
    setSaving(false);
  };

  // 변경사항 되돌리기 (최초 로드 상태로 리셋)
  const handleResetChanges = () => setResetAsk(true);
  const resetChanges = () => {
    const original = baseQuotes.current;
    const count = pendingOverrides.size;
    setLocalQuotes(toAdminRows(original, baseSites.current));
    setIsDirty(false);
    setPendingOverrides(new Map());
    setOriginals(new Map());
    if (onUpdateQuotesRaw) onUpdateQuotesRaw(original);
    if (onUpdateQuotesSites) onUpdateQuotesSites(baseSites.current);
    showToast(count ? `저장하지 않은 변경 ${count}건을 되돌렸습니다.` : '변경사항을 되돌렸습니다.');
  };

  // 로그인한 관리자에게만 그려진다 (App 에서 막는다)
  return (
    <View name="admin" title="견적 원본 관리" className="admin-view">
      <ViewHeader
        title="견적 원본 관리"
        description="견적 접수 원본 리스트(Google 시트) 및 표준 카테고리 수동 지정 · 데이터 저장 관리"
        status="live"
      />

      {/* 아래 카드 전체(제목·열·필터)가 바뀌는 전환 — 보는 대상이 바뀌므로 탭 (2026-12-04 탭·구간 선택 기준), 카드 밖 머리말 아래 */}
      <TabBar className="admin-channel" id="admin-channel-tabs" role="group" aria-label="문의 종류">
        {CHANNEL_OPTIONS.map((o) => (
          <TabButton key={o.value} className="btn-quote-channel" data-btn={`quote-channel-${o.value}`} active={channel === o.value} label={o.label} onClick={() => setChannel(o.value)} />
        ))}
      </TabBar>

      {!categoryStore && can('categories') && (
        <Notice tone="info">이 사이트의 카테고리 수동 지정은 아직 저장할 곳이 없어 보기만 할 수 있습니다.</Notice>
      )}

      {/* 견적 원본 스프레드시트 관리 테이블 */}
      <div className="admin-body">
        <QuotesRawAdminTable
          quotes={localQuotes}
          channel={channel}
          selectedMonth={selectedMonth}
          allPeriod={allPeriod}
          yearTotal={yearTotal}
          dayRange={dayRange}
          phoneQuotes={data.quotesPhone || []}
          originals={originals}
          loading={isSyncing}
          detailsPending={quoteDetailsPending(data, isSyncing)}
          // 표준 카테고리 수정은 권한 있는 등급만 (전체는 보기만 — lib/permissions 의 categories)
          onUpdateQuoteCategory={canEditCategory ? handleUpdateQuoteCategory : undefined}
          changedCount={pendingOverrides.size}
          onSave={canEditCategory ? handleSaveOverrides : undefined}
          onReset={canEditCategory ? handleResetChanges : undefined}
          saving={saving}
        />
      </div>
      <ConfirmDialog
        open={resetAsk}
        onOpenChange={setResetAsk}
        title="저장하지 않은 변경을 되돌릴까요?"
        description={`저장하지 않은 카테고리 수동 변경 ${pendingOverrides.size}건이 처음 불러온 값으로 돌아갑니다. 되돌린 뒤에는 다시 고쳐야 합니다.`}
        confirmLabel="되돌리기"
        danger
        onConfirm={resetChanges}
      />
    </View>
  );
};
