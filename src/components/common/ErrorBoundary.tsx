import React from 'react';
import { EmptyState } from './EmptyState';
import { Button } from './Button';

interface ErrorBoundaryProps {
  /** 이 값이 바뀌면(화면·사이트 이동) 오류 상태를 풀고 다시 그린다 */
  resetKey: string;
  /** 오류가 났을 때 큰 글자 아래에 덧붙일 설명 */
  description?: React.ReactNode;
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
}

/**
 * 화면 하나를 그리다 예외가 나도 앱 전체가 흰 화면이 되지 않게 그 자리만 안내로 바꾼다.
 * 메뉴·기간 바는 바깥에 있어 그대로 쓸 수 있고, 다른 메뉴로 옮기면(resetKey) 저절로 다시 그린다
 */
export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[ad-insight] 화면 그리기 오류:', error, info.componentStack);
  }

  componentDidUpdate(prev: ErrorBoundaryProps): void {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }

  render(): React.ReactNode {
    if (!this.state.error) return this.props.children;
    return (
      <EmptyState
        className="view-error"
        message="이 화면을 그리지 못했습니다."
        description={this.props.description ?? '다시 시도하거나 다른 메뉴로 이동해 주세요. 계속되면 마케팅팀에 알려 주세요.'}
        action={
          <Button variant="primary" onClick={() => this.setState({ error: null })}>
            다시 시도
          </Button>
        }
      />
    );
  }
}
