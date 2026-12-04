import { useState } from 'react';

/**
 * 저장·요청 버튼의 상태 — 누르는 중(busy)과 마지막 결과(result·error).
 * run(fn): 결과를 지우고 busy 를 켠 뒤 fn 을 기다려 결과를 둔다 (실패해도 busy 는 꺼진다).
 * fail(msg): 보내기 전 확인에서 걸렸을 때 오류만 띄운다. reset(): 결과를 지운다 (입력을 고치면 오류를 지울 때)
 */
export function useSubmit<R extends { error?: string } = { error?: string }>() {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<R | null>(null);
  const run = async (fn: () => Promise<R>): Promise<R> => {
    setResult(null);
    setBusy(true);
    try {
      const r = await fn();
      setResult(r);
      return r;
    } finally {
      setBusy(false);
    }
  };
  return {
    busy,
    result,
    /** 마지막 오류 글자 (없으면 '') */
    error: result?.error || '',
    run,
    fail: (error: string) => setResult({ error } as R),
    reset: () => setResult(null),
  };
}
