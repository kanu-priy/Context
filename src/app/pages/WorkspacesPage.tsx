import React, { useMemo, useState } from 'react';
import { ArrowRight, Pin, Play, Plus, Search } from 'lucide-react';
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
  }) => {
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
            <div className="workspace-list">
              {filteredWorkspaces.map((ws) => {
                const doneCount = ws.tabs.filter((t) => t.done).length;
                const previewTabs = ws.tabs.slice(0, 5);
                const extraTabs = Math.max(0, ws.tabs.length - 5);
                const isRestoring = restoringWorkspaceId === ws.id;
                const status = ws.status ?? 'active';
                const drift = computeWorkspaceDrift(ws, liveTabs);

                return (
                  <article key={ws.id} className="workspace-card">
                    <button
                      type="button"
                      className="workspace-card-main"
                      onClick={() => setActiveWorkspaceId(ws.id)}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 6 }}>
                        {ws.isPinned && <Pin size={13} color="var(--accent)" />}
                        <h2 className="workspace-row-title" style={{ margin: 0 }}>{ws.name}</h2>
                        {status !== 'active' && (
                          <span className={`pill-status status-${status}`}>
                            {status}
                          </span>
                        )}
                        <span className="badge">
                          {doneCount > 0
                            ? `${doneCount}/${ws.tabs.length} reviewed`
                            : `${ws.tabs.length} tab${ws.tabs.length === 1 ? '' : 's'}`}
                        </span>
                        {ws.threads && ws.threads.length > 0 && (
                          <span className="badge">{ws.threads.length} threads</span>
                        )}
                        {drift.hasDrift && (
                          <span className="pill-status status-active" title="Matching tabs currently open in your browser">
                            {drift.openMatches.length > 0 ? `${drift.openMatches.length} open now` : ''}
                            {drift.openMatches.length > 0 && drift.newRelatedTabs.length > 0 ? ' · ' : ''}
                            {drift.newRelatedTabs.length > 0 ? `+${drift.newRelatedTabs.length} new match` : ''}
                          </span>
                        )}
                        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          Updated {formatRelativeTime(ws.updatedAt)}
                        </span>
                      </div>

                      {ws.contextNote ? (
                        <p className="workspace-row-note">{ws.contextNote}</p>
                      ) : ws.description ? (
                        <p className="workspace-row-note">{ws.description}</p>
                      ) : (
                        <p className="workspace-row-note" style={{ color: 'var(--text-muted)' }}>
                          No progress note recorded yet.
                        </p>
                      )}

                      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginTop: 8 }}>
                        {ws.nextStep && (
                          <span className="workspace-row-next">
                            <ArrowRight size={12} />
                            Next: {ws.nextStep}
                          </span>
                        )}

                        <div className="popup-favicon-row" style={{ margin: 0 }}>
                          {previewTabs.map((t) => (
                            <span key={t.id} className="popup-favicon-chip" style={{ width: 22, height: 22, fontSize: 10 }} title={t.title}>
                              {t.faviconUrl ? (
                                <img src={t.faviconUrl} alt="" style={{ width: 13, height: 13 }} />
                              ) : (
                                (extractDomain(t.url)[0] || '?').toUpperCase()
                              )}
                            </span>
                          ))}
                          {extraTabs > 0 && (
                            <span className="popup-favicon-chip" style={{ width: 22, height: 22, fontSize: 10 }}>
                              +{extraTabs}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>

                    <div className="workspace-card-side">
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
        saving={saving}
        onClose={() => setCreateModalOpen(false)}
        onSave={handleQuickCreate}
      />
    </div>
  );
};
