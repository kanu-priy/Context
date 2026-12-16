import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Chrome,
  EyeOff,
  FolderPlus,
  Layers,
  Lock,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldOff,
  Sparkles,
  Unlock,
  X
} from 'lucide-react';
import { AutoGroup, LiveTab } from '../types';
import { getTabSelectionKey } from '../../grouping/similarity';
import {
  buildDeterministicUnsortedClusters,
  suggestUnsortedClusters,
  UnsortedClusterSuggestion
} from '../../ai/aiService';
import { buildDeterministicCaptureDraft } from '../../workspace/workspaceService';
import { extractDomain } from '../../utils/url';
import { useContextApp } from '../hooks/useContextApp';
import { TabRow } from '../components/TabRow';
import { AutoGroupCard } from '../components/AutoGroupCard';
import { SaveWorkspaceModal } from '../components/SaveWorkspaceModal';
import { EmptyState } from '../components/EmptyState';

type TabViewMode = 'groups' | 'windows' | 'unsorted';

export const CurrentTabsPage: React.FC = () => {
  const {
    store,
    liveTabs,
    grouping,
    selectedTabKeys,
    permissionDenied,
    runtimeMode,
    saving,
    recentParkBanner,
    canUndoCorrection,
    refreshLiveTabs,
    grantTabsPermission,
    toggleTabSelection,
    selectTabsByKeys,
    clearTabSelection,
    renameAutoGroup,
    toggleLockAutoGroup,
    reassignTabToGroup,
    batchAssignTabs,
    mergeAutoGroups,
    splitAutoGroup,
    dismissAutoGroup,
    excludeTab,
    unexcludeTabUrl,
    undoLastCorrection,
    applyGroupToChrome,
    excludeDomain,
    unexcludeDomain,
    updateSettings,
    createWorkspace,
    createThreadedWorkspace,
    addTabsToWorkspace,
    parkWorkspace,
    undoPark,
    dismissParkBanner,
    setActiveNav,
    setActiveWorkspaceId
  } = useContextApp();

  const [viewMode, setViewMode] = useState<TabViewMode>('groups');
  const [inspectedGroupId, setInspectedGroupId] = useState<string | null>(null);
  const [inspectorCollapsed, setInspectorCollapsed] = useState(false);
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [modalInitialName, setModalInitialName] = useState('');
  const [modalTabs, setModalTabs] = useState<LiveTab[]>([]);
  const [modalGroups, setModalGroups] = useState<AutoGroup[] | undefined>(undefined);
  const [showRestricted, setShowRestricted] = useState(false);
  const [organizingUnsorted, setOrganizingUnsorted] = useState(false);
  const [unsortedDismissed, setUnsortedDismissed] = useState(false);
  const [aiUnsortedOverride, setAiUnsortedOverride] = useState<UnsortedClusterSuggestion[] | null>(null);

  const deterministicUnsortedSuggestions = useMemo(() => {
    if (unsortedDismissed || store.settings.discoveryPaused || grouping.unsortedTabs.length < 2) {
      return [];
    }
    return buildDeterministicUnsortedClusters(grouping.unsortedTabs);
  }, [grouping.unsortedTabs, store.settings.discoveryPaused, unsortedDismissed]);

  const unsortedSuggestions = aiUnsortedOverride ?? deterministicUnsortedSuggestions;

  // Automatically upgrade Unsorted cluster suggestions with configured AI when >= 4 tabs remain
  useEffect(() => {
    if (
      unsortedDismissed ||
      store.settings.discoveryPaused ||
      store.settings.aiSettings.provider === 'disabled' ||
      grouping.unsortedTabs.length < 4
    ) {
      return;
    }
    let cancelled = false;
    void suggestUnsortedClusters({
      unsortedTabs: grouping.unsortedTabs,
      aiSettings: store.settings.aiSettings,
      excludedDomains: store.settings.excludedDomains,
      excludedTabUrls: store.groupCorrections.excludedTabUrls
    }).then((results) => {
      if (!cancelled && results.length > 0 && !results[0].isFallback) {
        setAiUnsortedOverride(results);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [
    grouping.unsortedTabs,
    store.groupCorrections.excludedTabUrls,
    store.settings.aiSettings,
    store.settings.discoveryPaused,
    store.settings.excludedDomains,
    unsortedDismissed
  ]);

  const handleOrganizeUnsorted = async () => {
    setOrganizingUnsorted(true);
    setUnsortedDismissed(false);
    try {
      const results = await suggestUnsortedClusters({
        unsortedTabs: grouping.unsortedTabs,
        aiSettings: store.settings.aiSettings,
        excludedDomains: store.settings.excludedDomains,
        excludedTabUrls: store.groupCorrections.excludedTabUrls
      });
      setAiUnsortedOverride(results);
    } finally {
      setOrganizingUnsorted(false);
    }
  };

  const handleApplyUnsortedSuggestion = async (suggestion: UnsortedClusterSuggestion) => {
    await batchAssignTabs(
      suggestion.tabs.map((tab) => ({ tab, groupName: suggestion.name }))
    );
    setAiUnsortedOverride((prev) =>
      prev ? prev.filter((item) => item.id !== suggestion.id) : null
    );
  };

  const handleApplyAllUnsortedSuggestions = async () => {
    if (unsortedSuggestions.length === 0) return;
    const allAssignments = unsortedSuggestions.flatMap((s) =>
      s.tabs.map((tab) => ({ tab, groupName: s.name }))
    );
    await batchAssignTabs(allAssignments);
    setAiUnsortedOverride(null);
  };

  const windowsMap = useMemo(() => {
    const map = new Map<number, { windowIndex: number; isFocused: boolean; tabs: LiveTab[] }>();
    for (const tab of liveTabs) {
      const existing = map.get(tab.windowId);
      if (existing) {
        existing.tabs.push(tab);
      } else {
        map.set(tab.windowId, {
          windowIndex: tab.windowIndex,
          isFocused: tab.isFocusedWindow,
          tabs: [tab]
        });
      }
    }
    return [...map.entries()];
  }, [liveTabs]);

  const selectedTabs = useMemo(
    () => liveTabs.filter((t) => selectedTabKeys.has(getTabSelectionKey(t))),
    [liveTabs, selectedTabKeys]
  );

  const activeWindowCount = windowsMap.length;
  const discoverableCount = liveTabs.filter((t) => !t.isRestricted && !t.isExcluded).length;

  const handleOpenSaveFromSelection = () => {
    if (selectedTabs.length === 0) return;
    setModalInitialName('');
    setModalGroups(undefined);
    setModalTabs(selectedTabs);
    setSaveModalOpen(true);
  };

  const handleGroupSelectedTabs = async () => {
    if (selectedTabs.length < 2) return;
    const draft = buildDeterministicCaptureDraft(selectedTabs);
    await batchAssignTabs(
      selectedTabs.map((tab) => ({ tab, groupName: draft.suggestedName || 'Grouped Tabs' }))
    );
  };

  const handleSaveSingleGroup = (group: AutoGroup) => {
    setModalInitialName(group.name);
    setModalGroups([group]);
    setModalTabs(group.tabs);
    setSaveModalOpen(true);
  };

  const handleSaveAllGroups = () => {
    if (grouping.groups.length === 0) return;
    setModalInitialName(`Browser Session (${grouping.groups.length} threads)`);
    setModalGroups(grouping.groups);
    setModalTabs(grouping.groups.flatMap((g) => g.tabs));
    setSaveModalOpen(true);
  };

  const handleSaveWorkspace = async (payload: {
    name: string;
    contextNote: string;
    nextStep: string;
    tabs: LiveTab[];
    groupsToSave?: AutoGroup[];
    parkAndClose?: boolean;
    existingWorkspaceId?: string;
  }) => {
    if (payload.parkAndClose) {
      const parked = await parkWorkspace({
        name: payload.name,
        contextNote: payload.contextNote,
        nextStep: payload.nextStep,
        tabs: payload.tabs,
        groupsToSave: payload.groupsToSave,
        existingWorkspaceId: payload.existingWorkspaceId
      });
      if (parked) {
        setSaveModalOpen(false);
        setActiveNav('workspaces');
        setActiveWorkspaceId(parked.workspace.id);
      }
      return;
    }

    if (payload.existingWorkspaceId) {
      const sourceTabs =
        payload.groupsToSave && payload.groupsToSave.length > 0
          ? payload.groupsToSave.flatMap((g) => g.tabs)
          : payload.tabs;
      const ok = await addTabsToWorkspace(payload.existingWorkspaceId, sourceTabs);
      if (ok) {
        setSaveModalOpen(false);
        setActiveNav('workspaces');
        setActiveWorkspaceId(payload.existingWorkspaceId);
      }
      return;
    }

    const created = payload.groupsToSave && payload.groupsToSave.length > 0
      ? await createThreadedWorkspace({
          name: payload.name,
          contextNote: payload.contextNote,
          nextStep: payload.nextStep,
          groups: payload.groupsToSave
        })
      : await createWorkspace(payload);

    if (created) {
      setSaveModalOpen(false);
      setActiveNav('workspaces');
      setActiveWorkspaceId(created.id);
    }
  };

  const inspectedGroup = useMemo(
    () =>
      !inspectorCollapsed && inspectedGroupId
        ? grouping.groups.find((g) => g.id === inspectedGroupId) ?? null
        : null,
    [grouping.groups, inspectedGroupId, inspectorCollapsed]
  );

  const matchingWorkspaceForInspected = useMemo(() => {
    if (!inspectedGroup) return null;
    const grpDomains = new Set(inspectedGroup.tabs.map((t) => extractDomain(t.url).toLowerCase()));
    return (
      store.workspaces.find((ws) =>
        ws.tabs.some((st) => grpDomains.has(extractDomain(st.url).toLowerCase()))
      ) ?? null
    );
  }, [inspectedGroup, store.workspaces]);

  return (
    <div className="page-container">
      {/* Compact Content-First Live Desk Header */}
      <header className="desk-header" aria-label="Live Desk overview">
        <div>
          <div className="desk-title-row">
            <h1 className="page-title" style={{ fontSize: 22, margin: 0 }}>
              Live Desk
            </h1>
            <span className="pill-status status-active">
              <span
                className="pulse-dot"
                style={store.settings.discoveryPaused ? { background: 'var(--warning-text)' } : undefined}
                aria-hidden="true"
              />
              {store.settings.discoveryPaused
                ? 'Discovery paused'
                : runtimeMode === 'preview'
                  ? `Preview mode · ${discoverableCount} simulated tabs · ${activeWindowCount} windows`
                  : `${discoverableCount} tabs · ${activeWindowCount} window${activeWindowCount === 1 ? '' : 's'}`}
            </span>
          </div>
          <p className="page-subtitle" style={{ margin: '4px 0 0', fontSize: 13 }}>
            {runtimeMode === 'preview'
              ? 'Simulated multi-window browser inventory shown outside Chrome. Groups stay non-destructive.'
              : 'Real-time cross-window tab discovery and explainable clustering. Unrelated Chrome windows stay untouched.'}
          </p>
        </div>

        <div className="header-actions" style={{ alignItems: 'center' }}>
          {grouping.groups.length > 0 && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={handleSaveAllGroups}
            >
              <FolderPlus size={14} />
              Save all groups ({grouping.groups.length})
              <ArrowRight size={13} className="btn-arrow" />
            </button>
          )}

          <button
            type="button"
            className={`btn btn-sm ${grouping.groups.length === 0 ? 'btn-primary' : ''}`}
            disabled={selectedTabs.length === 0}
            onClick={handleOpenSaveFromSelection}
          >
            Save as workspace{selectedTabs.length > 0 ? ` (${selectedTabs.length})` : ''}
          </button>

          {selectedTabs.length >= 2 && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void handleGroupSelectedTabs()}
              title="Group checked tabs together automatically"
            >
              <Layers size={13} />
              Group selected ({selectedTabs.length})
            </button>
          )}

          {canUndoCorrection && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void undoLastCorrection()}
              title="Undo the most recent group rename, lock, split, merge, or dismiss"
            >
              <RotateCcw size={13} />
              Undo edit
            </button>
          )}

          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void updateSettings({ discoveryPaused: !store.settings.discoveryPaused })}
            title={store.settings.discoveryPaused ? 'Resume live discovery' : 'Pause automatic browser discovery'}
          >
            {store.settings.discoveryPaused ? <Play size={13} /> : <Pause size={13} />}
            {store.settings.discoveryPaused ? 'Resume discovery' : 'Pause'}
          </button>

          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => void refreshLiveTabs()}
            title="Reconcile with current browser state"
            aria-label="Reconcile live tabs"
          >
            <RefreshCw size={14} />
          </button>
        </div>
      </header>

      {recentParkBanner && recentParkBanner.status === 'committed' && (
        <div className="banner banner-info" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
          <span>
            <strong>Parked &ldquo;{recentParkBanner.workspaceName}&rdquo;</strong> · Closed {recentParkBanner.closedTabCount} saved tab(s) cleanly without touching other windows.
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

      {permissionDenied ? (
        <EmptyState
          title="Tab access is currently disabled"
          description="Context needs Chrome's Tabs permission to automatically discover open tabs across your browser windows. Nothing is read in the background or sent off your device."
          action={
            <button type="button" className="btn btn-primary" onClick={() => void grantTabsPermission()}>
              <ShieldAlert size={15} />
              Grant tab permission
            </button>
          }
        />
      ) : store.settings.discoveryPaused ? (
        <EmptyState
          title="Automatic browser discovery is paused"
          description="Live tab updates are paused. Your saved workspaces and locked group rules remain intact."
          action={
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void updateSettings({ discoveryPaused: false })}
            >
              <Play size={14} />
              Resume live discovery
            </button>
          }
        />
      ) : liveTabs.length === 0 ? (
        <EmptyState
          title="No open browser tabs found"
          description="Open pages in Chrome and they will appear here automatically without manual adding."
          action={
            <button type="button" className="btn" onClick={() => void refreshLiveTabs()}>
              Reconcile tabs
            </button>
          }
        />
      ) : (
        <>
          {/* View Mode Bar: Topic Groups vs By Window vs Unsorted */}
          <div className="toolbar" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <div
              className="popup-tabs"
              style={{ width: 'auto', display: 'inline-grid', gridTemplateColumns: 'repeat(3, auto)' }}
              role="tablist"
              aria-label="Tab grouping view"
            >
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'groups'}
                className={`popup-tab-btn ${viewMode === 'groups' ? 'active' : ''}`}
                onClick={() => setViewMode('groups')}
              >
                Topic Groups ({grouping.groups.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'windows'}
                className={`popup-tab-btn ${viewMode === 'windows' ? 'active' : ''}`}
                onClick={() => setViewMode('windows')}
              >
                By Window ({windowsMap.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'unsorted'}
                className={`popup-tab-btn ${viewMode === 'unsorted' ? 'active' : ''}`}
                onClick={() => setViewMode('unsorted')}
              >
                Unsorted ({grouping.unsortedTabs.length})
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  const firstWin = windowsMap[0]?.[1];
                  if (!firstWin) return;
                  const keys = firstWin.tabs.map(getTabSelectionKey);
                  const allSelected = keys.every((k) => selectedTabKeys.has(k));
                  if (allSelected) clearTabSelection();
                  else selectTabsByKeys(keys);
                }}
              >
                Select window
              </button>
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                {grouping.unsortedTabs.length} unsorted · {grouping.restrictedTabs.length} restricted
              </span>
            </div>
          </div>

          {viewMode === 'groups' || viewMode === 'unsorted' ? (
            <div className={`desk-split ${inspectedGroup ? 'with-inspector' : ''}`}>
              <div style={{ minWidth: 0, maxWidth: '100%' }}>
                {viewMode === 'groups' && (
                  <>
                    {grouping.groups.length > 0 ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginBottom: 20 }}>
                        {grouping.groups.map((group, idx) => (
                          <AutoGroupCard
                            key={group.id}
                            group={group}
                            defaultExpanded={idx === 0}
                            otherGroups={grouping.groups.filter((g) => g.id !== group.id)}
                            selectedTabKeys={selectedTabKeys}
                            isInspected={inspectedGroup?.id === group.id}
                            onInspect={(g) => {
                              if (inspectedGroupId === g.id && !inspectorCollapsed) {
                                setInspectorCollapsed(true);
                              } else {
                                setInspectedGroupId(g.id);
                                setInspectorCollapsed(false);
                              }
                            }}
                            onToggleSelectTab={toggleTabSelection}
                            onSelectGroupTabs={(g) => selectTabsByKeys(g.tabKeys)}
                            onSaveGroup={handleSaveSingleGroup}
                            onRenameGroup={renameAutoGroup}
                            onToggleLock={toggleLockAutoGroup}
                            onSplitGroup={splitAutoGroup}
                            onDismissGroup={dismissAutoGroup}
                            onMergeInto={mergeAutoGroups}
                            onReassignTab={reassignTabToGroup}
                            onExcludeTab={excludeTab}
                            onExcludeDomain={excludeDomain}
                            onApplyToChrome={applyGroupToChrome}
                          />
                        ))}
                      </div>
                    ) : (
                      <div className="banner" style={{ marginBottom: 20, display: 'grid', gap: 6 }}>
                        <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                          No automatic topic clusters detected right now
                        </div>
                        <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                          Open 2 or more related tabs across windows to cluster automatically, click <strong>Organize</strong> on Unsorted tabs below to inspect looser matches, or check individual tabs manually to save a Workspace.
                        </div>
                      </div>
                    )}

                    {/* Compact Unsorted Summary Card when groups are present */}
                    {grouping.groups.length > 0 && grouping.unsortedTabs.length > 0 && (
                      <div className="unsorted-summary-card">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                          <span className="unsorted-icon-circle" aria-hidden="true">?</span>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontWeight: 600, fontSize: 14 }}>
                              Unsorted Tabs ({grouping.unsortedTabs.length})
                            </div>
                            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                              Ambiguous or standalone tabs kept separate for clarity
                            </div>
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
                          <div className="popup-favicon-row" style={{ margin: 0 }}>
                            {grouping.unsortedTabs.slice(0, 4).map((t, idx) => (
                              <span key={`${t.url}-${idx}`} className="popup-favicon-chip" style={{ width: 22, height: 22, fontSize: 10 }} title={t.title}>
                                {t.faviconUrl ? (
                                  <img src={t.faviconUrl} alt="" style={{ width: 13, height: 13 }} />
                                ) : (
                                  (extractDomain(t.url)[0] || '?').toUpperCase()
                                )}
                              </span>
                            ))}
                            {grouping.unsortedTabs.length > 4 && (
                              <span className="popup-favicon-chip" style={{ width: 22, height: 22, fontSize: 10 }}>
                                +{grouping.unsortedTabs.length - 4}
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => setViewMode('unsorted')}
                          >
                            View all
                            <ArrowRight size={13} />
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Calm summary bar matching real counts */}
                    {grouping.groups.length > 0 && (
                      <div
                        className="banner"
                        style={{
                          marginTop: 14,
                          justifyContent: 'space-between',
                          flexWrap: 'wrap',
                          gap: 8,
                          padding: '10px 16px'
                        }}
                      >
                        <span style={{ fontSize: 12.5 }}>
                          <strong>Context found {grouping.groups.length} related group{grouping.groups.length === 1 ? '' : 's'} across {activeWindowCount} window{activeWindowCount === 1 ? '' : 's'}.</strong>{' '}
                          <span style={{ color: 'var(--text-secondary)' }}>
                            Groups are built locally from matching project, domain, and task context.
                          </span>
                        </span>
                      </div>
                    )}
                  </>
                )}

                {/* Full Unsorted Bucket (shown inside Unsorted tab OR inline when 0 groups detected) */}
                {(viewMode === 'unsorted' || (viewMode === 'groups' && grouping.groups.length === 0)) && grouping.unsortedTabs.length > 0 && (
                  <section className="window-group" aria-label="Unsorted tabs">
                    <div className="window-header" style={{ flexWrap: 'wrap', gap: 8 }}>
                      <span className="section-label" style={{ margin: 0 }}>
                        Unsorted ({grouping.unsortedTabs.length}) · Ambiguous or standalone tabs
                      </span>
                      {grouping.unsortedTabs.length >= 2 &&
                        (unsortedSuggestions.length === 0 || store.settings.aiSettings.provider !== 'disabled') && (
                        <button
                          type="button"
                          className="btn btn-xs btn-primary"
                          disabled={organizingUnsorted}
                          onClick={() => void handleOrganizeUnsorted()}
                        >
                          <Sparkles size={12} />
                          {organizingUnsorted
                            ? 'Organizing...'
                            : store.settings.aiSettings.provider !== 'disabled'
                              ? `Auto-organize ${grouping.unsortedTabs.length} tabs (AI)`
                              : `Organize ${grouping.unsortedTabs.length} tabs`}
                        </button>
                      )}
                    </div>

                    {unsortedSuggestions.length > 0 && (
                      <div className="surface-card" style={{ padding: 14, marginBottom: 12 }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
                          <span style={{ fontSize: 12.5, fontWeight: 600 }}>
                            Auto-detected {unsortedSuggestions.length} additional group(s) across Unsorted tabs:
                          </span>
                          <div style={{ display: 'flex', gap: 6 }}>
                            {unsortedSuggestions.length > 1 && (
                              <button
                                type="button"
                                className="btn btn-xs btn-primary"
                                onClick={() => void handleApplyAllUnsortedSuggestions()}
                              >
                                Apply All ({unsortedSuggestions.reduce((s, c) => s + c.tabs.length, 0)} tabs)
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn btn-xs"
                              onClick={() => {
                                setUnsortedDismissed(true);
                                setAiUnsortedOverride(null);
                              }}
                            >
                              Dismiss
                            </button>
                          </div>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                          {unsortedSuggestions.map((s) => (
                            <div key={s.id} className="verification-row" style={{ flexWrap: 'wrap' }}>
                              <div style={{ minWidth: 0, flex: 1 }}>
                                <div style={{ fontWeight: 600 }}>
                                  {s.name} ({s.tabs.length} tabs)
                                </div>
                                <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                                  {s.reason}
                                </div>
                              </div>
                              <div style={{ display: 'flex', gap: 6 }}>
                                <button
                                  type="button"
                                  className="btn btn-xs btn-primary"
                                  onClick={() => void handleApplyUnsortedSuggestion(s)}
                                >
                                  Apply
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-xs"
                                  onClick={() =>
                                    setAiUnsortedOverride(
                                      unsortedSuggestions.filter((item) => item.id !== s.id)
                                    )
                                  }
                                >
                                  Skip
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="tab-list">
                      {grouping.unsortedTabs.map((tab) => {
                        const key = getTabSelectionKey(tab);
                        const match = grouping.suggestedMatches?.find((m) => m.tabKey === key);
                        return (
                          <TabRow
                            key={key}
                            title={tab.title}
                            url={tab.url}
                            faviconUrl={tab.faviconUrl}
                            pinned={tab.pinned}
                            isDuplicate={tab.isDuplicate}
                            selectable
                            selected={selectedTabKeys.has(key)}
                            onToggleSelect={() => toggleTabSelection(key)}
                            actionSlot={
                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                {match && (
                                  <button
                                    type="button"
                                    className="btn btn-xs"
                                    title={`Possible match: ${match.reason}`}
                                    onClick={() => void reassignTabToGroup(tab, match.targetGroupName)}
                                  >
                                    + {match.targetGroupName}
                                  </button>
                                )}
                                <span className="badge" title={`Open in Chrome Window ${tab.windowIndex}`}>
                                  Win {tab.windowIndex}
                                </span>
                                <select
                                  className="select"
                                  style={{ padding: '3px 20px 3px 8px', fontSize: 11.5 }}
                                  value=""
                                  aria-label={`Assign ${tab.title}`}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    if (!val) return;
                                    if (val === '__EXCLUDE_DOMAIN__') {
                                      void excludeDomain(tab.domain);
                                    } else if (val === '__EXCLUDE_TAB__') {
                                      void excludeTab(tab);
                                    } else {
                                      void reassignTabToGroup(tab, val);
                                    }
                                  }}
                                >
                                  <option value="">Assign...</option>
                                  {grouping.groups.map((g) => (
                                    <option key={g.id} value={g.name}>
                                      Add to {g.name}
                                    </option>
                                  ))}
                                  <option value="__EXCLUDE_TAB__">Exclude this tab</option>
                                  <option value="__EXCLUDE_DOMAIN__">Exclude {tab.domain}</option>
                                </select>
                              </div>
                            }
                          />
                        );
                      })}
                    </div>
                  </section>
                )}

                {viewMode === 'unsorted' && grouping.unsortedTabs.length === 0 && (
                  <EmptyState
                    title="No unsorted tabs"
                    description="All active web tabs are organized into topic groups above."
                    action={
                      <button type="button" className="btn btn-sm" onClick={() => setViewMode('groups')}>
                        View Topic Groups
                      </button>
                    }
                  />
                )}
              </div>

              {/* Collapsible Contextual Group Inspector */}
              {inspectedGroup && (
                <aside className="group-inspector" aria-label="Group contextual inspector">
                  <div className="inspector-header">
                    <div>
                      <div className="inspector-label">Group Inspector</div>
                      <h3 style={{ margin: '4px 0 0', fontSize: 16 }}>{inspectedGroup.name}</h3>
                    </div>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setInspectorCollapsed(true)}
                      aria-label="Close inspector"
                    >
                      <X size={14} />
                    </button>
                  </div>

                  <div className="inspector-section">
                    <span className="inspector-label">Why grouped</span>
                    <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                      {inspectedGroup.reason}
                    </p>
                  </div>

                  <div className="inspector-section">
                    <span className="inspector-label">Matching signals</span>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                      {inspectedGroup.signals.map((sig) => (
                        <span key={sig} className="signal-tag">{sig}</span>
                      ))}
                    </div>
                  </div>

                  <div className="inspector-section">
                    <span className="inspector-label">Window distribution</span>
                    <div style={{ fontSize: 12.5 }}>
                      {inspectedGroup.tabs.length} tabs across{' '}
                      {Array.from(new Set(inspectedGroup.tabs.map((t) => `W${t.windowIndex}`))).join(', ')}
                    </div>
                  </div>

                  {matchingWorkspaceForInspected && (
                    <div className="inspector-section" style={{ padding: 10, background: 'var(--bg-warm)', borderRadius: 8 }}>
                      <span className="inspector-label">Related saved workspace</span>
                      <div style={{ fontSize: 12.5, fontWeight: 600 }}>
                        {matchingWorkspaceForInspected.name}
                      </div>
                      <button
                        type="button"
                        className="btn btn-xs btn-primary"
                        onClick={() =>
                          void addTabsToWorkspace(matchingWorkspaceForInspected.id, inspectedGroup.tabs)
                        }
                      >
                        Add {inspectedGroup.tabs.length} tabs to this workspace
                      </button>
                    </div>
                  )}

                  <div className="inspector-section" style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 10 }}>
                    <span className="inspector-label">Quick Actions</span>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={() => handleSaveSingleGroup(inspectedGroup)}
                      >
                        <FolderPlus size={13} />
                        Save as Workspace
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => void applyGroupToChrome(inspectedGroup)}
                      >
                        <Chrome size={13} />
                        Group in Chrome
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => void toggleLockAutoGroup(inspectedGroup)}
                      >
                        {inspectedGroup.locked ? <Unlock size={13} /> : <Lock size={13} />}
                        {inspectedGroup.locked ? 'Unlock Group' : 'Lock Group'}
                      </button>
                      {!inspectedGroup.locked && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => void dismissAutoGroup(inspectedGroup)}
                        >
                          <EyeOff size={13} />
                          Dismiss Suggestion
                        </button>
                      )}
                    </div>
                  </div>
                </aside>
              )}
            </div>
          ) : (
            /* By Window Inventory */
            windowsMap.map(([windowId, group]) => {
              const selectableKeys = group.tabs.map(getTabSelectionKey);
              const allSelected =
                selectableKeys.length > 0 && selectableKeys.every((k) => selectedTabKeys.has(k));

              return (
                <section key={windowId} className="window-group" aria-label={`Window ${group.windowIndex}`}>
                  <div className="window-header">
                    <span className="section-label" style={{ margin: 0 }}>
                      Window {group.windowIndex}
                      {group.isFocused ? ' · Active window' : ''} ({group.tabs.length} tabs)
                    </span>

                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => {
                        if (allSelected) {
                          clearTabSelection();
                        } else {
                          selectTabsByKeys(selectableKeys);
                        }
                      }}
                    >
                      {allSelected ? 'Clear selection' : 'Select window'}
                    </button>
                  </div>

                  <div className="tab-list">
                    {group.tabs.map((tab) => {
                      const key = getTabSelectionKey(tab);
                      return (
                        <TabRow
                          key={key}
                          title={tab.title}
                          url={tab.url}
                          faviconUrl={tab.faviconUrl}
                          pinned={tab.pinned}
                          isDuplicate={tab.isDuplicate}
                          isInternal={tab.isRestricted || tab.isInternal}
                          selectable
                          selected={selectedTabKeys.has(key)}
                          onToggleSelect={() => toggleTabSelection(key)}
                        />
                      );
                    })}
                  </div>
                </section>
              );
            })
          )}

          {/* Restricted & Excluded Transparency Section */}
          {(grouping.restrictedTabs.length > 0 || grouping.excludedTabs.length > 0) && (
            <section style={{ marginTop: 18 }}>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setShowRestricted((s) => !s)}
              >
                <ShieldOff size={13} />
                {showRestricted ? 'Hide' : 'Show'} restricted &amp; excluded tabs (
                {grouping.restrictedTabs.length + grouping.excludedTabs.length})
              </button>

              {showRestricted && (
                <div className="tab-list" style={{ marginTop: 8 }}>
                  {grouping.restrictedTabs.map((tab) => (
                    <TabRow
                      key={getTabSelectionKey(tab)}
                      title={tab.title}
                      url={tab.url}
                      isInternal
                      actionSlot={
                        <span className="badge" title={tab.restrictedReason}>
                          Restricted
                        </span>
                      }
                    />
                  ))}
                  {grouping.excludedTabs.map((tab) => {
                    const domExcluded = store.settings.excludedDomains.includes(
                      tab.domain.toLowerCase().replace(/^www\./, '')
                    );
                    return (
                      <TabRow
                        key={getTabSelectionKey(tab)}
                        title={tab.title}
                        url={tab.url}
                        actionSlot={
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() =>
                              void (domExcluded ? unexcludeDomain(tab.domain) : unexcludeTabUrl(tab.url))
                            }
                          >
                            {domExcluded ? `Restore ${tab.domain}` : 'Restore tab'}
                          </button>
                        }
                      />
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {selectedTabs.length > 0 && (
            <div className="selection-bar" role="region" aria-label="Selected tabs action bar">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Layers size={15} color="var(--accent)" />
                <span>
                  <strong>{selectedTabs.length}</strong> tab{selectedTabs.length === 1 ? '' : 's'} selected
                </span>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn btn-ghost btn-sm" onClick={clearTabSelection}>
                  Clear
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={handleOpenSaveFromSelection}
                >
                  Save as workspace
                  <ArrowRight size={13} className="btn-arrow" />
                </button>
              </div>
            </div>
          )}
        </>
      )}

      <SaveWorkspaceModal
        open={saveModalOpen}
        initialName={modalInitialName}
        tabs={modalTabs}
        groupsToSave={modalGroups}
        existingWorkspaces={store.workspaces}
        aiSettings={store.settings.aiSettings}
        excludedDomains={store.settings.excludedDomains}
        saving={saving}
        onClose={() => setSaveModalOpen(false)}
        onSave={handleSaveWorkspace}
      />
    </div>
  );
};
