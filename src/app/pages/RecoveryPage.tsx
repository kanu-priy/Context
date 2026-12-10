import React, { useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Clock,
  Download,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload
} from 'lucide-react';
import { useContextApp } from '../hooks/useContextApp';
import { formatAbsoluteTime, formatRelativeTime } from '../../utils/time';

export const RecoveryPage: React.FC = () => {
  const {
    store,
    storageBytes,
    captureLiveRecoverySnapshot,
    restoreFromRecovery,
    purgeRecovery,
    exportData,
    importData,
    setActiveNav,
    setActiveWorkspaceId,
    showToast
  } = useContextApp();

  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const deletedWorkspaces = store.recoveryRecords.filter((r) => r.recordType === 'deleted_workspace');
  const snapshots = store.recoveryRecords.filter((r) => r.recordType !== 'deleted_workspace');

  const handleExport = () => {
    const json = exportData();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `context-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported portable JSON backup');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportError(null);
    const text = await file.text();
    const res = await importData(text, 'merge');
    if (!res.ok) {
      setImportError(res.error || 'Could not validate backup file.');
    }
  };

  const formattedStorage =
    storageBytes !== null ? `${(storageBytes / 1024).toFixed(1)} KB` : 'Unavailable';

  return (
    <div className="page-container">
      <header className="page-header">
        <div>
          <h1 className="page-title">Recovery &amp; Backup Center</h1>
          <p className="page-subtitle">
            Restore soft-deleted workspaces, recover unexpected crash snapshots, and manage portable backups.
          </p>
        </div>
        <div className="header-actions">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void captureLiveRecoverySnapshot()}
          >
            <Camera size={14} />
            Snapshot Live Session
          </button>
          <button type="button" className="btn btn-sm btn-primary" onClick={handleExport}>
            <Download size={14} />
            Export Backup
          </button>
        </div>
      </header>

      <div className="banner banner-info" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <ShieldCheck size={16} color="var(--accent)" />
          <span>
            <strong>Local Vault Healthy:</strong> {store.workspaces.length} active workspace(s) ·{' '}
            {store.recoveryRecords.length} recovery record(s) · {formattedStorage} cached
          </span>
        </span>
        <div style={{ display: 'flex', gap: 8 }}>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={(e) => void handleImportFile(e)}
            style={{ display: 'none' }}
          />
          <button
            type="button"
            className="btn btn-xs"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={12} />
            Import JSON Backup
          </button>
        </div>
      </div>

      {importError && (
        <div className="banner banner-danger" role="alert">
          <strong>Import failed:</strong> {importError}
        </div>
      )}

      {/* Section 1: 30-Day Soft-Deleted Workspaces */}
      <section style={{ marginBottom: 28 }}>
        <h2 className="section-label">Recently Deleted Workspaces (30-Day Undo)</h2>
        {deletedWorkspaces.length === 0 ? (
          <div className="surface-card" style={{ padding: 18, fontSize: 13, color: 'var(--text-secondary)' }}>
            No deleted workspaces waiting in the undo bin.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {deletedWorkspaces.map((rec) => (
              <div key={rec.id} className="recovery-card">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 14 }}>{rec.label}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)' }} title={formatAbsoluteTime(rec.createdAt)}>
                      Deleted {formatRelativeTime(rec.createdAt)} · {rec.tabCount} tabs preserved
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      onClick={() => {
                        void restoreFromRecovery(rec.id).then((ws) => {
                          if (ws) {
                            setActiveNav('workspaces');
                            setActiveWorkspaceId(ws.id);
                          }
                        });
                      }}
                    >
                      <RotateCcw size={13} />
                      Recover Workspace
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
                      onClick={() => void purgeRecovery(rec.id)}
                      aria-label={`Permanently delete ${rec.label}`}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Section 2: Rolling Crash Guard & Pre-Restore Snapshots */}
      <section style={{ marginBottom: 28 }}>
        <h2 className="section-label">Crash Guard &amp; Pre-Restore Safety Snapshots</h2>
        {snapshots.length === 0 ? (
          <div className="surface-card" style={{ padding: 18, fontSize: 13, color: 'var(--text-secondary)' }}>
            No safety snapshots recorded yet. Rolling backups capture automatically while browsing or before restoring.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {snapshots.map((rec) => (
              <div key={rec.id} className="recovery-card">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span className="pill-status">{rec.recordType.replace(/_/g, ' ')}</span>
                      <strong style={{ fontSize: 13.5 }}>{rec.label}</strong>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
                      {formatAbsoluteTime(rec.createdAt)} · {rec.tabCount} tabs
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    {(rec.workspace || (rec.liveTabsSnapshot && rec.liveTabsSnapshot.length > 0)) && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => {
                          void restoreFromRecovery(rec.id).then((ws) => {
                            if (ws) {
                              setActiveNav('workspaces');
                              setActiveWorkspaceId(ws.id);
                            }
                          });
                        }}
                      >
                        <RotateCcw size={13} />
                        Restore as Workspace
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => void purgeRecovery(rec.id)}
                      aria-label={`Dismiss ${rec.label}`}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Section 3: Recent Restore & Workspace Activity Log */}
      <section>
        <h2 className="section-label">Recent Activity &amp; Restore History</h2>
        {store.activityEvents.length === 0 ? (
          <div className="surface-card" style={{ padding: 18, fontSize: 13, color: 'var(--text-secondary)' }}>
            Workspace saves, checkpoints, and restores will appear here.
          </div>
        ) : (
          <div className="surface-card" style={{ padding: '6px 14px' }}>
            {store.activityEvents.slice(0, 15).map((evt) => (
              <div
                key={evt.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  padding: '9px 0',
                  borderBottom: '1px solid var(--border-subtle)',
                  fontSize: 12.5
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <CheckCircle2 size={13} color="var(--accent)" />
                  <span>{evt.summary}</span>
                </span>
                <span style={{ color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                  <Clock size={11} />
                  {formatRelativeTime(evt.timestamp)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
