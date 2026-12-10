import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronRight,
  FolderKanban,
  Layers,
  Lock,
  Play,
  Plus,
  Unlock
} from 'lucide-react';
import { AutoGroup, ContextStore, LiveTab, Workspace } from '../app/types';
import {
  checkIncognitoAccess,
  focusLiveChromeTab,
  isChromeExtensionContext,
  openFullWorkspaceApp,
  PermissionDeniedError,
  queryCurrentTabs
} from '../browser/chromeClient';
import { applyToggleGroupLock, classifyLiveTabs } from '../grouping/similarity';
import { createEmptyStore } from '../storage/schema';
import { loadStore, saveStore, subscribeStoreSync } from '../storage/storageService';
import {
  addTabsToWorkspaceInStore,
  markWorkspaceOpenedInStore,
  updateWorkspaceInStore
} from '../workspace/workspaceService';
import { restoreWorkspace } from '../workspace/restoreService';
import { computeWorkspaceDrift } from '../workspace/driftDetector';
import { ContextLeafLogo } from '../app/components/Illustrations';
import { resolveThemeMode } from '../app/hooks/useContextApp';
import { extractDomain } from '../utils/url';

/**
 * In-Flow Chrome Side Panel Live Companion (320-420px width).
 * Displays live clusters beside active browsing AND pins an interactive Resumption Brief
 * so the user can update "Where I left off" / "Next step" without switching tabs.
 */
