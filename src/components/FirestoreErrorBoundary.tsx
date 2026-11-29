import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import type { FirestoreErrorInfo } from '../firebase';

interface FirestoreErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  firestoreError: FirestoreErrorInfo | null;
}

export class FirestoreErrorBoundary extends React.Component<
  { children: React.ReactNode },
  FirestoreErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
      firestoreError: null,
    };
  }

  static getDerivedStateFromError(error: Error): FirestoreErrorBoundaryState {
    let parsed: FirestoreErrorInfo | null = null;
    try {
      const candidate = JSON.parse(error.message) as Partial<FirestoreErrorInfo>;
      if (candidate && typeof candidate.error === 'string' && candidate.operationType) {
        parsed = candidate as FirestoreErrorInfo;
      }
    } catch {
      // Non-JSON runtime error
    }
    return {
      hasError: true,
      errorMessage: parsed?.error || error.message || 'Unexpected application error.',
      firestoreError: parsed,
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Application ErrorBoundary caught error:', error, info);
  }

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const fsErr = this.state.firestoreError;
    return (
      <div className="min-h-screen bg-neutral-950 text-white flex items-center justify-center p-5">
        <div className="ios-glass-card max-w-md w-full rounded-[26px] p-6 space-y-4 border border-[#FF453A]/35">
          <div className="flex items-start gap-3">
            <div className="h-10 w-10 rounded-full bg-[#FF453A]/20 border border-[#FF453A]/40 flex items-center justify-center text-[#FF6961] shrink-0">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div className="min-w-0 space-y-1">
              <h2 className="font-display text-lg font-bold text-white">
                {fsErr ? 'Cloud Sync Notice' : 'Something went wrong'}
              </h2>
              <p className="text-xs text-white/75 leading-relaxed break-words">
                {fsErr
                  ? `Database permission or sync issue (${fsErr.operationType}${fsErr.path ? ` on ${fsErr.path}` : ''}): ${fsErr.error}`
                  : this.state.errorMessage}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() =>
                this.setState({
                  hasError: false,
                  errorMessage: '',
                  firestoreError: null,
                })
              }
              className="ios-glass-pill min-h-[40px] px-4 py-2 rounded-full text-xs font-semibold text-white cursor-pointer"
            >
              Dismiss
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="ios-primary-cta min-h-[40px] px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Reload App</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
