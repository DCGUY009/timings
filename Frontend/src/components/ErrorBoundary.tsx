import { Component, type ErrorInfo, type ReactNode } from 'react';

interface State {
  error: Error | null;
}

/**
 * Last line of defence: a rendering bug shows a friendly recovery screen
 * instead of a blank page (or the old raw red error banner).
 */
export default class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[ui] crashed:', error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="flex bg-[#0d1527] items-center justify-center min-h-screen px-6 text-center">
        <div className="max-w-md">
          <h1 className="text-xl font-bold text-white mb-2 font-sans">Something went wrong</h1>
          <p className="text-sm text-slate-400 mb-6 font-sans">
            The page hit an unexpected error. Your saved routines and history are safe.
          </p>
          <div className="flex gap-3 justify-center">
            <button
              onClick={() => window.location.reload()}
              className="bg-cyan-400 text-black font-bold text-sm px-5 py-3 rounded-xl hover:bg-white cursor-pointer"
            >
              Reload
            </button>
            <button
              onClick={() => window.location.assign('/dashboard')}
              className="px-5 py-3 rounded-xl border border-slate-600 text-sm font-semibold text-white cursor-pointer"
            >
              Go to dashboard
            </button>
          </div>
        </div>
      </div>
    );
  }
}
