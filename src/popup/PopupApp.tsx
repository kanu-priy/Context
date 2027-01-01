import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Lock,
  Moon,
  PanelRight,
  Play,
  RotateCcw,
  Sparkles,
  Sun,
  Wand2
} from 'lucide-react';
import { ContextStore, LiveTab, ParkOperation, Workspace } from '../app/types';
import {
  checkIncognitoAccess,
  closeSpecificLiveTabs,
  isChromeExtensionContext,
  openFullWorkspaceApp,
  openSidePanelForActiveWindow,
  PermissionDeniedError,
  queryCurrentTabs
} from '../browser/chromeClient';
import { resolveThemeMode } from '../app/hooks/useContextApp';
import { suggestTabGroups } from '../grouping/similarity';
import { createEmptyStore } from '../storage/schema';
import { loadStore, saveStore, subscribeStoreSync } from '../storage/storageService';
import {
  addWorkspaceToStore,
  buildDeterministicCaptureDraft,
  createWorkspaceRecord,
  markParkOperationUndoneInStore,
  markWorkspaceOpenedInStore,
  recordParkOperationInStore
} from '../workspace/workspaceService';
import { restoreWorkspace, undoParkOperation } from '../workspace/restoreService';
import { generateAiCaptureDraft } from '../ai/aiService';
import { ContextLeafLogo } from '../app/components/Illustrations';
import { extractDomain } from '../utils/url';

