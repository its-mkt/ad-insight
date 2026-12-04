import React from 'react';
import { Muted } from './Muted';

export interface FieldProps {
  /** 입력칸 위 이름표 */
  label: string;
  /** 입력칸 아래 흐린 도움말 */
  help?: string;
  /** 입력칸 (TextInput 등) */
  children: React.ReactNode;
}

/** 이름표 + 입력칸 한 줄 — 내 계정 설정·계정 정보 수정·마스터 이전 창 (label 로 감싸 이름표를 눌러도 입력칸으로) */
export const Field: React.FC<FieldProps> = ({ label, help, children }) => (
  <label className="acct-field">
    <span className="acct-label">{label}</span>
    {children}
    {help && <Muted small>{help}</Muted>}
  </label>
);
