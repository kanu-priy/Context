import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookmarkCheck,
  GitBranch,
  Layers,
  List,
  Network,
  Pin,
  PinOff,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  X
} from 'lucide-react';
import { SavedTab, Workspace } from '../types';
import { useContextApp } from '../hooks/useContextApp';
import { computeCheckpointDiff } from '../../workspace/checkpointDiff';
import { formatAbsoluteTime } from '../../utils/time';
import { extractDomain, normalizeUrlForComparison } from '../../utils/url';
import { TabRow } from './TabRow';

/* ============================================================================
   1. Threads Management View
   ============================================================================ */
export const WorkspaceThreadsView: React.FC<{ workspace: Workspace }> = ({ workspace }) => {
  const {
    createThread,
    moveTabThread,
    promoteThreadToWorkspace,
    openResumePreflight,
    openSavedTab,
    toggleSavedTabDone,
    removeTabFromWorkspace
  } = useContextApp();

  const [newThreadName, setNewThreadName] = useState('');
  const threads = useMemo(() => workspace.threads ?? [], [workspace.threads]);
  const unthreadedTabs = workspace.tabs.filter(
    (t) => !t.threadId || !threads.some((th) => th.id === t.threadId)
  );

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newThreadName.trim()) return;
    const ok = await createThread(workspace.id, newThreadName);
    if (ok) setNewThreadName('');
  };

  const renderTabWithThreadMove = (tab: SavedTab) => (
    <TabRow
      key={tab.id}
      title={tab.title}
      url={tab.url}
      faviconUrl={tab.faviconUrl}
      pinned={tab.pinned}
      done={Boolean(tab.done)}
      onToggleDone={() => void toggleSavedTabDone(workspace.id, tab.id)}
      actionSlot={
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {threads.length > 0 && (
            <select
              className="select"
              style={{ fontSize: 11.5, padding: '3px 6px' }}
              value={tab.threadId ?? ''}
              onChange={(e) =>
                void moveTabThread(workspace.id, tab.id, e.target.value || undefined)
              }
              aria-label={`Assign thread for ${tab.title}`}
            >
              <option value="">General</option>
              {threads.map((th) => (
                <option key={th.id} value={th.id}>
                  {th.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            className="btn btn-xs"
            onClick={() => void openSavedTab(tab)}
            title="Open tab"
          >
            Open
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-xs"
            onClick={() => void removeTabFromWorkspace(workspace.id, tab.id)}
            aria-label={`Remove ${tab.title}`}
          >
            <X size={12} />
          </button>
        </div>
      }
    />
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="surface-card" style={{ padding: 14, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <strong style={{ fontSize: 13.5 }}>Sub-Streams &amp; Threads ({threads.length})</strong>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
            Resume a single Thread independently or promote it to its own Workspace.
          </div>
        </div>
        <form onSubmit={handleCreate} style={{ display: 'flex', gap: 6 }}>
          <input
            type="text"
            className="input"
            style={{ width: 200, padding: '6px 10px', fontSize: 12.5 }}
            placeholder="New thread name..."
            value={newThreadName}
            onChange={(e) => setNewThreadName(e.target.value)}
            aria-label="New thread name"
          />
          <button type="submit" className="btn btn-sm btn-primary" disabled={!newThreadName.trim()}>
            <Plus size={13} />
            Add Thread
          </button>
        </form>
      </div>

      {threads.map((th) => {
        const thTabs = workspace.tabs.filter(
          (t) => t.threadId === th.id || th.tabIds.includes(t.id)
        );
        return (
          <div key={th.id} className="surface-card" style={{ padding: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Layers size={15} color="var(--accent)" />
                <strong style={{ fontSize: 14 }}>{th.name}</strong>
                <span className="pill">{thTabs.length} tabs</span>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-xs"
                  disabled={thTabs.length === 0}
                  onClick={() => void promoteThreadToWorkspace(workspace.id, th.id)}
                >
                  Promote to Workspace
                </button>
                <button
                  type="button"
                  className="btn btn-xs btn-primary"
                  disabled={thTabs.length === 0}
                  onClick={() => openResumePreflight(workspace, { initialThreadId: th.id })}
                >
                  <Play size={11} />
                  Resume Thread
                </button>
              </div>
            </div>
            {th.reason && (
              <p style={{ margin: '0 0 10px', fontSize: 12, color: 'var(--text-secondary)' }}>
                {th.reason}
              </p>
            )}
            {thTabs.length === 0 ? (
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                Empty thread — assign tabs using the thread dropdown or Studio view.
              </div>
            ) : (
              <div className="tab-list">{thTabs.map(renderTabWithThreadMove)}</div>
            )}
          </div>
        );
      })}

      {unthreadedTabs.length > 0 && (
        <div className="surface-card" style={{ padding: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <strong style={{ fontSize: 13.5 }}>General Tabs ({unthreadedTabs.length})</strong>
          </div>
          <div className="tab-list">{unthreadedTabs.map(renderTabWithThreadMove)}</div>
        </div>
      )}
    </div>
  );
};

/* ============================================================================
   2. Workspace Studio View (Dual-Pane Curate & Deduplicate Workbench)
   ============================================================================ */
export const WorkspaceStudioView: React.FC<{ workspace: Workspace }> = ({ workspace }) => {
  const {
    liveTabs,
    addTabsToWorkspace,
    removeTabFromWorkspace,
    deduplicateWorkspace,
    createCheckpoint
  } = useContextApp();

  const [targetThreadId, setTargetThreadId] = useState<string>('');
  const [cpLabel, setCpLabel] = useState('');

  const existingNormalized = useMemo(
    () => new Set(workspace.tabs.map((t) => normalizeUrlForComparison(t.url))),
    [workspace.tabs]
  );

  // Detect internal duplicate tabs already saved in workspace
  const internalDuplicatesCount = useMemo(() => {
    const seen = new Set<string>();
    let dups = 0;
    for (const t of workspace.tabs) {
      const k = normalizeUrlForComparison(t.url);
      if (seen.has(k)) dups += 1;
      else seen.add(k);
    }
    return dups;
  }, [workspace.tabs]);

  const availableLive = liveTabs.filter(
    (t) => !t.isRestricted && !existingNormalized.has(normalizeUrlForComparison(t.url))
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="surface-card" style={{ padding: 14, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Sparkles size={15} color="var(--accent)" />
          <span style={{ fontSize: 13 }}>
            Pull open browser tabs into Threads, remove duplicates, and snapshot cleanly.
          </span>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-sm"
            disabled={internalDuplicatesCount === 0}
            onClick={() => void deduplicateWorkspace(workspace.id)}
          >
            <Trash2 size={13} />
            Clean Duplicates ({internalDuplicatesCount})
          </button>
          <div style={{ display: 'flex', gap: 6 }}>
            <input
              type="text"
              className="input"
              style={{ width: 170, padding: '5px 8px', fontSize: 12 }}
              placeholder="Checkpoint label..."
              value={cpLabel}
              onChange={(e) => setCpLabel(e.target.value)}
            />
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() => {
                void createCheckpoint(workspace.id, cpLabel).then((ok) => {
                  if (ok) setCpLabel('');
                });
              }}
            >
              <BookmarkCheck size={13} />
              Save Checkpoint
            </button>
          </div>
        </div>
      </div>

      <div className="studio-split">
        {/* Left Pane: Live Browser Tabs Drawer */}
        <section className="surface-card" style={{ padding: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
            <strong style={{ fontSize: 13 }}>Live Browser Tabs ({availableLive.length} addable)</strong>
            {workspace.threads && workspace.threads.length > 0 && (
              <select
                className="select"
                style={{ fontSize: 11.5, padding: '3px 6px' }}
                value={targetThreadId}
                onChange={(e) => setTargetThreadId(e.target.value)}
                aria-label="Target thread for added tabs"
              >
                <option value="">Target: General</option>
                {workspace.threads.map((th) => (
                  <option key={th.id} value={th.id}>
                    Into: {th.name}
                  </option>
                ))}
              </select>
            )}
          </div>
          {availableLive.length === 0 ? (
            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', padding: 12 }}>
              All currently open web tabs are already saved inside this workspace.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 420, overflowY: 'auto' }}>
              {availableLive.map((t, idx) => (
                <div
                  key={`${t.chromeTabId ?? idx}-${t.url}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    padding: '7px 10px',
                    background: 'var(--bg-hover)',
                    borderRadius: 'var(--radius-sm)'
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: 12.5, fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {t.title}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      Window {t.windowIndex} · {extractDomain(t.url)}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-xs btn-primary"
                    onClick={() => void addTabsToWorkspace(workspace.id, [t], targetThreadId || undefined)}
                  >
                    <Plus size={12} />
                    Add
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Right Pane: Workspace Saved Curated List */}
        <section className="surface-card" style={{ padding: 14 }}>
          <strong style={{ fontSize: 13, display: 'block', marginBottom: 10 }}>
            Workspace Contents ({workspace.tabs.length} tabs)
          </strong>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 420, overflowY: 'auto' }}>
            {workspace.tabs.map((tab) => (
              <div
                key={tab.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  padding: '7px 10px',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-sm)'
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {tab.title}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    {extractDomain(tab.url)}
                    {tab.threadId &&
                      ` · ${workspace.threads?.find((th) => th.id === tab.threadId)?.name ?? ''}`}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-xs"
                  onClick={() => void removeTabFromWorkspace(workspace.id, tab.id)}
                  aria-label={`Remove ${tab.title}`}
                >
                  <X size={13} />
                </button>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};

/* ============================================================================
   3. Context Map View (DEFERRED POST-v1.0.0)
   Preserved in repository for future release; excluded from v1.0.0 navigation.
   ============================================================================ */
/** @deprecated Deferred post-v1.0.0 — not exposed in v1.0.0 release UI */
export const WorkspaceContextMapView: React.FC<{ workspace: Workspace }> = ({ workspace }) => {
  const { liveTabs, openSavedTab } = useContextApp();
  const [accessibleListMode, setAccessibleListMode] = useState(false);
  const [threadFilter, setThreadFilter] = useState<string>('all');
  const [selectedTab, setSelectedTab] = useState<SavedTab | null>(null);
  const [mapZoom, setMapZoom] = useState<number>(1);
  const [mapOffset, setMapOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const openUrls = useMemo(
    () => new Set(liveTabs.map((t) => normalizeUrlForComparison(t.url))),
    [liveTabs]
  );

  const threads = useMemo(() => workspace.threads ?? [], [workspace.threads]);
  const clusters = useMemo(() => {
    if (threads.length === 0) {
      return [{ id: 'general', name: workspace.name, tabs: workspace.tabs }];
    }
    const groups = threads.map((th) => ({
      id: th.id,
      name: th.name,
      tabs: workspace.tabs.filter((t) => t.threadId === th.id || th.tabIds.includes(t.id))
    }));
    const unthreaded = workspace.tabs.filter(
      (t) => !t.threadId || !threads.some((th) => th.id === t.threadId)
    );
    if (unthreaded.length > 0) {
      groups.push({ id: 'general', name: 'General', tabs: unthreaded });
    }
    return groups.filter((c) => (threadFilter === 'all' ? true : c.id === threadFilter));
  }, [threadFilter, threads, workspace.name, workspace.tabs]);

  if (workspace.tabs.length < 2) {
    return (
      <div className="empty-state">
        <Network size={28} color="var(--accent)" style={{ marginBottom: 10 }} />
        <h3 className="empty-state-title">Context Map needs at least 2 tabs</h3>
        <p className="empty-state-desc">
          Save multiple tabs or Threads to visualize relationships and live browser overlap.
        </p>
      </div>
    );
  }

  // Deterministic radial coordinates for Workspace Hub -> Thread Hubs -> Tab Nodes
  const width = 820;
  const height = 440;
  const centerX = width / 2;
  const rootY = clusters.length === 1 ? 330 : height / 2;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span className="pill">
            <Network size={12} />
            Context Relationship Map
          </span>
          {threads.length > 0 && (
            <select
              className="select"
              style={{ fontSize: 12, padding: '4px 8px' }}
              value={threadFilter}
              onChange={(e) => setThreadFilter(e.target.value)}
              aria-label="Filter Context Map by thread"
            >
              <option value="all">All Threads ({threads.length})</option>
              {threads.map((th) => (
                <option key={th.id} value={th.id}>
                  {th.name}
                </option>
              ))}
            </select>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {!accessibleListMode && (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <button
                type="button"
                className="btn btn-xs"
                onClick={() => setMapZoom((z) => Math.max(0.7, Number((z - 0.15).toFixed(2))))}
                aria-label="Zoom out map"
                title="Zoom out"
              >
                -
              </button>
              <span className="mono" style={{ fontSize: 11.5, minWidth: 42, textAlign: 'center' }}>
                {Math.round(mapZoom * 100)}%
              </span>
              <button
                type="button"
                className="btn btn-xs"
                onClick={() => setMapZoom((z) => Math.min(1.8, Number((z + 0.15).toFixed(2))))}
                aria-label="Zoom in map"
                title="Zoom in"
              >
                +
              </button>
              <button
                type="button"
                className="btn btn-xs"
                onClick={() => {
                  setMapZoom(1);
                  setMapOffset({ x: 0, y: 0 });
                }}
                title="Reset map zoom and pan"
              >
                Reset
              </button>
            </div>
          )}

          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setAccessibleListMode((v) => !v)}
          >
            {accessibleListMode ? <Network size={13} /> : <List size={13} />}
            {accessibleListMode ? 'Visual Graph View' : 'Accessible Tree View'}
          </button>
        </div>
      </div>

      {accessibleListMode ? (
        <div className="surface-card" style={{ padding: 16 }}>
          {clusters.map((cluster) => (
            <div key={cluster.id} style={{ marginBottom: 14 }}>
              <h3 style={{ margin: '0 0 6px', fontSize: 13.5, display: 'flex', alignItems: 'center', gap: 6 }}>
                <GitBranch size={13} color="var(--accent)" />
                {cluster.name} ({cluster.tabs.length})
              </h3>
              <ul style={{ margin: 0, paddingLeft: 20, fontSize: 12.5 }}>
                {cluster.tabs.map((tab) => {
                  const isLive = openUrls.has(normalizeUrlForComparison(tab.url));
                  return (
                    <li key={tab.id} style={{ marginBottom: 4 }}>
                      <button
                        type="button"
                        onClick={() => void openSavedTab(tab)}
                        style={{ border: 'none', background: 'transparent', padding: 0, cursor: 'pointer', color: 'var(--accent)', fontWeight: 500 }}
                      >
                        {tab.title}
                      </button>{' '}
                      <span style={{ color: 'var(--text-muted)' }}>({extractDomain(tab.url)})</span>
                      {isLive && <span className="pill-status status-active" style={{ marginLeft: 6 }}>Live Open</span>}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      ) : (
        <div className="context-map-canvas">
          <svg
            viewBox={`${(width - width / mapZoom) / 2 - mapOffset.x} ${(height - height / mapZoom) / 2 - mapOffset.y} ${width / mapZoom} ${height / mapZoom}`}
            style={{ width: '100%', height: 440, display: 'block', cursor: 'grab' }}
            role="img"
            aria-label={`Spatial map of ${workspace.name}`}
          >
            {/* Edges & Thread Cluster Rings */}
            {clusters.map((cluster, cIdx) => {
              const angle = (cIdx / Math.max(1, clusters.length)) * Math.PI * 2 - Math.PI / 2;
              const tx = clusters.length === 1 ? centerX : centerX + Math.cos(angle) * 140;
              const ty = clusters.length === 1 ? 225 : rootY + Math.sin(angle) * 105;

              return (
                <g key={cluster.id}>
                  <line
                    x1={centerX}
                    y1={rootY}
                    x2={tx}
                    y2={ty}
                    stroke="var(--accent-border)"
                    strokeWidth={2}
                    strokeDasharray="4 4"
                  />
                  {cluster.tabs.slice(0, 12).map((tab, tIdx) => {
                    const total = Math.min(cluster.tabs.length, 12);
                    const spread = (tIdx - (total - 1) / 2) * (clusters.length === 1 ? 0.56 : 0.48);
                    const tAngle = angle + spread;
                    const radius = clusters.length === 1 ? 195 + (tIdx % 2 === 0 ? 18 : -10) : 95;
                    const nx = Math.max(85, Math.min(width - 85, tx + Math.cos(tAngle) * radius));
                    const ny = Math.max(44, Math.min(height - 44, ty + Math.sin(tAngle) * radius));
                    const isLive = openUrls.has(normalizeUrlForComparison(tab.url));
                    const isSelected = selectedTab?.id === tab.id;

                    return (
                      <g
                        key={tab.id}
                        style={{ cursor: 'pointer' }}
                        onClick={() => setSelectedTab(tab)}
                      >
                        <line
                          x1={tx}
                          y1={ty}
                          x2={nx}
                          y2={ny}
                          stroke="var(--border-strong)"
                          strokeOpacity={0.5}
                          strokeWidth={1.2}
                        />
                        <circle
                          cx={nx}
                          cy={ny}
                          r={isSelected ? 11 : 8}
                          fill={isLive ? 'var(--accent)' : 'var(--bg-surface)'}
                          stroke={isSelected ? 'var(--amber)' : 'var(--accent)'}
                          strokeWidth={isSelected ? 2.5 : 1.5}
                        />
                        <text
                          x={nx}
                          y={ny - 14}
                          textAnchor="middle"
                          fontSize="10.5"
                          fill="var(--text-primary)"
                          fontWeight={isSelected ? '600' : '400'}
                        >
                          {tab.title.slice(0, 18)}
                          {tab.title.length > 18 ? '...' : ''}
                        </text>
                      </g>
                    );
                  })}

                  {/* Thread Cluster Node */}
                  <rect
                    x={tx - 58}
                    y={ty - 14}
                    width={116}
                    height={28}
                    rx={14}
                    fill="var(--bg-surface)"
                    stroke="var(--accent-border)"
                    strokeWidth={1.5}
                  />
                  <text
                    x={tx}
                    y={ty + 4}
                    textAnchor="middle"
                    fontSize="11.5"
                    fontWeight="600"
                    fill="var(--text-primary)"
                  >
                    {cluster.name.slice(0, 16)}
                  </text>
                </g>
              );
            })}

            {/* Workspace Root Node */}
            <circle cx={centerX} cy={rootY} r={22} fill="var(--accent)" />
            <text
              x={centerX}
              y={rootY + 4}
              textAnchor="middle"
              fontSize="11"
              fontWeight="700"
              fill="var(--accent-text)"
            >
              WS
            </text>
          </svg>

          {selectedTab && (
            <div
              className="surface-card"
              style={{
                position: 'absolute',
                right: 14,
                bottom: 14,
                width: 280,
                padding: 12,
                boxShadow: 'var(--shadow-modal)'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                <strong style={{ fontSize: 12.5 }}>{selectedTab.title}</strong>
                <button
                  type="button"
                  className="btn btn-ghost btn-xs"
                  onClick={() => setSelectedTab(null)}
                >
                  <X size={12} />
                </button>
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3, marginBottom: 8 }}>
                {extractDomain(selectedTab.url)}
              </div>
              <button
                type="button"
                className="btn btn-xs btn-primary"
                onClick={() => void openSavedTab(selectedTab)}
              >
                Open Tab <ArrowRight size={11} />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

/* ============================================================================
   4. Checkpoint History & Side-by-Side Diff Comparator View
   ============================================================================ */
export const WorkspaceCheckpointsDiffView: React.FC<{ workspace: Workspace }> = ({ workspace }) => {
  const { saving, createCheckpoint, restoreCheckpoint, toggleCheckpointPin } = useContextApp();
  const [cpLabel, setCpLabel] = useState('');
  const checkpoints = workspace.checkpoints ?? [];
  const [selectedCpId, setSelectedCpId] = useState<string>(checkpoints[0]?.id ?? '');

  const activeCp = checkpoints.find((c) => c.id === selectedCpId) ?? checkpoints[0];

  const diff = useMemo(() => {
    if (!activeCp) return null;
    return computeCheckpointDiff(activeCp, workspace);
  }, [activeCp, workspace]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="surface-card" style={{ padding: 14, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <strong style={{ fontSize: 13.5 }}>Workspace Checkpoints ({checkpoints.length})</strong>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
            Compare any snapshot against current workspace state or roll back safely.
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <input
            type="text"
            className="input"
            style={{ width: 200, padding: '6px 10px', fontSize: 12.5 }}
            placeholder="Checkpoint label..."
            value={cpLabel}
            onChange={(e) => setCpLabel(e.target.value)}
          />
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={saving}
            onClick={() => {
              void createCheckpoint(workspace.id, cpLabel).then((ok) => {
                if (ok) setCpLabel('');
              });
            }}
          >
            <BookmarkCheck size={13} />
            Save Checkpoint
          </button>
        </div>
      </div>

      {checkpoints.length === 0 ? (
        <div className="surface-card" style={{ padding: 20, fontSize: 13, color: 'var(--text-secondary)' }}>
          No checkpoints saved yet. Click Save Checkpoint above to capture a snapshot.
        </div>
      ) : (
        <div className="studio-split">
          {/* Left Timeline */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {checkpoints.map((cp) => {
              const selected = activeCp?.id === cp.id;
              return (
                <div
                  key={cp.id}
                  className="surface-card"
                  style={{
                    padding: 12,
                    borderColor: selected ? 'var(--accent)' : 'var(--border-subtle)',
                    background: selected ? 'var(--accent-tint)' : 'var(--bg-surface)',
                    cursor: 'pointer'
                  }}
                  onClick={() => setSelectedCpId(cp.id)}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                    <strong style={{ fontSize: 13 }}>{cp.label}</strong>
                    <div style={{ display: 'flex', gap: 4 }}>
                      <button
                        type="button"
                        className="btn btn-ghost btn-xs"
                        onClick={(e) => {
                          e.stopPropagation();
                          void toggleCheckpointPin(workspace.id, cp.id);
                        }}
                        title={cp.isPinned ? 'Unpin checkpoint' : 'Pin checkpoint'}
                      >
                        {cp.isPinned ? <PinOff size={12} /> : <Pin size={12} />}
                      </button>
                      <button
                        type="button"
                        className="btn btn-xs"
                        onClick={(e) => {
                          e.stopPropagation();
                          void restoreCheckpoint(workspace.id, cp.id);
                        }}
                      >
                        <RotateCcw size={11} />
                        Rollback
                      </button>
                    </div>
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 4 }}>
                    {formatAbsoluteTime(cp.createdAt)} · {cp.tabs.length} tabs
                    {cp.triggerReason ? ` · ${cp.triggerReason.replace('_', ' ')}` : ''}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right Side-by-Side Diff Comparator */}
          {activeCp && diff && (
            <div className="surface-card" style={{ padding: 16 }}>
              <h3 style={{ margin: '0 0 8px', fontSize: 14 }}>
                Diff: &ldquo;{activeCp.label}&rdquo; &rarr; Current State
              </h3>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
                <span className="pill-status status-active">+{diff.addedTabs.length} added</span>
                <span className="pill-status">-{diff.removedTabs.length} removed</span>
                <span className="pill">{diff.unchangedCount} unchanged</span>
                {diff.threadChangesCount > 0 && (
                  <span className="pill">{diff.threadChangesCount} thread move(s)</span>
                )}
              </div>

              {(diff.contextNoteChanged || diff.nextStepChanged) && (
                <div className="diff-grid" style={{ marginBottom: 12 }}>
                  <div className="diff-row-removed" style={{ padding: 8, borderRadius: 6, fontSize: 12 }}>
                    <strong>Then ({activeCp.label}):</strong>
                    <div>{diff.oldContextNote || '(empty brief)'}</div>
                    {diff.oldNextStep && <div style={{ marginTop: 4 }}>Next: {diff.oldNextStep}</div>}
                  </div>
                  <div className="diff-row-added" style={{ padding: 8, borderRadius: 6, fontSize: 12 }}>
                    <strong>Now:</strong>
                    <div>{diff.newContextNote || '(empty brief)'}</div>
                    {diff.newNextStep && <div style={{ marginTop: 4 }}>Next: {diff.newNextStep}</div>}
                  </div>
                </div>
              )}

              {diff.addedTabs.length === 0 && diff.removedTabs.length === 0 && !diff.contextNoteChanged && !diff.nextStepChanged ? (
                <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                  Identical to the current workspace state.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 300, overflowY: 'auto' }}>
                  {diff.addedTabs.map((t) => (
                    <div key={`add-${t.id}`} className="diff-row-added" style={{ padding: '6px 10px', borderRadius: 6, fontSize: 12 }}>
                      <strong>+ Added:</strong> {t.title} ({extractDomain(t.url)})
                    </div>
                  ))}
                  {diff.removedTabs.map((t) => (
                    <div key={`rem-${t.id}`} className="diff-row-removed" style={{ padding: '6px 10px', borderRadius: 6, fontSize: 12 }}>
                      <strong>- Removed:</strong> {t.title} ({extractDomain(t.url)})
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
