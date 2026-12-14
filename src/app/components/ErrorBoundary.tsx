import React from 'react';
import { exportStoreToJson, loadStore } from '../../storage/storageService';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

interface ErrorBoundaryProps {
  children: React.ReactNode;
  surfaceName?: string;
}

/**
 * Fault-isolation boundary preventing blank-screen UI crashes while preserving
 * emergency JSON backup export directly from local extension storage.
 */
export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error instanceof Error ? error.message : 'Unexpected interface error.'
    };
  }

  componentDidCatch(error: unknown) {
    // Log error type locally without dumping private tab URLs into console telemetry
    if (error instanceof Error) {
      console.error(`[Context ErrorBoundary:${this.props.surfaceName ?? 'app'}]`, error.name);
    }
  }

  private handleEmergencyExport = async () => {
    try {
      const store = await loadStore();
      const json = exportStoreToJson(store);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `context-emergency-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      // Handled gracefully if storage itself is unavailable
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <main className="onboarding-wrap" role="alert">
        <div className="onboarding-card">
          <h1 className="page-title" style={{ marginBottom: 8 }}>
            Something interrupted this view
          </h1>
          <p className="page-subtitle" style={{ marginBottom: 14, lineHeight: 1.55 }}>
            Your saved workspaces and checkpoints remain safe in local extension storage.
          </p>
          <div
            className="banner banner-warning"
            style={{ marginBottom: 18, fontSize: 12.5, wordBreak: 'break-word' }}
          >
            {this.state.errorMessage || 'An unexpected rendering issue occurred.'}
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => this.setState({ hasError: false, errorMessage: '' })}
            >
              Recover view
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => void this.handleEmergencyExport()}
            >
              Export Emergency Backup JSON
            </button>
          </div>
        </div>
      </main>
    );
  }
}
