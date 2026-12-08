import React, { useEffect, useState } from 'react';
import { Modal } from '../common/Modal';
import { Button } from '../common/Button';
import { TextInput } from '../common/TextInput';
import { Dropdown } from '../common/Dropdown';
import { Field } from '../common/Field';
import { KeyValueTable } from '../common/KeyValueTable';
import { Muted } from '../common/Muted';
import { GateError } from '../Layout/LoginForm';
import { useSubmit } from '../../hooks/useSubmit';
import { fmt, mLabel } from '../../utils/format';
import { sortedCounts } from '../../utils/stibeeReport';
import type { StibeeReportRead } from './StibeeReportDrop';

/** 저장할 값 — 파일에서 센 숫자 + 고른 주소록·제목 */
export interface StibeeUploadRow extends Omit<StibeeReportRead, 'title'> {
  listId: string;
  listName: string;
  subject: string;
}

interface StibeeUploadModalProps {
  /** 파일에서 읽은 값 — 메일 하나에 한 줄 (zip 여러 개면 여러 줄, 2026-12-08). 비면 창을 닫는다 */
  reads: StibeeReportRead[];
  /** 고를 수 있는 주소록 [ID, 이름] */
  lists: [string, string][];
  /** 처음 골라 둘 주소록 (발송 대상 수와 구독 중 수가 가장 가까운 것) */
  suggestListOf: (read: StibeeReportRead) => string;
  /** 처음 채울 제목 (같은 달에 적은 제목, 없으면 파일 이름에서 짐작) */
  defaultSubjectOf: (read: StibeeReportRead) => string;
  /** 이미 기록이 있는 주소록 ID (같은 발송 시각) — 고르면 덮어쓴다고 알린다 */
  recordedListIdsOf: (read: StibeeReportRead) => string[];
  /** 한 줄 저장 — 서버 오류 코드를 { error } 로 돌려준다 (알림·다시 받기는 onSaved 에서 한 번에) */
  onSave: (row: StibeeUploadRow) => Promise<{ error?: string }>;
  /** 저장된 줄들 (중간에 실패해도 그 전까지 저장된 줄은 알린다) */
  onSaved: (rows: StibeeUploadRow[]) => void;
  /** 닫기 (취소·저장 모두) */
  onClose: () => void;
}

const ERROR_TEXT: Record<string, string> = {
  forbidden: '에디터 이상만 올릴 수 있습니다.',
  bad_sent: '파일에서 발송 시각을 찾지 못했습니다.',
  bad_subject: '제목을 적어 주세요.',
  bad_list: '주소록을 골라 주세요.',
  bad_number: '파일 숫자를 읽지 못했습니다.',
  bad_range: '파일 숫자가 맞지 않습니다 (오픈·클릭이 발송 성공보다 큼).',
  bad_detail: '링크별 클릭이나 발송 실패 이유를 읽지 못했습니다.',
  busy: '다른 사람이 저장하는 중입니다. 잠시 뒤 다시 저장해 주세요.',
  network: '저장하지 못했습니다. 잠시 뒤 다시 시도해 주세요.',
};

/** 창 안의 한 줄 — 파일 값 + 고른 주소록·제목 */
interface Item {
  read: StibeeReportRead;
  listId: string;
  subject: string;
}

/** 발송 시각 글자 — "2026.11.27 10:00 (11월)" */
const sentText = (sent: string) => (sent ? `${sent.replace(/-/g, '.')} (${mLabel(sent.slice(0, 7))})` : '–');

/**
 * 스티비 통계 파일을 올린 뒤 뜨는 확인 창 — 숫자는 파일에서 센 값(읽기 전용), 파일에 없는 주소록·제목만 고른다.
 * 같은 주소록 + 발송 시각 줄이 있으면 덮어쓴다 (다시 올리기 = 고치기).
 * zip 여러 개를 한 번에 올리면 메일마다 주소록·제목을 고르고 저장 한 번으로 차례대로 저장한다 (2026-12-08)
 */
