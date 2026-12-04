import { useEffect } from 'react';

/**
 * 말줄임(…)으로 잘린 표 칸에 마우스를 올리면 전체 글자를 title 로 보여 준다 — App 에서 한 번만 부른다.
 * 화면이 직접 단 title(TextTd 등)은 건드리지 않고, 폭이 넓어져 더는 잘리지 않으면 붙였던 title 을 뗀다
 */
export function useCellOverflowTitle(): void {
  useEffect(() => {
    const onOver = (e: MouseEvent) => {
      const td = (e.target as Element | null)?.closest?.('td');
      if (!(td instanceof HTMLTableCellElement)) return;
      const auto = td.dataset.autoTitle === '1';
      if (td.hasAttribute('title') && !auto) return;
      if (td.scrollWidth > td.clientWidth + 1) {
        const text = (td.textContent || '').trim();
        if (text) {
          td.title = text;
          td.dataset.autoTitle = '1';
        }
      } else if (auto) {
        td.removeAttribute('title');
        delete td.dataset.autoTitle;
      }
    };
    document.addEventListener('mouseover', onOver);
    return () => document.removeEventListener('mouseover', onOver);
  }, []);
}
