import React, { useState } from 'react';
import { ConfirmDialog } from '../common/ConfirmDialog';

/**
 * 저장하지 않은 내용이 있을 때만 "저장하지 않고 닫을까요?" 를 묻는다.
 * guard(실행할 일) 로 감싸 부르고, dialog 는 창 안에 그린다
 */
export function useDiscardGuard(dirty: boolean): { guard: (action: () => void) => void; dialog: React.ReactNode } {
  const [pending, setPending] = useState<(() => void) | null>(null);
  return {
    guard: (action) => (dirty ? setPending(() => action) : action()),
    dialog: (
      <ConfirmDialog
        open={!!pending}
        onOpenChange={(open) => !open && setPending(null)}
        title="저장하지 않고 닫을까요?"
        description="쓰던 글이나 고른 상태는 저장되지 않습니다."
        confirmLabel="저장하지 않고 닫기"
        cancelLabel="계속 쓰기"
        onConfirm={() => pending?.()}
      />
    ),
  };
}
