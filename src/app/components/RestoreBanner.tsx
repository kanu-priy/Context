import React from 'react';
import { AlertTriangle, CheckCircle2, Loader2, X, XCircle } from 'lucide-react';
import { RestoreResult } from '../types';

interface RestoreBannerProps {
  result: RestoreResult | null;
  onDismiss: () => void;
}

export const RestoreBanner: React.FC<RestoreBannerProps> = ({ result, onDismiss }) => {
  if (!result || result.status === 'idle') return null;

  const bannerClass =
    result.status === 'success'
      ? 'banner banner-success'
      : result.status === 'partial'
        ? 'banner banner-warning'
        : result.status === 'failed'
          ? 'banner banner-danger'
          : 'banner';

  const Icon =
    result.status === 'success'
      ? CheckCircle2
      : result.status === 'partial'
        ? AlertTriangle
        : result.status === 'failed'
          ? XCircle
          : Loader2;

  return (
    <div className={bannerClass} role="status" aria-live="polite">
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
          <Icon size={17} style={{ marginTop: 2, flexShrink: 0 }} />
          <div>
            <div style={{ fontWeight: 600 }}>{result.message}</div>
            {result.failedTabs.length > 0 && (
              <ul style={{ margin: '8px 0 0 0', paddingLeft: 18, fontSize: 12.5 }}>
                {result.failedTabs.map((ft) => (
                  <li key={ft.tabId} style={{ marginBottom: 4 }}>
                    <strong>{ft.title}</strong> ({ft.url}) — {ft.reason}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
        {result.status !== 'restoring' && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onDismiss}
            aria-label="Dismiss restoration status"
          >
            <X size={14} />
          </button>
        )}
      </div>
    </div>
  );
};
