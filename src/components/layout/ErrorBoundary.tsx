import {AlertTriangle, Home, RotateCw} from 'lucide-react';
import {Component, type ErrorInfo, type ReactNode} from 'react';
import {
  clearChunkReloadGuard,
  isStaleChunkError,
  tryAutoReloadForStaleChunk,
} from '../../utils/chunkRecovery';

interface ErrorBoundaryProps {
  children: ReactNode;
  fallbackTitle?: string;
  onResetRoute?: () => void;
  resetKey?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string | null;
  isChunkError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: null,
    isChunkError: false,
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const isChunkError = isStaleChunkError(error);
    return {
      hasError: true,
      isChunkError,
      errorMessage: isChunkError
        ? 'A new version of Aftloz was deployed. Reload the page to load the latest files.'
        : error.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[AFTLOZ ErrorBoundary]', error, info.componentStack);
    if (isStaleChunkError(error)) {
      tryAutoReloadForStaleChunk();
    }
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({hasError: false, errorMessage: null, isChunkError: false});
    }
  }

  private handleReload = () => {
    clearChunkReloadGuard();
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="mx-auto my-6 max-w-lg rounded-2xl border border-[#B87A70]/40 bg-white p-6 text-center shadow-xl dark:bg-[var(--aftloz-surface)]"
        >
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#B87A70]/15 text-[#B87A70]">
            <AlertTriangle className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="mt-4 font-display text-lg font-extrabold text-zinc-900 dark:text-white">
            {this.state.isChunkError
              ? 'Update available'
              : (this.props.fallbackTitle ?? 'Something went wrong')}
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
            {this.state.errorMessage ?? 'This view ran into an unexpected issue.'}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[var(--aftloz-accent)] px-4 text-xs font-extrabold text-[var(--aftloz-accent-contrast)] hover:brightness-110"
            >
              <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reload View</span>
            </button>
            {this.props.onResetRoute ? (
              <button
                type="button"
                onClick={() => {
                  this.setState({hasError: false, errorMessage: null});
                  this.props.onResetRoute?.();
                }}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-zinc-200 px-4 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                <Home className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Back to Tradez</span>
              </button>
            ) : null}
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
