import { useEffect, useState } from 'react';

/**
 * 화면 탭을 주소 ?tab= 에 남긴다 — 뒤로 가기로 돌아와도 보던 탭이 열린다 (고객 설문·종합 요약).
 * 첫 탭(ids[0])이 기본이고 주소에는 ?tab= 을 남기지 않는다. 모르는 값이면 첫 탭. 기간 매개변수 등 다른 값은 그대로 둔다
 * @param ids 탭 이름들 — 컴포넌트 밖에 둔 고정 배열
 */
export function useUrlTab<T extends string>(ids: readonly T[]): [T, (next: T) => void] {
  const read = (): T => ids.find((id) => id === new URLSearchParams(window.location.search).get('tab')) ?? ids[0];
  const [tab, setTab] = useState<T>(read);
  // 뒤로·앞으로 가기로 주소의 탭이 바뀌면 따라간다
  useEffect(() => {
    const onPopState = () => setTab(read());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [ids]); // eslint-disable-line react-hooks/exhaustive-deps
  const goTab = (next: T) => {
    if (next === tab) return;
    const q = new URLSearchParams(window.location.search);
    if (next === ids[0]) q.delete('tab');
    else q.set('tab', next);
    const qs = q.toString();
    window.history.pushState(null, '', window.location.pathname + (qs ? `?${qs}` : ''));
    setTab(next);
  };
  return [tab, goTab];
}
