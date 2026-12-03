import React from 'react';

export interface KeyValueTableProps {
  /** 줄 목록 — [이름, 값]. 이름은 왼쪽 머리 칸(th), 값은 오른쪽 칸(td) */
  items: [React.ReactNode, React.ReactNode][];
  /** table 에 더 붙일 클래스 */
  className?: string;
}

/** 이름 · 값 두 칸 표 (연결 정보·갱신 주기 같은 설정 안내) — table.kv */
export const KeyValueTable: React.FC<KeyValueTableProps> = ({ items, className }) => (
  <table className={className ? `kv ${className}` : 'kv'}>
    <tbody>
      {items.map(([label, value], i) => (
        <tr key={i}>
          <th>{label}</th>
          <td>{value}</td>
        </tr>
      ))}
    </tbody>
  </table>
);
