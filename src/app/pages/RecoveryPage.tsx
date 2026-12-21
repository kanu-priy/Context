import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  Download,
  HardDrive,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload
} from 'lucide-react';
import { useContextApp } from '../hooks/useContextApp';
import { BackupHealthReport } from '../types';
import { getBackupHealthReport } from '../../storage/storageService';
import { formatAbsoluteTime, formatRelativeTime } from '../../utils/time';

export const RecoveryPage: React.FC = () => {
  const {
    store,
    storageBytes,
    storageError,
    captureLiveRecoverySnapshot,
    restoreFromRecovery,
    purgeRecovery,
    undoPark,
    exportData,
    importData,
    setActiveNav,
    setActiveWorkspaceId,
    showToast
  } = useContextApp();

  const [importError, setImportError] = useState<string | null>(null);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [undoingParkId, setUndoingParkId] = useState<string | null>(null);
  const [health, setHealth] = useState<BackupHealthReport | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    void getBackupHealthReport(store, storageError).then((report) => {
      if (!cancelled) {
        setHealth(report);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [
    store,
    storageError,
    store.workspaces.length,
    store.recoveryRecords.length,
    store.lastPortableExportAt
  ]);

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
    const res = await importData(text, importMode);
    if (!res.ok) {
      setImportError(res.error || 'Could not validate backup file.');
    }
  };

  const triggerImport = (mode: 'merge' | 'replace') => {
    setImportMode(mode);
    // Allow React state update or read mode cleanly via ref if needed; trigger click next tick
    window.setTimeout(() => {
      fileInputRef.current?.click();
    }, 0);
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

      {/* Truthful Storage & Backup Health */}
      <section style={{ marginBottom: 24 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 10 }}>
          <h2 className="section-label" style={{ margin: 0 }}>Storage &amp; Backup Health</h2>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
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
              onClick={() => triggerImport('merge')}
            >
              <Upload size={12} />
              Import (Merge)
            </button>
            <button
              type="button"
              className="btn btn-xs"
              onClick={() => triggerImport('replace')}
            >
              <Upload size={12} />
              Import (Replace w/ Safety Backup)
            </button>
          </div>
        </div>

        <div className="health-grid">
          <div className="health-cell">
            <span style={{ fontSize: 11.5, color: 'var(--text-muted)', fontWeight: 600 }}>Primary Local Store</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13.5, fontWeight: 700 }}>
              {health?.primaryStorageHealthy !== false ? (
                <ShieldCheck size={15} color="var(--accent)" />
              ) : (
                <ShieldAlert size={15} color="var(--danger)" />
              )}
              {health?.primaryStorageHealthy !== false ? 'Writable & Verified' : 'Write Warning'}
            </span>
            <span style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
              {health?.persistenceMode === 'chrome_storage_and_idb'
                ? 'Chrome extension storage'
                : 'Preview localStorage'}{' '}
              · {formattedStorage}
            </span>
          </div>

          <div className="health-cell">
            <span style={{ fontSize: 11.5, color: 'var(--text-muted)', fontWeight: 600 }}>IndexedDB Vault &amp; Quota</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13.5, fontWeight: 700 }}>
              <HardDrive size={15} color={health?.indexedDbHealthy ? 'var(--accent)' : 'var(--amber)'} />
              {health ? (health.indexedDbHealthy ? 'ContextVaultDB Active' : 'Unavailable') : 'Checking...'}
            </span>
            <span style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
              {health?.quotaEstimateBytes
                ? `${Math.round((health.quotaUsageBytes ?? 0) / 1024)} KB used of ${Math.round(health.quotaEstimateBytes / (1024 * 1024))} MB quota`
                : `${store.workspaces.length} workspace(s) · ${health?.checkpointCount ?? 0} checkpoint(s)`}
            </span>
          </div>

          <div className="health-cell">
            <span style={{ fontSize: 11.5, color: 'var(--text-muted)', fontWeight: 600 }}>Local Recovery Snapshot</span>
            <span style={{ fontSize: 13.5, fontWeight: 700 }}>
              {health?.lastLocalSnapshotAt ? formatRelativeTime(health.lastLocalSnapshotAt) : 'None yet'}
            </span>
            <span style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
              Stays on this device ({store.recoveryRecords.length} record{store.recoveryRecords.length === 1 ? '' : 's'})
            </span>
          </div>

          <div className="health-cell">
            <span style={{ fontSize: 11.5, color: 'var(--text-muted)', fontWeight: 600 }}>Portable JSON Export</span>
            <span style={{ fontSize: 13.5, fontWeight: 700, color: health?.lastPortableExportAt ? 'var(--text-primary)' : 'var(--amber)' }}>
              {health?.lastPortableExportAt ? formatRelativeTime(health.lastPortableExportAt) : 'Not exported yet'}
            </span>
            <span style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
              {health?.lastPortableExportAt
                ? formatAbsoluteTime(health.lastPortableExportAt)
                : 'Export JSON to keep an off-device copy'}
            </span>
          </div>
        </div>

        {health && health.warnings.length > 0 && (
          <div className="banner banner-warning" style={{ marginTop: 10, alignItems: 'flex-start', flexDirection: 'column', gap: 4 }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
              <AlertTriangle size={14} />
              <span>Backup &amp; Integrity Notices</span>
            </div>
            {health.warnings.map((warn) => (
              <div key={warn} style={{ fontSize: 12 }}>• {warn}</div>
            ))}
          </div>
        )}
      </section>

      {/* Section 0: Durable Park History & Undo Park */}
      {store.parkOperations.length === 0 && (
        <section style={{ marginBottom: 28 }}>
          <h2 className="section-label">Parked Tasks &amp; Undo History</h2>
          <div className="surface-card" style={{ padding: 18 }}>
            <div style={{ fontWeight: 600, marginBottom: 4 }}>No parked tasks yet</div>
            <p style={{ margin: '0 0 12px 0', fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              When you choose <strong>Park task</strong> while saving from Live Desk or Toolbar Popup, Context commits your Workspace and Checkpoint first, then closes only those saved tabs—storing a durable Undo Park record here so you can reopen them anytime.
            </p>
            <button type="button" className="btn btn-sm" onClick={() => setActiveNav('current-tabs')}>
              Go to Live Desk
            </button>
          </div>
        </section>
      )}
      {store.parkOperations.length > 0 && (
        <section style={{ marginBottom: 28 }}>
          <h2 className="section-label">Parked Tasks &amp; Undo History</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {store.parkOperations.slice(0, 8).map((op) => (
              <div key={op.id} className="recovery-card">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span className={`pill-status ${op.status === 'undone' ? 'active' : ''}`}>
                        {op.status === 'undone' ? 'undone' : 'parked'}
                      </span>
                      <strong style={{ fontSize: 13.5 }}>{op.workspaceName}</strong>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }} title={formatAbsoluteTime(op.createdAt)}>
                      Parked {formatRelativeTime(op.createdAt)} · {op.tabs.length} saved snapshot(s) · {op.closedTabCount} browser tab(s) closed
                      {op.undoResultSummary ? ` · ${op.undoResultSummary}` : ''}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    {op.status === 'committed' && (
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        disabled={undoingParkId === op.id}
                        onClick={() => {
                          setUndoingParkId(op.id);
                          void undoPark(op.id).finally(() => setUndoingParkId(null));
                        }}
                      >
                        <RotateCcw size={13} />
                        {undoingParkId === op.id ? 'Reopening...' : 'Undo Park'}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {importError && (
        <div className="banner banner-danger" role="alert">
          <span>
            <strong>Import failed:</strong> {importError}
          </span>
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