export const PopupApp: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [store, setStore] = useState<ContextStore>(() => createEmptyStore());
  const [liveTabs, setLiveTabs] = useState<LiveTab[]>([]);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [activeTab, setActiveTab] = useState<'current' | 'workspaces'>('current');
  const [quickSaveOpen, setQuickSaveOpen] = useState(false);
  const [quickName, setQuickName] = useState('');
  const [quickNote, setQuickNote] = useState('');
  const [quickNext, setQuickNext] = useState('');
  const [quickParkAndClose, setQuickParkAndClose] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [drafting, setDrafting] = useState(false);
  const [undoingPark, setUndoingPark] = useState(false);

  useEffect(() => {
    let active = true;
    const runSync = async () => {
      try {
        const loaded = await loadStore();
        if (!active) return;
        setStore(loaded);
        document.documentElement.setAttribute('data-palette', loaded.settings.themePalette);
        document.documentElement.setAttribute('data-theme', resolveThemeMode(loaded.settings.theme));
        document.documentElement.setAttribute('data-density', loaded.settings.uiDensity ?? 'comfortable');

        if (!loaded.settings.discoveryPaused) {
          try {
            const incog = await checkIncognitoAccess();
            const tabRes = await queryCurrentTabs(loaded.settings.excludedDomains, {
              includeIncognito: loaded.settings.incognitoOptIn && incog !== false,
              includeContextSurface: loaded.settings.showContextTabInLiveDesk
            });
            if (active) {
              setLiveTabs(tabRes.tabs);
              setPermissionDenied(false);
            }
          } catch (err) {
            if (err instanceof PermissionDeniedError && active) {
              setPermissionDenied(true);
            }
          }
        }
      } finally {
        if (active) setLoading(false);
      }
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

  const topSuggestion = useMemo(() => {
    if (store.settings.discoveryPaused) return null;
    const list = suggestTabGroups(liveTabs, store.workspaces, store.groupCorrections);
    return list[0] ?? null;
  }, [liveTabs, store.workspaces, store.groupCorrections, store.settings.discoveryPaused]);

  const focusedTabs = useMemo(
    () => liveTabs.filter((t) => t.isFocusedWindow && !t.isInternal),
    [liveTabs]
  );

  const recentWorkspaces = useMemo(() => {
    return [...store.workspaces]
      .sort((a, b) => Math.max(b.updatedAt, b.lastOpenedAt ?? 0) - Math.max(a.updatedAt, a.lastOpenedAt ?? 0))
      .slice(0, 4);
  }, [store.workspaces]);

  const handleOpenApp = async (query = '') => {
    if (isChromeExtensionContext()) {
      await openFullWorkspaceApp(query);
      window.close();
    } else {
      window.location.href = `./${query || '?view=current-tabs'}`;
    }
  };

  const handleQuickSaveStart = () => {
    const targetTabs = topSuggestion ? topSuggestion.tabs : focusedTabs;
    const draft = buildDeterministicCaptureDraft(targetTabs, topSuggestion?.suggestedName ?? '');
    setQuickName(topSuggestion?.suggestedName ?? draft.suggestedName);
    setQuickNote(draft.whereLeftOff);
    setQuickNext(draft.nextStep);
    setQuickParkAndClose(false);
    setQuickSaveOpen(true);
  };

  const handleQuickDraft = async () => {
    const targetTabs = topSuggestion ? topSuggestion.tabs : focusedTabs;
    if (targetTabs.length === 0) return;
    setDrafting(true);
    try {
      const draft = await generateAiCaptureDraft({
        tabs: targetTabs,
        fallbackName: topSuggestion?.suggestedName ?? '',
        aiSettings: store.settings.aiSettings,
        excludedDomains: store.settings.excludedDomains,
        excludedTabUrls: store.groupCorrections.excludedTabUrls
      });
      if (!quickName.trim() && draft.suggestedName) setQuickName(draft.suggestedName);
      if (!quickNote.trim() && draft.whereLeftOff) setQuickNote(draft.whereLeftOff);
      if (!quickNext.trim() && draft.nextStep) setQuickNext(draft.nextStep);
    } finally {
      setDrafting(false);
    }
  };

  const handleQuickSaveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetTabs = topSuggestion ? topSuggestion.tabs : focusedTabs;
    if (!quickName.trim() || targetTabs.length === 0) return;

    setSaving(true);
    try {
      const ws = createWorkspaceRecord({
        name: quickName,
        contextNote: quickNote,
        nextStep: quickNext,
        tabs: targetTabs
      });
      let nextStore = addWorkspaceToStore(store, ws);
      let parkCount = 0;

      if (quickParkAndClose) {
        const closableCount = targetTabs.filter((t) => typeof t.chromeTabId === 'number').length;
        const parked = recordParkOperationInStore(nextStore, {
          workspaceId: ws.id,
          workspaceName: ws.name,
          checkpointId: ws.checkpoints?.[0]?.id,
          tabs: targetTabs,
          closedTabCount: closableCount
        });
        nextStore = parked.store;
        // Commit workspace + durable Park operation record before closing tabs; abort close if save fails
        const saved = await saveStore(nextStore);
        setStore(saved);

        parkCount = await closeSpecificLiveTabs(targetTabs);
        if (parkCount > 0) {
          const remainingTabs = liveTabs.filter(
            (lt) => !targetTabs.some((tt) => tt.chromeTabId !== undefined && tt.chromeTabId === lt.chromeTabId)
          );
          setLiveTabs(remainingTabs);
        }
      } else {
        const saved = await saveStore(nextStore);
        setStore(saved);
      }

      setQuickSaveOpen(false);
      setActiveTab('workspaces');
      setStatusMsg(
        quickParkAndClose
          ? `Parked "${ws.name}" (${ws.tabs.length} tabs, closed ${parkCount} open tab${parkCount === 1 ? '' : 's'})`
          : `Saved "${ws.name}" (${ws.tabs.length} tabs)`
      );
    } catch (err) {
      setStatusMsg(
        err instanceof Error
          ? `Could not save locally (tabs left open safely): ${err.message}`
          : 'Could not save locally. All open tabs were left untouched.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleUndoPark = async (op: ParkOperation) => {
    if (undoingPark) return;
    setUndoingPark(true);
    try {
      const res = await undoParkOperation(op);
      if (res.ok) {
        const nextStore = markParkOperationUndoneInStore(store, op.id, res.message);
        const saved = await saveStore(nextStore);
        setStore(saved);
      }
      setStatusMsg(res.message);
    } finally {
      setUndoingPark(false);
    }
  };

  const latestCommittedPark = useMemo(
    () => store.parkOperations.find((p) => p.status === 'committed') ?? null,
    [store.parkOperations]
  );

  const handleResume = async (ws: Workspace) => {
    const res = await restoreWorkspace(ws, {
      mode: store.settings.restoreMode,
      skipAlreadyOpenTabs: store.settings.skipAlreadyOpenTabs
    });
    if (res.openedCount > 0) {
      const updated = markWorkspaceOpenedInStore(store, ws.id);
      const saved = await saveStore(updated);
      setStore(saved);
    }
    setStatusMsg(res.message);
  };

  const resolvedTheme = resolveThemeMode(store.settings.theme);

  const handleToggleTheme = async () => {
    const nextTheme = resolvedTheme === 'dark' ? 'light' : 'dark';
    const nextStore: ContextStore = {
      ...store,
      settings: {
        ...store.settings,
        theme: nextTheme
      }
    };
    setStore(nextStore);
    document.documentElement.setAttribute('data-theme', nextTheme);
    await saveStore(nextStore);
  };

  const handleOpenSidePanel = async () => {
    if (isChromeExtensionContext()) {
      await openSidePanelForActiveWindow();
      window.close();
    } else {
      window.open('./sidepanel', '_blank');
    }
  };

  if (loading) {
    return (
      <div className="popup-wrap">
        <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>Loading Context...</span>
      </div>
    );
  }

  const previewTabs = (topSuggestion ? topSuggestion.tabs : focusedTabs).slice(0, 5);
  const extraCount = Math.max(0, (topSuggestion ? topSuggestion.tabs : focusedTabs).length - 5);

  return (
    <div className="popup-wrap">
      <header className="popup-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <ContextLeafLogo size={22} />
          <span className="brand-name" style={{ fontSize: 20 }}>
            Context
          </span>
          <span className="badge" title="Stored locally on your device">
            <Lock size={9} style={{ verticalAlign: 'middle', marginRight: 3 }} />
            Local
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void handleToggleTheme()}
            aria-label={resolvedTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={resolvedTheme === 'dark' ? 'Light theme' : 'Dark theme'}
            style={{ padding: '6px 8px' }}
          >
            {resolvedTheme === 'dark' ? <Sun size={13} /> : <Moon size={13} />}
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void handleOpenSidePanel()}
            title="Open docked Side Panel companion"
            aria-label="Open Side Panel"
            style={{ padding: '6px 8px' }}
          >
            <PanelRight size={13} />
          </button>
          <button type="button" className="btn btn-sm" onClick={() => void handleOpenApp()}>
            Open app
            <ArrowUpRight size={13} />
          </button>
        </div>
      </header>

      <div className="popup-tabs" role="tablist" aria-label="Popup views">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'current'}
          className={`popup-tab-btn ${activeTab === 'current' ? 'active' : ''}`}
          onClick={() => setActiveTab('current')}
        >
          Current Tabs
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'workspaces'}
          className={`popup-tab-btn ${activeTab === 'workspaces' ? 'active' : ''}`}
          onClick={() => setActiveTab('workspaces')}
        >
          My Workspaces ({store.workspaces.length})
        </button>
      </div>

      {statusMsg && (
        <div className="banner banner-success" style={{ marginBottom: 0, padding: '8px 12px', fontSize: 12 }}>
          {statusMsg}
        </div>
      )}

      {latestCommittedPark && (
        <div
          className="banner banner-info"
          style={{ marginBottom: 0, padding: '7px 10px', fontSize: 11.5, justifyContent: 'space-between', gap: 8 }}
        >
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            Parked &ldquo;{latestCommittedPark.workspaceName}&rdquo;
          </span>
          <button
            type="button"
            className="btn btn-xs"
            disabled={undoingPark}
            onClick={() => void handleUndoPark(latestCommittedPark)}
          >
            <RotateCcw size={11} />
            {undoingPark ? 'Reopening...' : 'Undo Park'}
          </button>
        </div>
      )}

      {activeTab === 'current' && (
        <section className="popup-section">
          {permissionDenied ? (
            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
              Tab permission is needed to read current tabs.
              <div style={{ marginTop: 10 }}>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleOpenApp()}>
                  Review permissions
                </button>
              </div>
            </div>
          ) : quickSaveOpen ? (
            <form className="popup-quick-form" onSubmit={handleQuickSaveSubmit}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <div style={{ fontSize: 12.5, fontWeight: 600 }}>
                  Quick save ({(topSuggestion ? topSuggestion.tabs : focusedTabs).length} tabs)
                </div>
                <button
                  type="button"
                  className="btn btn-xs"
                  disabled={drafting}
                  onClick={() => void handleQuickDraft()}
                >
                  <Wand2 size={11} />
                  {drafting ? 'Drafting...' : 'Draft notes'}
                </button>
              </div>
              <input
                type="text"
                className="input"
                placeholder="Workspace name"
                value={quickName}
                onChange={(e) => setQuickName(e.target.value)}
                autoFocus
              />
              <input
                type="text"
                className="input"
                placeholder="Where I left off..."
                value={quickNote}
                onChange={(e) => setQuickNote(e.target.value)}
              />
              <input
                type="text"
                className="input"
                placeholder="Next step..."
                value={quickNext}
                onChange={(e) => setQuickNext(e.target.value)}
              />
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: 'var(--text-secondary)', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={quickParkAndClose}
                  onChange={(e) => setQuickParkAndClose(e.target.checked)}
                />
                <span>Park &amp; close only these tabs after saving</span>
              </label>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, marginTop: 2 }}>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setQuickSaveOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary btn-sm" disabled={saving || !quickName.trim()}>
                  {saving ? 'Saving...' : 'Save workspace'}
                </button>
              </div>
            </form>
          ) : topSuggestion ? (
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11.5, color: 'var(--accent)', fontWeight: 600 }}>
                <Sparkles size={12} />
                <span>Suggested group · {topSuggestion.tabs.length} tabs</span>
              </div>
              <div style={{ fontSize: 14, fontWeight: 600, margin: '4px 0 3px' }}>
                {topSuggestion.suggestedName}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                {topSuggestion.reason}
              </div>

              <div className="popup-favicon-row">
                {previewTabs.map((t, i) => (
                  <span key={`${t.url}-${i}`} className="popup-favicon-chip" title={t.title}>
                    {t.faviconUrl ? (
                      <img src={t.faviconUrl} alt="" style={{ width: 15, height: 15 }} />
                    ) : (
                      (extractDomain(t.url)[0] || '?').toUpperCase()
                    )}
                  </span>
                ))}
                {extraCount > 0 && <span className="popup-favicon-chip">+{extraCount}</span>}
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn btn-primary btn-sm" style={{ flex: 1 }} onClick={handleQuickSaveStart}>
                  Quick save group
                  <ArrowRight size={13} className="btn-arrow" />
                </button>
                <button type="button" className="btn btn-sm" onClick={() => void handleOpenApp('?view=current-tabs')}>
                  Pick tabs
                </button>
              </div>
            </div>
          ) : (
            <div>
              <div style={{ fontSize: 13.5, fontWeight: 600 }}>
                {focusedTabs.length} web tab{focusedTabs.length === 1 ? '' : 's'} open
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', margin: '3px 0 12px' }}>
                Select tabs to save as a workspace with your notes.
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                style={{ width: '100%' }}
                disabled={focusedTabs.length === 0}
                onClick={() => void handleOpenApp('?view=current-tabs')}
              >
                Select tabs to save
                <ArrowRight size={13} className="btn-arrow" />
              </button>
            </div>
          )}
        </section>
      )}

      {/* Always show quick access to recent workspaces when on Workspaces tab or when topSuggestion is absent */}
      {(activeTab === 'workspaces' || recentWorkspaces.length > 0) && (
        <section className="popup-section">
          <div className="section-label" style={{ marginBottom: 8 }}>
            Recent workspaces ({store.workspaces.length})
          </div>

          {recentWorkspaces.length === 0 ? (
            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
              No saved workspaces yet. Save your first task from Current Tabs.
            </div>
          ) : (
            <div>
              {recentWorkspaces.map((ws) => (
                <div key={ws.id} className="popup-ws-item">
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <button
                      type="button"
                      onClick={() => void handleOpenApp(`?workspace=${encodeURIComponent(ws.id)}`)}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        padding: 0,
                        textAlign: 'left',
                        cursor: 'pointer',
                        width: '100%'
                      }}
                    >
                      <div className="popup-ws-title">
                        {ws.name} · <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}>{ws.tabs.length}</span>
                      </div>
                      {ws.nextStep && (
                        <div className="popup-ws-next">Next: {ws.nextStep}</div>
                      )}
                    </button>
                  </div>

                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void handleResume(ws)}
                    title={`Resume ${ws.name}`}
                  >
                    <Play size={11} />
                    Resume
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
