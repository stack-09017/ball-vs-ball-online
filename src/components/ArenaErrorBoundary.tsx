import React from 'react';
import { RotateCcw, ShieldAlert } from 'lucide-react';

interface ArenaErrorBoundaryProps {
  children: React.ReactNode;
  onReset?: () => void;
  fullScreen?: boolean;
  resetKey?: string | number;
}

interface ArenaErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ArenaErrorBoundary extends React.Component<
  ArenaErrorBoundaryProps,
  ArenaErrorBoundaryState
> {
  constructor(props: ArenaErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ArenaErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected rendering interruption.',
    };
  }

  componentDidUpdate(prevProps: Readonly<ArenaErrorBoundaryProps>): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, errorMessage: '' });
    }
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    // Preserve clean diagnostic logging in console without breaking React tree
    if (typeof console !== 'undefined' && typeof console.error === 'function') {
      console.error('[ArenaErrorBoundary]', error, info?.componentStack);
    }
  }

  private handleResetMatch = (): void => {
    this.setState({ hasError: false, errorMessage: '' });
    if (this.props.onReset) {
      try {
        this.props.onReset();
      } catch {
        if (typeof window !== 'undefined') {
          window.location.reload();
        }
      }
    } else if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  private handleHardReload = (): void => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const containerClass = this.props.fullScreen
      ? 'fixed inset-0 z-50 flex items-center justify-center bg-[#07090E] p-4 text-slate-100 select-none'
      : 'w-full min-h-[340px] flex items-center justify-center bg-[#07090E]/95 esports-cut border border-rose-500/35 p-4 text-slate-100 select-none';

    return (
      <div className={containerClass} role="alert" aria-live="assertive">
        <div className="esports-shadow-wrap w-full max-w-md">
          <div className="esports-frame esports-frame-crimson w-full">
            <div className="esports-cut esports-surface w-full p-6 text-center space-y-4">
              <div className="mx-auto esports-frame-sm esports-frame-crimson w-12 h-12">
                <div className="esports-cut-sm w-full h-full bg-rose-950/80 flex items-center justify-center text-rose-300">
                  <ShieldAlert className="w-6 h-6 shrink-0" />
                </div>
              </div>

              <div className="space-y-1.5">
                <h2 className="fighting-header font-esports text-2xl sm:text-3xl tracking-wide text-white">
                  Arena Interrupted — Reload Match
                </h2>
                <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                  The arena encountered an unexpected frame error. Reset the match cleanly to jump right back in.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1">
                <div className="esports-frame-sm esports-frame-primary w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={this.handleResetMatch}
                    className="btn-arena-primary esports-btn-sm w-full sm:w-auto min-h-[48px] px-7 py-2.5 text-xs flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap leading-none"
                  >
                    <RotateCcw className="w-3.5 h-3.5 stroke-[2.5] shrink-0 relative z-10" />
                    <span className="relative z-10">{this.props.onReset ? 'Reload Match' : 'Reload Arena'}</span>
                  </button>
                </div>

                {this.props.onReset && (
                  <div className="esports-frame-sm esports-frame-slab w-full sm:w-auto">
                    <button
                      type="button"
                      onClick={this.handleHardReload}
                      className="btn-arena-utility esports-btn-sm w-full sm:w-auto min-h-[48px] px-5 py-2.5 text-xs text-[#F8FAFC] transition cursor-pointer whitespace-nowrap leading-none"
                    >
                      Refresh App
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }
}

export default ArenaErrorBoundary;
