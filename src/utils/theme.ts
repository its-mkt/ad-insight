import { readString, writeString } from './storage';

/** 테마를 바꾸고 다음 방문을 위해 저장한다 */
export function applyTheme(dark: boolean): void {
  const theme = dark ? 'dark' : 'light';
  document.documentElement.dataset.theme = theme;
  writeString('theme', theme);
}

/** 테마 고르기 — light·dark 는 저장해 고정, system 은 'system' 을 저장하고 시스템 설정(다크 모드 여부)을 따른다 */
export type ThemeMode = 'light' | 'dark' | 'system';

/** 지금 고른 테마 — 저장한 값이 없으면 light (2026-12-09, 예전 기본값은 system). index.html 의 첫 그리기 스크립트와 같은 규칙 */
export function getThemeMode(): ThemeMode {
  const t = readString('theme');
  if (t === 'light' || t === 'dark' || t === 'system') return t;
  return 'light';
}

/** 테마를 고르고, 그 결과 다크 모드인지 돌려준다 */
export function applyThemeMode(mode: ThemeMode): boolean {
  if (mode !== 'system') {
    applyTheme(mode === 'dark');
    return mode === 'dark';
  }
  delete document.documentElement.dataset.theme;
  writeString('theme', 'system');
  return systemPrefersDark();
}

/** 시스템(운영체제) 설정이 다크 모드인지 */
export const systemPrefersDark = (): boolean => window.matchMedia('(prefers-color-scheme:dark)').matches;
