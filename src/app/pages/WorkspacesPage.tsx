import React, { useMemo, useState } from 'react';
import { ArrowRight, GitMerge, Pin, Play, Plus, RotateCcw, Search, X } from 'lucide-react';
import { LiveTab, WorkspaceStatus } from '../types';
import { formatRelativeTime } from '../../utils/time';
import { extractDomain } from '../../utils/url';
import { computeWorkspaceDrift } from '../../workspace/driftDetector';
import { useContextApp } from '../hooks/useContextApp';
import { EmptyState } from '../components/EmptyState';
import { SaveWorkspaceModal } from '../components/SaveWorkspaceModal';
import { RestoreBanner } from '../components/RestoreBanner';
import { WorkspaceDetailPage } from './WorkspaceDetailPage';

type SortMode = 'recent' | 'alpha';
type StatusFilter = 'all' | WorkspaceStatus;

export const WorkspacesPage: React.FC = () => {
  const {
    store,
    liveTabs,
    saving,
    activeWorkspace,
    restoreResult,
    restoringWorkspaceId,
    setActiveWorkspaceId,
    setActiveNav,
    createWorkspace,
    parkWorkspace,
    undoPark,
    recentParkBanner,
    dismissParkBanner,
    foldDriftedTabs,
    addTabsToWorkspace,
    openResumePreflight,
    clearRestoreResult
  } = useContextApp();

  const [query, setQuery] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('recent');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [createModalOpen, setCreateModalOpen] = useState(false);

  const filteredWorkspaces = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = store.workspaces.filter((ws) => {
      if (statusFilter !== 'all' && (ws.status ?? 'active') !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        ws.name.toLowerCase().includes(q) ||
        ws.contextNote.toLowerCase().includes(q) ||
        ws.nextStep.toLowerCase().includes(q) ||
        ws.tabs.some(
          (t) => t.title.toLowerCase().includes(q) || t.url.toLowerCase().includes(q)
        )
      );
    });

    return [...list].sort((a, b) => {
      if (Boolean(a.isPinned) !== Boolean(b.isPinned)) {
        return a.isPinned ? -1 : 1;
      }
      if (sortMode === 'alpha') {
        return a.name.localeCompare(b.name);
      }
      const aActivity = Math.max(a.updatedAt, a.lastOpenedAt ?? 0);
      const bActivity = Math.max(b.updatedAt, b.lastOpenedAt ?? 0);
      return bActivity - aActivity;
    });
  }, [query, sortMode, statusFilter, store.workspaces]);

  if (activeWorkspace) {
    return (
      <WorkspaceDetailPage
        key={`${activeWorkspace.id}-${activeWorkspace.updatedAt}`}
        workspace={activeWorkspace}
      />
    );
  }

  const selectableLiveTabs = liveTabs.filter((t) => !t.isInternal);

  const handleQuickCreate = async (payload: {
    name: string;
    contextNote: string;
    nextStep: string;
    tabs: LiveTab[];
    parkAndClose?: boolean;
    existingWorkspaceId?: string;
  }) => {
    if (payload.parkAndClose) {
      const parked = await parkWorkspace({
        name: payload.name,
        contextNote: payload.contextNote,
        nextStep: payload.nextStep,
        tabs: payload.tabs,
        existingWorkspaceId: payload.existingWorkspaceId
      });
      if (parked) {
        setCreateModalOpen(false);
        setActiveWorkspaceId(parked.workspace.id);
      }
      return;
    }
    if (payload.existingWorkspaceId) {
      const ok = await addTabsToWorkspace(payload.existingWorkspaceId, payload.tabs);
      if (ok) {
        setCreateModalOpen(false);
        setActiveWorkspaceId(payload.existingWorkspaceId);
      }
      return;
    }
    const created = await createWorkspace(payload);
    if (created) {
      setCreateModalOpen(false);
      setActiveWorkspaceId(created.id);
    }
  };

  return (
    <div className="page-container">
      <header className="page-header">
        <div>
          <h1 className="page-title">My Workspaces</h1>
          <p className="page-subtitle">
            Your saved context briefs—pick up unfinished work where you stopped, not from a cold link list.
          </p>
        </div>

        <div className="header-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              if (selectableLiveTabs.length > 0) {
                setCreateModalOpen(true);
              } else {
                setActiveNav('current-tabs');
              }
            }}
          >
            <Plus size={15} />
            Create workspace
          </button>
        </div>
      </header>

      <RestoreBanner result={restoreResult} onDismiss={clearRestoreResult} />

      {recentParkBanner && recentParkBanner.status === 'committed' && (
        <div className="banner banner-info" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
          <span>
            <strong>Parked &ldquo;{recentParkBanner.workspaceName}&rdquo;</strong> · Closed {recentParkBanner.closedTabCount} saved tab(s).
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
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

      {store.workspaces.length === 0 ? (
        <EmptyState
          title="No saved workspaces yet"
          description="Pick the tabs for one unfinished task from Current Tabs, write a short note on where you left off, and save it here for later."
          action={
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setActiveNav('current-tabs')}
            >
              Browse Current Tabs
            </button>
          }
        />
      ) : (
        <>
          <div className="toolbar" style={{ flexWrap: 'wrap' }}>
            <div className="search-input-wrap">
              <Search size={15} className="search-icon" />
              <input
                type="search"
                className="input input-with-icon"
                placeholder="Search workspaces, notes, next steps, or tab URLs..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Search workspaces"
              />
            </div>

            <div className="segmented-tabs" role="group" aria-label="Filter workspaces by status">
              {(['all', 'active', 'paused', 'completed', 'archived'] as StatusFilter[]).map((st) => (
                <button
                  key={st}
                  type="button"
                  className={`seg-tab ${statusFilter === st ? 'active' : ''}`}
                  style={{ padding: '4px 10px', fontSize: 12 }}
                  onClick={() => setStatusFilter(st)}
                >
                  {st[0].toUpperCase() + st.slice(1)}
                </button>
              ))}
            </div>

            <select
              className="select"
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              aria-label="Sort workspaces"
            >
              <option value="recent">Recent activity</option>
              <option value="alpha">Alphabetical (A–Z)</option>
            </select>
          </div>

          {filteredWorkspaces.length === 0 ? (
            <EmptyState
              title="No matching workspaces"
              description={`No saved workspace matched "${query || statusFilter}". Try a different filter or clear your search.`}
              action={
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setQuery('');
                    setStatusFilter('all');
                  }}
                >
                  Clear search
                </button>
              }
            />
          ) : (
            <div className="workspace-collection">
              {filteredWorkspaces.map((ws) => {
                const doneCount = ws.tabs.filter((t) => t.done).length;
                const previewTabs = ws.tabs.slice(0, 4);
                const extraTabs = Math.max(0, ws.tabs.length - 4);
                const isRestoring = restoringWorkspaceId === ws.id;
                const status = ws.status ?? 'active';
                const drift = computeWorkspaceDrift(ws, liveTabs);

                return (
                  <article key={ws.id} className="workspace-list-row">
                    <button
                      type="button"
                      className="workspace-list-main"
                      onClick={() => setActiveWorkspaceId(ws.id)}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        {ws.isPinned && <Pin size={12} color="var(--accent)" />}
                        <span role="heading" aria-level={2} className="workspace-row-title" style={{ fontSize: 15.5 }}>{ws.name}</span>
                        <span className={`pill-status status-${status}`}>{status}</span>
                        <span className="badge">
                          {doneCount > 0
                            ? `${doneCount}/${ws.tabs.length} reviewed`
                            : `${ws.tabs.length} ref${ws.tabs.length === 1 ? '' : 's'}`}
                        </span>
                        {ws.threads && ws.threads.length > 0 && (
                          <span className="badge">{ws.threads.length} thread{ws.threads.length === 1 ? '' : 's'}</span>
                        )}
                        {drift.hasDrift && (
                          <span className="pill-status status-active" title="Matching tabs currently open in your browser">
                            {drift.openMatches.length > 0 ? `${drift.openMatches.length} open now` : ''}
                            {drift.openMatches.length > 0 && drift.newRelatedTabs.length > 0 ? ' · ' : ''}
                            {drift.newRelatedTabs.length > 0 ? `+${drift.newRelatedTabs.length} new related` : ''}
                          </span>
                        )}
                        <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                          Updated {formatRelativeTime(ws.updatedAt)}
                        </span>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginTop: 2 }}>
                        <span style={{ fontSize: 12.5, color: 'var(--text-secondary)', maxWidth: 460, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {ws.contextNote || ws.description || 'No progress note recorded yet.'}
                        </span>
                        {ws.nextStep && (
                          <span className="workspace-row-next" style={{ fontSize: 12 }}>
                            <ArrowRight size={11} />
                            Next: {ws.nextStep}
                          </span>
                        )}
                        <div className="popup-favicon-row" style={{ margin: 0 }}>
                          {previewTabs.map((t) => (
                            <span key={t.id} className="popup-favicon-chip" style={{ width: 20, height: 20, fontSize: 9.5 }} title={t.title}>
                              {t.faviconUrl ? (
                                <img src={t.faviconUrl} alt="" style={{ width: 12, height: 12 }} />
                              ) : (
                                (extractDomain(t.url)[0] || '?').toUpperCase()
                              )}
                            </span>
                          ))}
                          {extraTabs > 0 && (
                            <span className="popup-favicon-chip" style={{ width: 20, height: 20, fontSize: 9.5 }}>
                              +{extraTabs}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                      {drift.newRelatedTabs.length > 0 && (
                        <button
                          type="button"
                          className="btn btn-xs"
                          onClick={() => void foldDriftedTabs(ws.id)}
                          title={`Add ${drift.newRelatedTabs.length} newly opened related tabs into this workspace`}
                        >
                          <GitMerge size={12} />
                          Add +{drift.newRelatedTabs.length} tab{drift.newRelatedTabs.length === 1 ? '' : 's'}
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={isRestoring || ws.tabs.length === 0}
                        onClick={() => openResumePreflight(ws)}
                      >
                        <Play size={12} />
                        {isRestoring ? 'Resuming...' : 'Resume'}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      <SaveWorkspaceModal
        open={createModalOpen}
        tabs={selectableLiveTabs}
        existingWorkspaces={store.workspaces}
        aiSettings={store.settings.aiSettings}
        excludedDomains={store.settings.excludedDomains}
        saving={saving}
        onClose={() => setCreateModalOpen(false)}
        onSave={handleQuickCreate}
      />
    </div>
  );
};
