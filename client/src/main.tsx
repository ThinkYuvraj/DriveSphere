import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

interface ErrorBoundaryState {
  error: Error | null;
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-xl bg-white border border-slate-200 p-6 space-y-4">
            <h1 className="text-base font-semibold text-slate-900">
              DriveSphere could not start
            </h1>
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-3 break-words">
              {this.state.error.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const rootEl = document.getElementById('root') as HTMLElement & {
  __driveSphereRoot?: ReturnType<typeof createRoot>;
};

if (!rootEl.__driveSphereRoot) {
  rootEl.innerHTML = '';
  rootEl.__driveSphereRoot = createRoot(rootEl);
}

rootEl.__driveSphereRoot.render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>
);
