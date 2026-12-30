import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button } from './ui/controls';

interface State {
  error: Error | null;
}

/** Last line of defence: a rendering bug shows a way back instead of a blank page. */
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
      <div className="min-h-dvh flex items-center justify-center px-6">
        <div className="max-w-sm">
          <h1 className="text-2xl font-semibold mb-2">Something went wrong</h1>
          <p className="text-ink-2 leading-relaxed mb-6">This page stopped working. Your saved routines and history are safe.</p>
          <div className="flex gap-2.5">
            <Button variant="primary" onClick={() => window.location.reload()}>Reload</Button>
            <Button onClick={() => window.location.assign('/dashboard')}>Go to Home</Button>
          </div>
        </div>
      </div>
    );
  }
}