export const StibeeUploadModal: React.FC<StibeeUploadModalProps> = ({ reads, lists, suggestListOf, defaultSubjectOf, recordedListIdsOf, onSave, onSaved, onClose }) => {
  const [items, setItems] = useState<Item[]>([]);
  const { busy, error, run, fail, reset } = useSubmit();

  // 열 때마다 줄마다 추천 주소록·제목으로 채운다
  useEffect(() => {
    setItems(reads.map((read) => ({ read, listId: suggestListOf(read), subject: defaultSubjectOf(read) })));
    reset();
  }, [reads]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!reads.length || !items.length) return null;
  const many = items.length > 1;
  const nameOf = (id: string) => lists.find(([v]) => v === id)?.[1] ?? '';
  const patch = (i: number, p: Partial<Item>) => setItems((prev) => prev.map((it, j) => (j === i ? { ...it, ...p } : it)));
  const failTextOf = (r: StibeeReportRead) => sortedCounts(r.failReasons).map(([k, c]) => `${k} ${fmt(c)}`).join(' · ');
  const helpOf = (it: Item) =>
    recordedListIdsOf(it.read).includes(it.listId)
      ? '이 주소록의 같은 발송 기록이 있어 새 값으로 바꿉니다.'
      : many ? undefined : '파일에 주소록이 없어 고릅니다. 발송 대상 수와 구독자 수가 가장 가까운 주소록을 골라 두었습니다.';

  const save = async () => {
    const at = (i: number) => (many ? `${i + 1}번째 메일: ` : '');
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it.read.sent) return fail(at(i) + ERROR_TEXT.bad_sent);
      if (!it.listId) return fail(at(i) + ERROR_TEXT.bad_list);
      if (!it.subject.trim()) return fail(at(i) + ERROR_TEXT.bad_subject);
      // 한 번에 올린 것 안에서 같은 주소록 + 발송 시각이 겹치면 뒤 것이 앞 것을 덮어쓰므로 막는다
      if (items.some((o, j) => j < i && o.listId === it.listId && o.read.sent === it.read.sent)) return fail(`${at(i)}같은 주소록 · 발송 시각의 파일이 두 번 들어 있습니다.`);
    }
    const saved: StibeeUploadRow[] = [];
    // 서버는 한 번에 한 줄 — 시트에 줄이 겹쳐 쓰이지 않게 차례대로 보낸다
    const res = await run(async () => {
      for (let i = 0; i < items.length; i++) {
        const { read, listId, subject } = items[i];
        const { title: _title, ...counts } = read;
        const row = { ...counts, listId, listName: nameOf(listId), subject: subject.trim() };
        const r = await onSave(row);
        if (r.error) return { error: at(i) + (ERROR_TEXT[r.error] || ERROR_TEXT.network) };
        saved.push(row);
      }
      return {};
    });
    if (saved.length) onSaved(saved);
    if (!res.error) return onClose();
    // 저장된 줄은 빼고 남은 줄만 다시 보여 준다
    setItems((prev) => prev.slice(saved.length));
  };

  return (
    <Modal open onClose={() => !busy && onClose()} labelledBy="stibee-upload-title" className={`acct-modal stibee-upload-modal${many ? ' is-many' : ''}`} dismissible={!busy}>
      <h2 id="stibee-upload-title">발송 성과 올리기{many ? ` (${items.length}통)` : ''}</h2>
      <form
        className="gate-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) void save();
        }}
      >
        {items.map((it, i) => {
          const r = it.read;
          const fields = (
            <>
              <Field label="주소록" help={helpOf(it)}>
                <Dropdown aria-label={many ? `${i + 1}번째 메일 주소록 선택` : '주소록 선택'} value={it.listId} placeholder="주소록 선택" options={lists.map(([id, name]) => ({ value: id, label: name }))} onChange={(v) => patch(i, { listId: v })} />
              </Field>
              <Field label="제목">
                <TextInput className="gate-input" aria-label={many ? `${i + 1}번째 메일 제목` : undefined} value={it.subject} maxLength={200} onChange={(e) => patch(i, { subject: e.target.value })} />
              </Field>
            </>
          );
          // 여러 통이면 메일마다 한 줄 요약 + 주소록·제목, 한 통이면 숫자를 모두 보여 준다
          return many ? (
            <fieldset key={`${r.sent}-${i}`} className="stibee-upload-item">
              <legend>
                {i + 1}. {sentText(r.sent)}
              </legend>
              <Muted small as="p">
                대상 {fmt(r.requested)}건 · 오픈 {fmt(r.opens)}명 · 클릭 {fmt(r.clicks)}명 · 수신거부 {fmt(r.unsubscribed)}명
              </Muted>
              {fields}
            </fieldset>
          ) : (
            <React.Fragment key={`${r.sent}-${i}`}>
              <KeyValueTable
                className="stibee-upload-counts"
                items={[
                  ['발송 시각', sentText(r.sent)],
                  ['발송 대상', `${fmt(r.requested)}건 (성공 ${fmt(r.delivered)} · 실패 ${fmt(r.requested - r.delivered)})`],
                  ['오픈 · 클릭', `${fmt(r.opens)}명 · ${fmt(r.clicks)}명`],
                  ['수신거부', `${fmt(r.unsubscribed)}명`],
                  ['실패 이유', failTextOf(r) || '–'],
                  ['링크별 클릭', r.links.length ? `${fmt(r.links.length)}개 링크` : '파일에 없음'],
                ]}
              />
              {fields}
            </React.Fragment>
          );
        })}
        {error && <GateError message={error} />}
        <div className="member-edit-actions">
          <Button type="button" onClick={onClose} disabled={busy} data-btn="stibee-upload-cancel">
            취소
          </Button>
          <Button type="submit" variant="primary" disabled={busy} data-btn="stibee-upload-save">
            {busy ? '저장 중...' : many ? `${items.length}통 저장` : '저장'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
