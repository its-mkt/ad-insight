import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Button as ItsButton } from '@its-mkt/its-ui';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** ghost: 테두리 없는 버튼 (its-ui 에 없는 모양이라 .btn-ghost 로 덧입힌다) */
  variant?: 'default' | 'primary' | 'ghost';
  size?: 'md' | 'sm';
  /** 라벨 앞 아이콘 (lucide 요소) */
  icon?: ReactNode;
}

/** its-ui Button 을 감싼 공용 버튼 (기본 type="button") */
export function Button({ variant = 'default', size = 'md', icon, className, children, ...rest }: ButtonProps) {
  const cls = [icon ? 'its-btn-icon' : '', variant === 'ghost' ? 'btn-ghost' : '', className].filter(Boolean).join(' ');
  return (
    <ItsButton
      variant={variant === 'primary' ? 'primary' : 'default'}
      size={size === 'sm' ? 'xs' : 'md'}
      className={cls || undefined}
      {...rest}
    >
      {icon}
      {icon && children != null ? <span>{children}</span> : children}
    </ItsButton>
  );
}