export const SidePanelApp: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [store, setStore] = useState<ContextStore>(() => createEmptyStore());
  const [liveTabs, setLiveTabs] = useState<LiveTab[]>([]);
  const [tabMode, setTabMode] = useState<'live' | 'brief'>('live');
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => new Set());
  const [pinnedWorkspaceId, setPinnedWorkspaceId] = useState<string>('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [permissionDenied, setPermissionDenied] = useState(false);

  useEffect(() => {
    let active = true;
    const runSync = async () => {
      const loaded = await loadStore();
      if (!active) return;
      setStore(loaded);
      document.documentElement.setAttribute('data-palette', loaded.settings.themePalette);
      document.documentElement.setAttribute('data-theme', resolveThemeMode(loaded.settings.theme));

      const preferredWs = loaded.workspaces[0]?.id ?? '';
      setPinnedWorkspaceId((prev) =>
        prev && loaded.workspaces.some((w) => w.id === prev) ? prev : preferredWs
      );

      if (!loaded.settings.discoveryPaused) {
        try {
          const incog = await checkIncognitoAccess();
          const res = await queryCurrentTabs(loaded.settings.excludedDomains, {
            includeIncognito: loaded.settings.incognitoOptIn && incog !== false,
            includeContextSurface: loaded.settings.showContextTabInLiveDesk
          });
          if (!active) return;
          setLiveTabs(res.tabs);
          setPermissionDenied(false);
        } catch (err) {
          if (active && err instanceof PermissionDeniedError) {
            setPermissionDenied(true);
          }
        }
      }
      if (active) setLoading(false);
    };

    void runSync();
    const unsub = subscribeStoreSync(() => void runSync());
    if (typeof chrome !== 'undefined' && chrome.tabs?.onUpdated) {
      const bump = () => void runSync();
      chrome.tabs.onCreated.addListener(bump);
      chrome.tabs.onRemoved.addListener(bump);
      chrome.tabs.onUpdated.addListener(bump);
      return () => {
        active = false;
        unsub();
        chrome.tabs.onCreated.removeListener(bump);
        chrome.tabs.onRemoved.removeListener(bump);
        chrome.tabs.onUpdated.removeListener(bump);
      };
    }
    return () => {
      active = false;
      unsub();
    };
  }, []);

  const pinnedWorkspace: Workspace | undefined = useMemo(
    () => store.workspaces.find((w) => w.id === pinnedWorkspaceId) ?? store.workspaces[0],
    [pinnedWorkspaceId, store.workspaces]
  );

  const grouping = useMemo(
    () => classifyLiveTabs(liveTabs, store.workspaces, store.groupCorrections),
    [liveTabs, store.workspaces, store.groupCorrections]
  );

  const toggleCollapse = (id: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleToggleLock = async (group: AutoGroup) => {
    const nextCorrections = applyToggleGroupLock(store.groupCorrections, group);
    const saved = await saveStore({ ...store, groupCorrections: nextCorrections });
    setStore(saved);
  };

  const handleSaveBrief = async (workspaceId: string, note: string, nextStepVal: string) => {
    const next = updateWorkspaceInStore(store, workspaceId, {
      contextNote: note,
      nextStep: nextStepVal
    });
    const saved = await saveStore(next);
    setStore(saved);
    setStatusMsg('Saved Resumption Brief locally.');
    setTimeout(() => setStatusMsg(null), 2400);
  };

  const handleAddTabToPinned = async (tab: LiveTab) => {
    if (!pinnedWorkspace) return;
    const next = addTabsToWorkspaceInStore(store, pinnedWorkspace.id, [tab]);
    const saved = await saveStore(next);
    setStore(saved);
    setStatusMsg(`Added "${tab.title}" to ${pinnedWorkspace.name}`);
    setTimeout(() => setStatusMsg(null), 2400);
  };

  const handleResumePinned = async () => {
    if (!pinnedWorkspace) return;
    const res = await restoreWorkspace(pinnedWorkspace, {
      mode: store.settings.restoreMode,
      skipAlreadyOpenTabs: store.settings.skipAlreadyOpenTabs
    });
    if (res.openedCount > 0) {
      const saved = await saveStore(markWorkspaceOpenedInStore(store, pinnedWorkspace.id));
      setStore(saved);
    }
    setStatusMsg(res.message);
    setTimeout(() => setStatusMsg(null), 3000);
  };

  if (loading) {
    return (
      <div style={{ padding: 16, fontSize: 13, color: 'var(--text-secondary)' }}>
        Loading Context companion...
      </div>
    );
  }

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg-canvas)', padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <ContextLeafLogo size={22} />
          <span style={{ fontWeight: 700, fontSize: 15 }}>Context</span>
        </div>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => {
            if (isChromeExtensionContext()) {
              void openFullWorkspaceApp();
            } else {
              window.open('./index.html?view=current-tabs', '_blank');
            }
          }}
        >
          Full App
          <ArrowUpRight size={13} />
        </button>
      </header>

      <div className="segmented-tabs" role="tablist" aria-label="Side panel mode">
        <button
          type="button"
          role="tab"
          aria-selected={tabMode === 'live'}
          className={`seg-tab ${tabMode === 'live' ? 'active' : ''}`}
          onClick={() => setTabMode('live')}
        >
          <Layers size={13} />
          Live ({liveTabs.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tabMode === 'brief'}
          className={`seg-tab ${tabMode === 'brief' ? 'active' : ''}`}
          onClick={() => setTabMode('brief')}
        >
          <FolderKanban size={13} />
          Active Brief
        </button>
      </div>

      {statusMsg && (
        <div className="banner banner-success" style={{ marginBottom: 0, padding: '8px 10px', fontSize: 12 }}>
          <Check size={14} />
          <span>{statusMsg}</span>
        </div>
      )}

      {permissionDenied && (
        <div className="banner banner-warning" style={{ marginBottom: 0, fontSize: 12 }}>
          Tab permission is currently off. Open the Full App to grant access.
        </div>
      )}

      {tabMode === 'live' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {store.settings.discoveryPaused && (
            <div className="banner banner-warning" style={{ marginBottom: 0, fontSize: 12 }}>
              Discovery is paused. Resume inside Settings or Popup.
            </div>
          )}

          {grouping.groups.map((g) => {
            const collapsed = collapsedIds.has(g.id);
            return (
              <section key={g.id} className="surface-card" style={{ padding: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                  <button
                    type="button"
                    className="btn-ghost"
                    style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '2px 4px', borderRadius: 6, border: 'none', background: 'transparent', cursor: 'pointer', fontWeight: 600, fontSize: 13 }}
                    onClick={() => toggleCollapse(g.id)}
                  >
                    {collapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                    <span>{g.name}</span>
                    <span className="pill">{g.tabs.length}</span>
                  </button>
                  <div style={{ display: 'flex', gap: 4 }}>
                    <button
                      type="button"
                      className="btn btn-xs"
                      onClick={() => void handleToggleLock(g)}
                      title={g.locked ? 'Unlock group' : 'Lock group'}
                    >
                      {g.locked ? <Lock size={11} /> : <Unlock size={11} />}
                    </button>
                    <button
                      type="button"
                      className="btn btn-xs btn-primary"
                      onClick={() => void openFullWorkspaceApp('?view=current-tabs')}
                    >
                      Save
                    </button>
                  </div>
                </div>
                {!collapsed && (
                  <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {g.tabs.map((t, idx) => (
                      <div
                        key={`${t.chromeTabId ?? idx}-${t.url}`}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 6,
                          padding: '5px 6px',
                          borderRadius: 'var(--radius-sm)',
                          background: t.active ? 'var(--accent-tint)' : 'var(--bg-hover)'
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            if (typeof t.chromeTabId === 'number') {
                              void focusLiveChromeTab(t.chromeTabId, t.windowId);
                            }
                          }}
                          style={{
                            border: 'none',
                            background: 'transparent',
                            textAlign: 'left',
                            cursor: 'pointer',
                            minWidth: 0,
                            flex: 1,
                            padding: 0
                          }}
                        >
                          <div style={{ fontSize: 12.5, fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {t.title}
                          </div>
                          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                            {extractDomain(t.url)}
                          </div>
                        </button>
                        {pinnedWorkspace && !t.isRestricted && (
                          <button
                            type="button"
                            className="btn btn-xs"
                            onClick={() => void handleAddTabToPinned(t)}
                            title={`Add to "${pinnedWorkspace.name}"`}
                          >
                            <Plus size={11} />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            );
          })}

          {grouping.unsortedTabs.length > 0 && (
            <section className="surface-card" style={{ padding: 12, borderStyle: 'dashed' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                <strong style={{ fontSize: 12.5 }}>Unsorted ({grouping.unsortedTabs.length})</strong>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {grouping.unsortedTabs.map((t, idx) => (
                  <div key={`${t.chromeTabId ?? idx}-${t.url}`} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, fontSize: 12, padding: '4px 6px', background: 'var(--bg-warm)', borderRadius: 6 }}>
                    <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t.title}</span>
                    {pinnedWorkspace && !t.isRestricted && (
                      <button type="button" className="btn btn-xs" onClick={() => void handleAddTabToPinned(t)} title={`Add to ${pinnedWorkspace.name}`}>
                        <Plus size={11} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {store.workspaces.length === 0 ? (
            <div className="surface-card" style={{ padding: 16, fontSize: 12.5, color: 'var(--text-secondary)' }}>
              No saved workspaces yet. Save a cluster from Live Desk to keep your Resumption Brief docked here.
            </div>
          ) : pinnedWorkspace ? (
            <SidePanelBriefForm
              key={`${pinnedWorkspace.id}:${pinnedWorkspace.updatedAt}`}
              pinnedWorkspace={pinnedWorkspace}
              workspaces={store.workspaces}
              liveTabs={liveTabs}
              onSelectWorkspace={setPinnedWorkspaceId}
              onSave={(note, nextStepVal) =>
                void handleSaveBrief(pinnedWorkspace.id, note, nextStepVal)
              }
              onResume={() => void handleResumePinned()}
            />
          ) : null}
        </div>
      )}
    </div>
  );
};

interface SidePanelBriefFormProps {
  pinnedWorkspace: Workspace;
  workspaces: Workspace[];
  liveTabs: LiveTab[];
  onSelectWorkspace: (id: string) => void;
  onSave: (note: string, nextStep: string) => void;
  onResume: () => void;
}

const SidePanelBriefForm: React.FC<SidePanelBriefFormProps> = ({
  pinnedWorkspace,
  workspaces,
  liveTabs,
  onSelectWorkspace,
  onSave,
  onResume
}) => {
  const [noteDraft, setNoteDraft] = useState(pinnedWorkspace.contextNote);
  const [nextDraft, setNextDraft] = useState(pinnedWorkspace.nextStep);
  const drift = useMemo(
    () => computeWorkspaceDrift(pinnedWorkspace, liveTabs),
    [pinnedWorkspace, liveTabs]
  );

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSave(noteDraft, nextDraft);
      }}
      className="surface-card"
      style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}
    >
      <label style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-secondary)' }}>
        Pinned Workspace
        <select
          className="select"
          style={{ width: '100%', marginTop: 4 }}
          value={pinnedWorkspace.id}
          onChange={(e) => onSelectWorkspace(e.target.value)}
        >
          {workspaces.map((ws) => (
            <option key={ws.id} value={ws.id}>
              {ws.name} ({ws.tabs.length} tabs)
            </option>
          ))}
        </select>
      </label>

      {drift.hasDrift && (
        <div className="pill-status status-active" style={{ justifyContent: 'center', padding: '4px 8px' }}>
          Live Drift: {drift.openMatches.length} open
          {drift.newRelatedTabs.length > 0 ? ` · +${drift.newRelatedTabs.length} new matching tab(s)` : ''}
        </div>
      )}

      <label style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-secondary)' }}>
        Where I left off
        <textarea
          className="textarea"
          style={{ marginTop: 4, minHeight: 68 }}
          value={noteDraft}
          onChange={(e) => setNoteDraft(e.target.value)}
          placeholder="Key context or blocker..."
        />
      </label>

      <label style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-secondary)' }}>
        Next step
        <input
          type="text"
          className="input"
          style={{ marginTop: 4 }}
          value={nextDraft}
          onChange={(e) => setNextDraft(e.target.value)}
          placeholder="Immediate next action..."
        />
      </label>

      <div style={{ display: 'flex', gap: 8 }}>
        <button type="submit" className="btn btn-sm btn-primary" style={{ flex: 1 }}>
          Save Brief
        </button>
        <button type="button" className="btn btn-sm" onClick={onResume}>
          <Play size={12} />
          Resume
        </button>
      </div>
    </form>
  );
};
