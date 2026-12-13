import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'An unexpected application error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#02040A] dc-ambient-glow dc-grid-bg text-slate-100 flex items-center justify-center p-6">
          <div className="dc-glass-elevated dc-neon-border max-w-lg w-full rounded-2xl p-8 text-center relative overflow-hidden">
            <div className="dc-neon-line absolute inset-x-0 top-0" aria-hidden="true" />
            <div className="w-12 h-12 rounded-xl bg-red-500/15 border border-red-400/40 shadow-[0_0_20px_-6px_rgba(248,113,113,0.5)] text-red-300 flex items-center justify-center mx-auto mb-4">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h2 className="text-xl font-semibold text-white mb-2">Session Interrupted</h2>
            <p className="text-sm text-slate-400 mb-6 break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg dc-btn-primary text-white text-sm font-semibold"
            >
              <RotateCcw className="w-4 h-4" />
              Reload Application
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
