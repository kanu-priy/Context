import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  FolderPlus,
  Layers,
  Pause,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldOff
} from 'lucide-react';
import { AutoGroup, LiveTab } from '../types';
import { getTabSelectionKey } from '../../grouping/similarity';
import { closeSpecificLiveTabs } from '../../browser/chromeClient';
import { useContextApp } from '../hooks/useContextApp';
import { TabRow } from '../components/TabRow';
import { AutoGroupCard } from '../components/AutoGroupCard';
import { SaveWorkspaceModal } from '../components/SaveWorkspaceModal';
import { EmptyState } from '../components/EmptyState';
import { SleepingCatTabsIllustration } from '../components/Illustrations';

type TabViewMode = 'groups' | 'windows';

export const CurrentTabsPage: React.FC = () => {
  const {
    store,
    liveTabs,
    grouping,
    selectedTabKeys,
    permissionDenied,
    runtimeMode,
    saving,
    refreshLiveTabs,
    grantTabsPermission,
    toggleTabSelection,
    selectTabsByKeys,
    clearTabSelection,
    renameAutoGroup,
    toggleLockAutoGroup,
    reassignTabToGroup,
    mergeAutoGroups,
    splitAutoGroup,
    applyGroupToChrome,
    excludeDomain,
    unexcludeDomain,
    updateSettings,
    createWorkspace,
    createThreadedWorkspace,
    setActiveNav,
    setActiveWorkspaceId
  } = useContextApp();

  const [viewMode, setViewMode] = useState<TabViewMode>('groups');
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [modalInitialName, setModalInitialName] = useState('');
  const [modalTabs, setModalTabs] = useState<LiveTab[]>([]);
  const [modalGroups, setModalGroups] = useState<AutoGroup[] | undefined>(undefined);
  const [showRestricted, setShowRestricted] = useState(false);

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
  }) => {
    const created = payload.groupsToSave && payload.groupsToSave.length > 0
      ? await createThreadedWorkspace({
          name: payload.name,
          contextNote: payload.contextNote,
          nextStep: payload.nextStep,
          groups: payload.groupsToSave
        })
      : await createWorkspace(payload);

    if (created) {
      if (payload.parkAndClose) {
        const tabsToClose =
          payload.groupsToSave && payload.groupsToSave.length > 0
            ? payload.groupsToSave.flatMap((g) => g.tabs)
            : payload.tabs;
        await closeSpecificLiveTabs(tabsToClose);
        await refreshLiveTabs();
      }
      setSaveModalOpen(false);
      setActiveNav('workspaces');
      setActiveWorkspaceId(created.id);
    }
  };

  return (
    <div className="page-container">
      {/* Editorial Illustrated Hero */}
      <section className="hero-banner" aria-label="Current Tabs overview">
        <div className="hero-copy">
          <div className="eyebrow-pill" style={{ marginBottom: 12 }}>
            <span
              className="pulse-dot"
              style={store.settings.discoveryPaused ? { background: 'var(--warning-text)' } : undefined}
              aria-hidden="true"
            />
            <span>
              {store.settings.discoveryPaused
                ? 'Discovery paused'
                : runtimeMode === 'preview'
                  ? `Preview mode · ${discoverableCount} simulated tabs across ${activeWindowCount} windows`
                  : `Live browser sync · ${discoverableCount} tabs across ${activeWindowCount} window${activeWindowCount === 1 ? '' : 's'}`}
            </span>
          </div>

          <h1 className="hero-title">
            Live tabs,{' '}
            <span className="title-accent-italic">automatically organised.</span>
          </h1>
          <p className="hero-desc">
            {runtimeMode === 'preview'
              ? 'Simulated multi-window browser inventory shown for preview. Live Chrome tabs sync automatically when installed.'
              : 'Context discovers open tabs across your windows in real time and clusters related work without touching your Chrome tabs.'}
          </p>

          <div className="hero-actions">
            {grouping.groups.length > 0 && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleSaveAllGroups}
              >
                <FolderPlus size={14} />
                Save all groups ({grouping.groups.length})
                <ArrowRight size={14} className="btn-arrow" />
              </button>
            )}

            <button
              type="button"
              className={`btn ${grouping.groups.length === 0 ? 'btn-primary' : ''}`}
              disabled={selectedTabs.length === 0}
              onClick={handleOpenSaveFromSelection}
            >
              Save as workspace{selectedTabs.length > 0 ? ` (${selectedTabs.length})` : ''}
            </button>

            <button
              type="button"
              className="btn"
              onClick={() => void updateSettings({ discoveryPaused: !store.settings.discoveryPaused })}
              title={store.settings.discoveryPaused ? 'Resume live discovery' : 'Pause automatic browser discovery'}
            >
              {store.settings.discoveryPaused ? <Play size={14} /> : <Pause size={14} />}
              {store.settings.discoveryPaused ? 'Resume discovery' : 'Pause'}
            </button>

            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => void refreshLiveTabs()}
              title="Reconcile with current browser state"
            >
              <RefreshCw size={14} />
            </button>
          </div>
        </div>

        <div className="hero-visual">
          <SleepingCatTabsIllustration />
        </div>
      </section>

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
          {/* View Mode Bar: Automatic Topic Groups vs By Window */}
          <div className="toolbar" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <div className="popup-tabs" style={{ width: 'auto', display: 'inline-grid' }} role="tablist" aria-label="Tab grouping view">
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

          {viewMode === 'groups' ? (
            <>
              {grouping.groups.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginBottom: 24 }}>
                  {grouping.groups.map((group) => (
                    <AutoGroupCard
                      key={group.id}
                      group={group}
                      otherGroups={grouping.groups.filter((g) => g.id !== group.id)}
                      selectedTabKeys={selectedTabKeys}
                      onToggleSelectTab={toggleTabSelection}
                      onSelectGroupTabs={(g) => selectTabsByKeys(g.tabKeys)}
                      onSaveGroup={handleSaveSingleGroup}
                      onRenameGroup={renameAutoGroup}
                      onToggleLock={toggleLockAutoGroup}
                      onSplitGroup={splitAutoGroup}
                      onMergeInto={mergeAutoGroups}
                      onReassignTab={reassignTabToGroup}
                      onExcludeDomain={excludeDomain}
                      onApplyToChrome={applyGroupToChrome}
                    />
                  ))}
                </div>
              ) : (
                <div className="banner" style={{ marginBottom: 20 }}>
                  No strong topic clusters detected right now. Open related pages or select tabs manually below to save a workspace.
                </div>
              )}

              {/* Unsorted Bucket — Ambiguous or single unrelated tabs are never hidden or forced */}
              {grouping.unsortedTabs.length > 0 && (
                <section className="window-group" aria-label="Unsorted tabs">
                  <div className="window-header">
                    <span className="section-label" style={{ margin: 0 }}>
                      Unsorted ({grouping.unsortedTabs.length}) · Ambiguous or standalone tabs
                    </span>
                  </div>

                  <div className="tab-list">
                    {grouping.unsortedTabs.map((tab) => {
                      const key = getTabSelectionKey(tab);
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
                              <span className="badge">W{tab.windowIndex}</span>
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
            </>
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
                  {grouping.excludedTabs.map((tab) => (
                    <TabRow
                      key={getTabSelectionKey(tab)}
                      title={tab.title}
                      url={tab.url}
                      actionSlot={
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => void unexcludeDomain(tab.domain)}
                        >
                          Restore {tab.domain}
                        </button>
                      }
                    />
                  ))}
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
        saving={saving}
        onClose={() => setSaveModalOpen(false)}
        onSave={handleSaveWorkspace}
      />
    </div>
  );
};
