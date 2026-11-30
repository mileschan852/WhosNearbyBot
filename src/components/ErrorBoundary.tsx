// ErrorBoundary.tsx — isolates an optional, lazily loaded module so a failure
// inside it cannot unmount the whole app.
//
// Regression: the wallet module is imported lazily ~1.8s after the grid renders.
// When that chunk threw while parsing ("Buffer is not defined"), React had no
// error boundary to catch it, so the entire tree unmounted and the user saw the
// grid flash once and then a blank page. An optional feature must never be able
// to take the app down with it.

import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
  /** Rendered instead of the children when they fail. */
  fallback?: ReactNode;
  /** Called once per failure, for logging. */
  onError?: (error: Error, info: ErrorInfo) => void;
}

interface ErrorBoundaryState {
  failed: boolean;
}

export default class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { failed: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Optional module failed to load:', error);
    this.props.onError?.(error, info);
  }

  render() {
    if (this.state.failed) return this.props.fallback ?? null;
    return this.props.children;
  }
}
