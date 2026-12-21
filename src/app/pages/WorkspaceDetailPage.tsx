import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookmarkCheck,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  GitMerge,
  History,
  Layers,
  Pencil,
  Pin,
  PinOff,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  X
} from 'lucide-react';
import { LiveTab, Workspace, WorkspaceStatus } from '../types';
import { formatAbsoluteTime, formatRelativeTime } from '../../utils/time';
import { computeWorkspaceDrift } from '../../workspace/driftDetector';
import { formatWorkspaceBriefMarkdown } from '../../workspace/workspaceService';
import { validateSafeUrl } from '../../utils/url';
import { useContextApp } from '../hooks/useContextApp';
import { TabRow } from '../components/TabRow';
import { RestoreBanner } from '../components/RestoreBanner';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { AddTabsModal } from '../components/AddTabsModal';
import {
  WorkspaceCheckpointsDiffView,
  WorkspaceStudioView,
  WorkspaceThreadsView
} from '../components/WorkspaceSubViews';

interface WorkspaceDetailPageProps {
  workspace: Workspace;
}

export const WorkspaceDetailPage: React.FC<WorkspaceDetailPageProps> = ({ workspace }) => {
  const {
    store,
    liveTabs,
    saving,
    restoreResult,
    restoringWorkspaceId,
    activeWorkspaceDetailTab,
    setActiveWorkspaceDetailTab,
    setActiveWorkspaceId,
    updateWorkspace,
    addTabsToWorkspace,
    removeTabFromWorkspace,
    toggleSavedTabDone,
    createCheckpoint,
    restoreCheckpoint,
    deleteWorkspace,
    foldDriftedTabs,
    recentParkBanner,
    undoPark,
    dismissParkBanner,
    openResumePreflight,
    openSavedTab,
    clearRestoreResult,
    showToast
  } = useContextApp();

  const [editingTitle, setEditingTitle] = useState(false);
  const [nameDraft, setNameDraft] = useState(workspace.name);
  const [contextNoteDraft, setContextNoteDraft] = useState(workspace.contextNote);
  const [nextStepDraft, setNextStepDraft] = useState(workspace.nextStep);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [confirmLeaveOpen, setConfirmLeaveOpen] = useState(false);
  const [addTabsOpen, setAddTabsOpen] = useState(false);
  const [checkpointLabel, setCheckpointLabel] = useState('');

  const hasUnsavedChanges =
    nameDraft.trim() !== workspace.name ||
    contextNoteDraft.trim() !== workspace.contextNote ||
    nextStepDraft.trim() !== workspace.nextStep;

  const isRestoring = restoringWorkspaceId === workspace.id;

  const orderedTabs = useMemo(
    () => [...workspace.tabs].sort((a, b) => a.position - b.position),
    [workspace.tabs]
  );

  const doneCount = useMemo(
    () => orderedTabs.filter((t) => t.done).length,
    [orderedTabs]
  );
  const remainingCount = orderedTabs.length - doneCount;
  const progressPct = orderedTabs.length > 0 ? Math.round((doneCount / orderedTabs.length) * 100) : 0;

  const existingUrls = useMemo(
    () => new Set(workspace.tabs.map((t) => t.url)),
    [workspace.tabs]
  );

  const liveDrift = useMemo(
    () => computeWorkspaceDrift(workspace, liveTabs),
    [liveTabs, workspace]
  );
  const liveOverlapCount = liveDrift.openMatches.length;

  const handleSaveChanges = async () => {
    if (!nameDraft.trim()) return;
    const ok = await updateWorkspace(workspace.id, {
      name: nameDraft.trim(),
      contextNote: contextNoteDraft,
      nextStep: nextStepDraft
    });
    if (ok) {
      setEditingTitle(false);
    }
  };

  const handleBack = () => {
    if (hasUnsavedChanges) {
      setConfirmLeaveOpen(true);
      return;
    }
    clearRestoreResult();
    setActiveWorkspaceId(null);
  };

  const handleDeleteClick = () => {
    if (store.settings.confirmBeforeDelete) {
      setConfirmDeleteOpen(true);
    } else {
      void deleteWorkspace(workspace.id);
    }
  };

  const handleAddTabs = async (tabs: LiveTab[]) => {
    await addTabsToWorkspace(workspace.id, tabs);
  };

  const handleCopyBrief = async () => {
    const md = formatWorkspaceBriefMarkdown(workspace);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(md);
        showToast('Copied Markdown brief to clipboard');
      } else {
        showToast('Clipboard unavailable in this environment');
      }
    } catch {
      showToast('Could not access clipboard — check browser permissions');
    }
  };

  const activeRestoreBanner =
    restoreResult && restoreResult.workspaceId === workspace.id ? restoreResult : null;

  const effectiveDetailTab = activeWorkspaceDetailTab === 'map' ? 'overview' : activeWorkspaceDetailTab;

  return (
    <div className="page-container">
      <div style={{ marginBottom: 14, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <button type="button" className="btn btn-ghost btn-sm" onClick={handleBack} style={{ paddingLeft: 4 }}>
          <ArrowLeft size={14} />
          All workspaces
        </button>

        <div className="detail-tabs" role="tablist" aria-label="Workspace sections">
          {(
            [
              { id: 'overview', label: 'Overview', icon: null },
              { id: 'threads', label: `Threads (${workspace.threads?.length ?? 0})`, icon: <Layers size={13} /> },
              { id: 'studio', label: 'Studio', icon: <Sparkles size={13} /> },
              { id: 'checkpoints', label: `Checkpoints (${workspace.checkpoints?.length ?? 0})`, icon: <History size={13} /> }
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={effectiveDetailTab === tab.id}
              className={`detail-tab ${effectiveDetailTab === tab.id ? 'active' : ''}`}
              onClick={() => setActiveWorkspaceDetailTab(tab.id)}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          ))}
        </div>
      </div>

      <header className="page-header">
        <div style={{ flex: 1, minWidth: 0 }}>
          {editingTitle ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, maxWidth: 480 }}>
              <input
                type="text"
                className="input"
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && nameDraft.trim() && !saving) {
                    e.preventDefault();
                    void handleSaveChanges();
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    setNameDraft(workspace.name);
                    setEditingTitle(false);
                  }
                }}
                aria-label="Workspace name"
                autoFocus
              />
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={!nameDraft.trim() || saving}
                onClick={() => void handleSaveChanges()}
              >
                <Check size={14} />
                Save
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setNameDraft(workspace.name);
                  setEditingTitle(false);
                }}
              >
                <X size={14} />
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <h1 className="page-title">{workspace.name}</h1>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setEditingTitle(true)}
                aria-label="Rename workspace"
                title="Rename workspace"
              >
                <Pencil size={13} />
              </button>
              <select
                className="select"
                style={{ fontSize: 11.5, padding: '3px 8px' }}
                value={workspace.status ?? 'active'}
                onChange={(e) =>
                  void updateWorkspace(workspace.id, { status: e.target.value as WorkspaceStatus })
                }
                aria-label="Workspace status"
              >
                <option value="active">Active</option>
                <option value="paused">Paused</option>
                <option value="completed">Completed</option>
                <option value="archived">Archived</option>
              </select>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => void updateWorkspace(workspace.id, { isPinned: !workspace.isPinned })}
                title={workspace.isPinned ? 'Unpin workspace' : 'Pin workspace'}
                aria-label={workspace.isPinned ? 'Unpin workspace' : 'Pin workspace'}
              >
                {workspace.isPinned ? <PinOff size={13} /> : <Pin size={13} />}
              </button>
            </div>
          )}

          <div className="meta-strip" style={{ marginTop: 6 }}>
            <span title={formatAbsoluteTime(workspace.updatedAt)}>
              Last saved {formatRelativeTime(workspace.updatedAt)}
            </span>
            <span>·</span>
            <span title={formatAbsoluteTime(workspace.lastOpenedAt)}>
              Last opened {formatRelativeTime(workspace.lastOpenedAt)}
            </span>
            <span>·</span>
            <span>{orderedTabs.length} saved tab{orderedTabs.length === 1 ? '' : 's'}</span>
            {liveOverlapCount > 0 && (
              <>
                <span>·</span>
                <span className="pill-status status-active">{liveOverlapCount} open right now</span>
              </>
            )}
          </div>
        </div>

        <div className="header-actions" style={{ alignItems: 'center' }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void handleCopyBrief()}
            title="Copy workspace brief and links as Markdown"
          >
            <Copy size={14} />
            Copy brief
          </button>
          <button
            type="button"
            className="btn btn-danger btn-sm"
            onClick={handleDeleteClick}
            title="Delete workspace"
          >
            <Trash2 size={14} />
            Delete
          </button>

          {doneCount > 0 && remainingCount > 0 ? (
            <>
              <button
                type="button"
                className="btn btn-sm"
                disabled={isRestoring}
                onClick={() => openResumePreflight(workspace, { onlyRemaining: false })}
                title="Preview and reopen all saved tabs including reviewed ones"
              >
                Open all ({orderedTabs.length})
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={isRestoring}
                onClick={() => openResumePreflight(workspace, { onlyRemaining: true })}
              >
                <Play size={14} />
                {isRestoring ? 'Resuming...' : `Resume remaining (${remainingCount})`}
              </button>
            </>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              disabled={isRestoring || orderedTabs.length === 0}
              onClick={() => openResumePreflight(workspace)}
            >
              <Play size={14} />
              {isRestoring ? 'Resuming...' : 'Resume workspace'}
            </button>
          )}
        </div>
      </header>

      <RestoreBanner result={activeRestoreBanner} onDismiss={clearRestoreResult} />

      {recentParkBanner && (
        <div className="banner banner-info" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
          <span>
            <strong>Parked &ldquo;{recentParkBanner.workspaceName}&rdquo;</strong> · Closed {recentParkBanner.closedTabCount} saved tab(s).
          </span>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() => void undoPark(recentParkBanner.id)}
            >
              <RotateCcw size={13} />
              Undo Park
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={dismissParkBanner}
              aria-label="Dismiss Park notice"
            >
              <X size={13} />
            </button>
          </div>
        </div>
      )}

      {effectiveDetailTab === 'threads' && <WorkspaceThreadsView workspace={workspace} />}
      {effectiveDetailTab === 'studio' && <WorkspaceStudioView workspace={workspace} />}
      {effectiveDetailTab === 'checkpoints' && <WorkspaceCheckpointsDiffView workspace={workspace} />}

      {effectiveDetailTab === 'overview' && (
        <>
          {liveDrift.newRelatedTabs.length === 0 && (
            <div
              className="banner"
              style={{ marginBottom: 14, padding: '8px 12px', fontSize: 12.5, color: 'var(--text-secondary)' }}
            >
              <span>
                <strong>Up to date:</strong> No new related tabs open across your Chrome windows.
              </span>
            </div>
          )}
          {liveDrift.newRelatedTabs.length > 0 && (
            <div className="banner banner-info" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
              <span>
                <strong>New related tabs open:</strong> {liveDrift.newRelatedTabs.length} new open tab(s) match this workspace across your Chrome windows.
              </span>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => void foldDriftedTabs(workspace.id)}
              >
                <GitMerge size={13} />
                Add +{liveDrift.newRelatedTabs.length} related tab{liveDrift.newRelatedTabs.length === 1 ? '' : 's'}
              </button>
            </div>
          )}

          <div style={{ marginBottom: 20 }}>
            <section className="brief-panel" aria-label="Workspace context notes">
              <div className="brief-grid">
                <div className="brief-field-card">
                  <div className="brief-field-header">
                    <span className="brief-icon-dot" aria-hidden="true">
                      <CheckCircle2 size={13} />
                    </span>
                    <label htmlFor="detail-context-note" className="brief-field-label">
                      Where I left off
                    </label>
                  </div>
                  <textarea
                    id="detail-context-note"
                    className="brief-textarea"
                    placeholder="Write what you finished or discovered so you do not have to re-read every tab..."
                    value={contextNoteDraft}
                    onChange={(e) => setContextNoteDraft(e.target.value)}
                  />
                </div>

                <div className="brief-field-card">
                  <div className="brief-field-header">
                    <span className="brief-icon-dot" aria-hidden="true">
                      <ArrowRight size={13} />
                    </span>
                    <label htmlFor="detail-next-step" className="brief-field-label">
                      Next step
                    </label>
                  </div>
                  <textarea
                    id="detail-next-step"
                    className="brief-textarea"
                    placeholder="Write the single next action to take when you resume..."
                    value={nextStepDraft}
                    onChange={(e) => setNextStepDraft(e.target.value)}
                  />
                </div>
              </div>

              <div className="brief-footer">
                <div style={{ fontSize: 12.5, color: hasUnsavedChanges ? 'var(--warning-text)' : 'var(--text-muted)' }}>
                  {hasUnsavedChanges
                    ? 'You have unsaved note edits.'
                    : 'Notes are saved locally on this device.'}
                </div>

                <div style={{ display: 'flex', gap: 8 }}>
                  {hasUnsavedChanges && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => {
                        setNameDraft(workspace.name);
                        setContextNoteDraft(workspace.contextNote);
                        setNextStepDraft(workspace.nextStep);
                      }}
                    >
                      Discard edits
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={!hasUnsavedChanges || saving || !nameDraft.trim()}
                    onClick={() => void handleSaveChanges()}
                  >
                    {saving ? 'Saving...' : 'Save notes'}
                  </button>
                </div>
              </div>
            </section>
          </div>

          <section aria-label="Saved tabs">
            <div className="window-header" style={{ marginBottom: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <h2 className="section-label" style={{ margin: 0 }}>
                  Saved tabs ({orderedTabs.length})
                  {workspace.threads && workspace.threads.length > 0
                    ? ` · ${workspace.threads.length} thread${workspace.threads.length === 1 ? '' : 's'}`
                    : ''}
                </h2>
                {orderedTabs.length > 0 && (
                  <div className="progress-inline" title="Mark tabs reviewed as you finish them so you can resume only what remains.">
                    <div className="progress-track">
                      <div className="progress-fill" style={{ width: `${progressPct}%` }} />
                    </div>
                    <span className="progress-text">
                      {doneCount}/{orderedTabs.length} reviewed
                    </span>
                  </div>
                )}
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setAddTabsOpen(true)}
              >
                <Plus size={13} />
                Add open tabs
              </button>
            </div>

            {orderedTabs.length === 0 ? (
              <div className="empty-state">
                <h3 className="empty-state-title">No tabs in this workspace</h3>
                <p className="empty-state-desc">
                  Add open tabs from your browser to restore them together later.
                </p>
                <button type="button" className="btn" onClick={() => setAddTabsOpen(true)}>
                  Add open tabs
                </button>
              </div>
            ) : workspace.threads && workspace.threads.length > 1 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                {workspace.threads.map((thread) => {
                  const threadTabs = orderedTabs.filter(
                    (t) => t.threadId === thread.id || thread.tabIds.includes(t.id)
                  );
                  if (threadTabs.length === 0) return null;
                  return (
                    <div key={thread.id} className="surface" style={{ padding: 14 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <Layers size={14} color="var(--accent)" />
                          <strong style={{ fontSize: 13.5 }}>{thread.name}</strong>
                          <span className="badge">{threadTabs.length} tabs</span>
                        </div>
                        <button
                          type="button"
                          className="btn btn-xs"
                          onClick={() => openResumePreflight(workspace, { initialThreadId: thread.id })}
                        >
                          <Play size={11} />
                          Resume thread
                        </button>
                      </div>
                      {thread.reason && (
                        <p style={{ margin: '0 0 10px', fontSize: 12.5, color: 'var(--text-secondary)' }}>
                          {thread.reason}
                        </p>
                      )}
                      <div className="tab-list">
                        {threadTabs.map((tab) => {
                          const urlCheck = validateSafeUrl(tab.url);
                          return (
                            <TabRow
                              key={tab.id}
                              title={tab.title}
                              url={tab.url}
                              faviconUrl={tab.faviconUrl}
                              pinned={tab.pinned}
                              done={Boolean(tab.done)}
                              onToggleDone={() => void toggleSavedTabDone(workspace.id, tab.id)}
                              isInvalidUrl={!urlCheck.valid}
                              actionSlot={
                                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                                  <button
                                    type="button"
                                    className="btn btn-ghost btn-sm"
                                    disabled={!urlCheck.valid}
                                    onClick={() => void openSavedTab(tab)}
                                    title={urlCheck.valid ? 'Open this tab' : urlCheck.reason}
                                    aria-label={`Open ${tab.title}`}
                                  >
                                    <ExternalLink size={13} />
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-ghost btn-sm"
                                    onClick={() => void removeTabFromWorkspace(workspace.id, tab.id)}
                                    title="Remove tab from workspace"
                                    aria-label={`Remove ${tab.title}`}
                                  >
                                    <X size={13} />
                                  </button>
                                </div>
                              }
                            />
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="tab-list">
                {orderedTabs.map((tab) => {
                  const urlCheck = validateSafeUrl(tab.url);
                  return (
                    <TabRow
                      key={tab.id}
                      title={tab.title}
                      url={tab.url}
                      faviconUrl={tab.faviconUrl}
                      pinned={tab.pinned}
                      done={Boolean(tab.done)}
                      onToggleDone={() => void toggleSavedTabDone(workspace.id, tab.id)}
                      isInvalidUrl={!urlCheck.valid}
                      actionSlot={
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            disabled={!urlCheck.valid}
                            onClick={() => void openSavedTab(tab)}
                            title={urlCheck.valid ? 'Open this tab' : urlCheck.reason}
                            aria-label={`Open ${tab.title}`}
                          >
                            <ExternalLink size={13} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => void removeTabFromWorkspace(workspace.id, tab.id)}
                            title="Remove tab from workspace"
                            aria-label={`Remove ${tab.title}`}
                          >
                            <X size={13} />
                          </button>
                        </div>
                      }
                    />
                  );
                })}
              </div>
            )}
          </section>

          <section style={{ marginTop: 28 }} aria-label="Workspace checkpoints">
            <div className="window-header" style={{ marginBottom: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <History size={14} color="var(--accent)" />
                <h2 className="section-label" style={{ margin: 0 }}>
                  Checkpoints ({workspace.checkpoints?.length ?? 0})
                </h2>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <input
                  type="text"
                  className="input"
                  style={{ width: 210, padding: '5px 10px', fontSize: 12.5 }}
                  placeholder="Checkpoint label (optional)"
                  value={checkpointLabel}
                  onChange={(e) => setCheckpointLabel(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={saving}
                  onClick={async () => {
                    const ok = await createCheckpoint(workspace.id, checkpointLabel);
                    if (ok) setCheckpointLabel('');
                  }}
                >
                  <BookmarkCheck size={13} />
                  Save checkpoint
                </button>
              </div>
            </div>

            {!workspace.checkpoints || workspace.checkpoints.length === 0 ? (
              <div className="surface" style={{ padding: 14, fontSize: 13, color: 'var(--text-secondary)' }}>
                No historical checkpoints saved yet. Click <strong>Save checkpoint</strong> before making major changes to keep a point-in-time snapshot.
              </div>
            ) : (
              <div className="tab-list">
                {workspace.checkpoints.slice(0, 5).map((cp) => (
                  <div key={cp.id} className="tab-row">
                    <div className="tab-meta">
                      <div className="tab-title">{cp.label}</div>
                      <div className="tab-domain">
                        {formatAbsoluteTime(cp.createdAt)} · {cp.tabs.length} tabs
                        {cp.nextStep ? ` · Next: ${cp.nextStep}` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => void restoreCheckpoint(workspace.id, cp.id)}
                    >
                      <RotateCcw size={12} />
                      Restore
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      <AddTabsModal
        open={addTabsOpen}
        workspaceName={workspace.name}
        liveTabs={liveTabs}
        existingUrls={existingUrls}
        onClose={() => setAddTabsOpen(false)}
        onAdd={handleAddTabs}
      />

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Delete workspace?"
        description={`"${workspace.name}" and its ${orderedTabs.length} saved tab(s) and context notes will be moved to Recovery for 30 days. Any tabs currently open in Chrome will stay open.`}
        confirmLabel="Delete workspace"
        onConfirm={() => {
          setConfirmDeleteOpen(false);
          void deleteWorkspace(workspace.id);
        }}
        onCancel={() => setConfirmDeleteOpen(false)}
      />

      <ConfirmDialog
        open={confirmLeaveOpen}
        title="Discard unsaved note changes?"
        description="You edited your context notes or workspace name without saving. Leaving now will discard those edits."
        confirmLabel="Discard & leave"
        onConfirm={() => {
          setConfirmLeaveOpen(false);
          clearRestoreResult();
          setActiveWorkspaceId(null);
        }}
        onCancel={() => setConfirmLeaveOpen(false)}
      />
    </div>
  );
};
