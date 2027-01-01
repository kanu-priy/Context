import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react';
import {
  AutoGroup,
  BrowserRuntimeMode,
  ContextStore,
  GroupCorrections,
  GroupingResult,
  LiveTab,
  NavSection,
  ParkOperation,
  ResolvedThemeMode,
  RestoreResult,
  RestoreRun,
  SavedTab,
  TabGroupSuggestion,
  ThemeMode,
  UserSettings,
  Workspace,
  WorkspaceDetailTab
} from '../types';
import {
  applyGroupToChromeTabs,
  checkIncognitoAccess,
  closeSpecificLiveTabs,
  getRuntimeMode,
  openSidePanelForActiveWindow,
  PermissionDeniedError,
  queryCurrentTabs,
  requestTabsPermission,
  syncPreviewParkedOperations
} from '../../browser/chromeClient';
import { LiveTabInventory } from '../../browser/inventoryStore';
import {
  clearAllLocalData,
  exportStoreToJson,
  getStorageUsageBytes,
  loadStore,
  saveStore,
  StorageUnavailableError,
  subscribeStoreSync
} from '../../storage/storageService';
import { createEmptyStore, parseImportPayload } from '../../storage/schema';
import {
  applyBatchAssignTabs,
  applyDismissGroupSignature,
  applyExcludeTabUrl,
  applyGroupRename,
  applyMergeGroups,
  applyReassignTab,
  applyRestoreExcludedTabUrl,
  applySplitGroupToUnsorted,
  applyToggleGroupLock,
  classifyLiveTabs,
  getTabSelectionKey
} from '../../grouping/similarity';
import {
  addTabsToWorkspaceInStore,
  addWorkspaceToStore,
  appendActivityEvent,
  createCheckpointInStore,
  CreateThreadedWorkspaceInput,
  createThreadedWorkspaceRecord,
  createThreadInWorkspaceInStore,
  CreateWorkspaceInput,
  createWorkspaceRecord,
  deduplicateWorkspaceTabsInStore,
  deleteWorkspaceFromStore,
  dismissRestoreRunInStore,
  markActiveRunsInterruptedInStore,
  markParkOperationUndoneInStore,
  markWorkspaceOpenedInStore,
  moveTabBetweenThreadsInStore,
  promoteThreadToWorkspaceInStore,
  purgeRecoveryRecordInStore,
  recordParkOperationInStore,
  recordPreRestoreSafetyInStore,
  recordRestoreOperationInStore,
  removeTabFromWorkspaceInStore,
  restoreCheckpointInStore,
  restoreRecoveryRecordInStore,
  toggleCheckpointPinInStore,
  toggleSavedTabDoneInStore,
  UpdateWorkspaceDetailsInput,
  updateWorkspaceInStore,
  upsertRestoreRunInStore
} from '../../workspace/workspaceService';
import { computeWorkspaceDrift } from '../../workspace/driftDetector';
import {
  executeJournaledRestore,
  JournaledRestoreInput,
  requestStopRestoreRun,
  restoreSingleTab,
  restoreWorkspace,
  undoParkOperation,
  UndoParkResult
} from '../../workspace/restoreService';
import { createId } from '../../utils/id';
import { normalizeUrlForComparison } from '../../utils/url';

export function resolveThemeMode(mode: ThemeMode): ResolvedThemeMode {
  if (mode === 'dark') return 'dark';
  if (mode === 'light') return 'light';
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
    return 'dark';
  }
  return 'light';
}

export interface ResumePreflightTarget {
  workspace: Workspace;
  initialThreadId?: string;
  initialCheckpointId?: string;
  onlyRemaining?: boolean;
  existingInterruptedRun?: RestoreRun;
}

interface ContextAppValue {
  loading: boolean;
  saving: boolean;
  runtimeMode: BrowserRuntimeMode;
  resolvedTheme: ResolvedThemeMode;
  storageError: string | null;
  permissionDenied: boolean;
  incognitoAllowed: boolean | null;
  store: ContextStore;
  liveTabs: LiveTab[];
  grouping: GroupingResult;
  suggestions: TabGroupSuggestion[];
  dismissedSuggestionIds: Set<string>;
  selectedTabKeys: Set<string>;
  activeNav: NavSection;
  activeWorkspaceId: string | null;
  activeWorkspaceDetailTab: WorkspaceDetailTab;
  activeWorkspace: Workspace | null;
  restoreResult: RestoreResult | null;
  restoringWorkspaceId: string | null;
  activeRestoreRun: RestoreRun | null;
  resumePreflightTarget: ResumePreflightTarget | null;
  recentParkBanner: ParkOperation | null;
  canUndoCorrection: boolean;
  toastMessage: string | null;
  storageBytes: number | null;
  commandPaletteOpen: boolean;
  setCommandPaletteOpen: (open: boolean) => void;
  openResumePreflight: (
    workspace: Workspace,
    opts?: {
      initialThreadId?: string;
      initialCheckpointId?: string;
      onlyRemaining?: boolean;
      existingInterruptedRun?: RestoreRun;
    }
  ) => void;
  closeResumePreflight: () => void;
  runJournaledRestore: (input: JournaledRestoreInput) => Promise<RestoreRun>;
  stopActiveRestoreRun: (runId: string) => void;
  dismissRestoreRun: (runId: string) => Promise<void>;
  dismissParkBanner: () => void;
  setActiveNav: (nav: NavSection) => void;
  setActiveWorkspaceId: (id: string | null) => void;
  setActiveWorkspaceDetailTab: (tab: WorkspaceDetailTab) => void;
  refreshLiveTabs: () => Promise<void>;
  grantTabsPermission: () => Promise<boolean>;
  toggleTabSelection: (key: string) => void;
  selectTabsByKeys: (keys: string[]) => void;
  clearTabSelection: () => void;
  dismissSuggestion: (id: string) => void;
  dismissAutoGroup: (group: AutoGroup) => Promise<void>;
  excludeTab: (tab: LiveTab) => Promise<void>;
  unexcludeTabUrl: (url: string) => Promise<void>;
  undoLastCorrection: () => Promise<void>;
  renameAutoGroup: (group: AutoGroup, newName: string) => Promise<void>;
  toggleLockAutoGroup: (group: AutoGroup) => Promise<void>;
  reassignTabToGroup: (tab: LiveTab, targetGroupName: string) => Promise<void>;
  batchAssignTabs: (assignments: Array<{ tab: LiveTab; groupName: string }>) => Promise<void>;
  mergeAutoGroups: (source: AutoGroup, target: AutoGroup) => Promise<void>;
  splitAutoGroup: (group: AutoGroup) => Promise<void>;
  applyGroupToChrome: (group: AutoGroup) => Promise<void>;
  excludeDomain: (domain: string) => Promise<void>;
  unexcludeDomain: (domain: string) => Promise<void>;
  createWorkspace: (input: CreateWorkspaceInput) => Promise<Workspace | null>;
  createThreadedWorkspace: (input: CreateThreadedWorkspaceInput) => Promise<Workspace | null>;
  parkWorkspace: (input: {
    name: string;
    contextNote: string;
    nextStep: string;
    tabs: LiveTab[];
    groupsToSave?: AutoGroup[];
    existingWorkspaceId?: string;
  }) => Promise<{ workspace: Workspace; parkOperation: ParkOperation } | null>;
  undoPark: (parkId: string) => Promise<UndoParkResult>;
  foldDriftedTabs: (workspaceId: string) => Promise<number>;
  updateWorkspace: (id: string, patch: UpdateWorkspaceDetailsInput) => Promise<boolean>;
  addTabsToWorkspace: (workspaceId: string, tabs: LiveTab[], targetThreadId?: string) => Promise<boolean>;
  removeTabFromWorkspace: (workspaceId: string, tabId: string) => Promise<boolean>;
  toggleSavedTabDone: (workspaceId: string, tabId: string) => Promise<boolean>;
  deduplicateWorkspace: (workspaceId: string) => Promise<number>;
  createThread: (workspaceId: string, name: string) => Promise<boolean>;
  moveTabThread: (workspaceId: string, tabId: string, targetThreadId?: string) => Promise<boolean>;
  promoteThreadToWorkspace: (workspaceId: string, threadId: string) => Promise<Workspace | null>;
  createCheckpoint: (workspaceId: string, label?: string) => Promise<boolean>;
  restoreCheckpoint: (workspaceId: string, checkpointId: string) => Promise<boolean>;
  toggleCheckpointPin: (workspaceId: string, checkpointId: string) => Promise<boolean>;
  deleteWorkspace: (workspaceId: string) => Promise<boolean>;
  restoreFromRecovery: (recoveryId: string) => Promise<Workspace | null>;
  purgeRecovery: (recoveryId: string) => Promise<void>;
  captureLiveRecoverySnapshot: () => Promise<boolean>;
  resumeWorkspace: (
    workspace: Workspace,
    opts?: { onlyRemaining?: boolean; threadId?: string; applyChromeTabGroups?: boolean }
  ) => Promise<RestoreResult>;
  openSavedTab: (tab: SavedTab) => Promise<{ ok: boolean; reason?: string }>;
  openSidePanel: () => Promise<boolean>;
  clearRestoreResult: () => void;
  updateSettings: (patch: Partial<UserSettings>) => Promise<void>;
  completeOnboarding: (requestPerms: boolean) => Promise<void>;
  exportData: () => string;
  importData: (jsonText: string, mode: 'merge' | 'replace') => Promise<{ ok: boolean; error?: string; count?: number }>;
  wipeAllData: () => Promise<void>;
  clearToast: () => void;
  showToast: (msg: string) => void;
}

const ContextAppContext = createContext<ContextAppValue | null>(null);

export const ContextAppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [runtimeMode, setRuntimeMode] = useState<BrowserRuntimeMode>(() => getRuntimeMode());
  const [storageError, setStorageError] = useState<string | null>(null);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [incognitoAllowed, setIncognitoAllowed] = useState<boolean | null>(null);
  const [store, setStore] = useState<ContextStore>(() => createEmptyStore());
  const [liveTabs, setLiveTabs] = useState<LiveTab[]>([]);
  const [dismissedSuggestionIds, setDismissedSuggestionIds] = useState<Set<string>>(() => new Set());
  const [selectedTabKeys, setSelectedTabKeys] = useState<Set<string>>(() => new Set());
  const [activeNav, setActiveNavState] = useState<NavSection>('current-tabs');
  const [activeWorkspaceId, setActiveWorkspaceIdState] = useState<string | null>(null);
  const [activeWorkspaceDetailTab, setActiveWorkspaceDetailTabState] =
    useState<WorkspaceDetailTab>('overview');
  const setActiveWorkspaceDetailTab = useCallback((tab: WorkspaceDetailTab) => {
    setActiveWorkspaceDetailTabState(tab === 'map' ? 'overview' : tab);
  }, []);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [restoreResult, setRestoreResult] = useState<RestoreResult | null>(null);
  const [restoringWorkspaceId, setRestoringWorkspaceId] = useState<string | null>(null);
  const [activeRestoreRun, setActiveRestoreRun] = useState<RestoreRun | null>(null);
  const [resumePreflightTarget, setResumePreflightTarget] = useState<ResumePreflightTarget | null>(null);
  const [recentParkBanner, setRecentParkBanner] = useState<ParkOperation | null>(null);
  const [correctionUndoStack, setCorrectionUndoStack] = useState<GroupCorrections[]>([]);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [storageBytes, setStorageBytes] = useState<number | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const inventoryRef = useRef<LiveTabInventory>(new LiveTabInventory());
  const debounceCommitRef = useRef<number | null>(null);
  const lastGroupingInputsRef = useRef<{
    structKey: string;
    workspaces: Workspace[];
    corrections: GroupCorrections;
  } | null>(null);
  const storeRef = useRef<ContextStore>(store);

  useEffect(() => {
    storeRef.current = store;
  }, [store]);

  const setActiveWorkspaceId = useCallback((id: string | null) => {
    setActiveWorkspaceIdState(id);
    if (!id) setActiveWorkspaceDetailTab('overview');
  }, [setActiveWorkspaceDetailTab]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 3200);
  }, []);

  const clearToast = useCallback(() => {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToastMessage(null);
  }, []);

  const refreshStorageBytes = useCallback(async () => {
    const bytes = await getStorageUsageBytes();
    setStorageBytes(bytes);
  }, []);

  const commitInventorySnapshot = useCallback((nextTabs: LiveTab[], immediate = false) => {
    const apply = () => {
      setLiveTabs(nextTabs);
      const validKeys = new Set(nextTabs.map(getTabSelectionKey));
      setSelectedTabKeys((prev) => {
        if (prev.size === 0) return prev;
        const next = new Set<string>();
        for (const k of prev) {
          if (validKeys.has(k)) next.add(k);
        }
        return next;
      });
    };

    if (debounceCommitRef.current) {
      window.clearTimeout(debounceCommitRef.current);
      debounceCommitRef.current = null;
    }

    if (immediate) {
      apply();
    } else {
      debounceCommitRef.current = window.setTimeout(apply, 180);
    }
  }, []);

  const refreshLiveTabs = useCallback(
    async (excludedOverride?: string[], settingsOverride?: UserSettings) => {
      const s = settingsOverride ?? storeRef.current.settings;
      const excluded = excludedOverride ?? s.excludedDomains;
      const opts = {
        includeIncognito: s.incognitoOptIn,
        includeContextSurface: s.showContextTabInLiveDesk
      };
      try {
        const result = await queryCurrentTabs(excluded, opts);
        setRuntimeMode(result.mode);
        const reconciled = inventoryRef.current.reconcile(result.tabs, excluded, opts);
        commitInventorySnapshot(reconciled, true);
        setPermissionDenied(false);
      } catch (err) {
        if (err instanceof PermissionDeniedError) {
          setPermissionDenied(true);
          setLiveTabs([]);
        }
      }
    },
    [commitInventorySnapshot]
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        let loaded = await loadStore();
        if (cancelled) return;
        const checkedInterrupted = markActiveRunsInterruptedInStore(loaded);
        if (checkedInterrupted !== loaded) {
          loaded = await saveStore(checkedInterrupted);
        }
        setStore(loaded);
        storeRef.current = loaded;
        inventoryRef.current.setExcludedDomains(loaded.settings.excludedDomains);
        inventoryRef.current.setOptions({
          includeIncognito: loaded.settings.incognitoOptIn,
          includeContextSurface: loaded.settings.showContextTabInLiveDesk
        });
        setStorageError(null);
        await refreshStorageBytes();

        const incog = await checkIncognitoAccess();
        if (!cancelled) setIncognitoAllowed(incog);

        const params = new URLSearchParams(window.location.search);
        const targetWorkspaceId = params.get('workspace');
        const targetNav = params.get('view') as NavSection | null;
        if (targetWorkspaceId && loaded.workspaces.some((w) => w.id === targetWorkspaceId)) {
          setActiveNavState('workspaces');
          setActiveWorkspaceIdState(targetWorkspaceId);
        } else if (
          targetNav === 'workspaces' ||
          targetNav === 'settings' ||
          targetNav === 'recovery' ||
          targetNav === 'current-tabs'
        ) {
          setActiveNavState(targetNav);
        }

        syncPreviewParkedOperations(loaded.parkOperations);

        if (!loaded.settings.discoveryPaused) {
          await refreshLiveTabs(loaded.settings.excludedDomains, loaded.settings);
        }
      } catch (err) {
        if (cancelled) return;
        setStorageError(
          err instanceof StorageUnavailableError
            ? err.message
            : 'Local storage could not be accessed.'
        );
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [refreshLiveTabs, refreshStorageBytes]);

  // Keep multiple open surfaces synced when Popup / Side Panel writes to local store
  useEffect(() => {
    return subscribeStoreSync(() => {
      void (async () => {
        try {
          const fresh = await loadStore();
          setStore(fresh);
          storeRef.current = fresh;
        } catch {
          // Ignore passive sync errors
        }
      })();
    });
  }, []);

  const resolvedTheme = useMemo(
    () => resolveThemeMode(store.settings.theme),
    [store.settings.theme]
  );

  useEffect(() => {
    document.documentElement.setAttribute('data-palette', store.settings.themePalette);
    document.documentElement.setAttribute('data-theme', resolvedTheme);
    document.documentElement.setAttribute('data-density', store.settings.uiDensity ?? 'comfortable');
  }, [resolvedTheme, store.settings.themePalette, store.settings.uiDensity]);

  // Global Cmd/Ctrl+K shortcut listener for Command Palette
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Incremental live Chrome tab & window synchronization (350ms debounced updates)
  useEffect(() => {
    if (typeof chrome === 'undefined' || !chrome.tabs?.onCreated) return;
    if (store.settings.discoveryPaused) return;

    const handleCreated = (tab: chrome.tabs.Tab) => {
      const next = inventoryRef.current.upsertChromeTab(tab);
      if (next) commitInventorySnapshot(next, false);
    };

    const handleUpdated = (_tabId: number, changeInfo: chrome.tabs.TabChangeInfo, tab: chrome.tabs.Tab) => {
      if (!changeInfo.url && !changeInfo.title && changeInfo.pinned === undefined && changeInfo.groupId === undefined) {
        return;
      }
      const next = inventoryRef.current.upsertChromeTab(tab);
      if (next) commitInventorySnapshot(next, false);
    };

    const handleMoved = (tabId: number, moveInfo: chrome.tabs.TabMoveInfo) => {
      const next = inventoryRef.current.applyMoved(tabId, moveInfo.windowId, moveInfo.toIndex);
      if (next) commitInventorySnapshot(next, false);
    };

    const handleActivated = (activeInfo: chrome.tabs.TabActiveInfo) => {
      const next = inventoryRef.current.applyActivated(activeInfo.tabId, activeInfo.windowId);
      if (next) commitInventorySnapshot(next, false);
    };

    const handleRemoved = (tabId: number) => {
      const next = inventoryRef.current.removeTab(tabId);
      if (next) commitInventorySnapshot(next, false);
    };

    const handleAttached = () => {
      void refreshLiveTabs();
    };

    const handleWindowRemoved = (windowId: number) => {
      const next = inventoryRef.current.removeWindow(windowId);
      if (next) commitInventorySnapshot(next, false);
    };

    const handleWindowFocus = (windowId: number) => {
      const next = inventoryRef.current.applyWindowFocus(windowId);
      if (next) commitInventorySnapshot(next, false);
    };

    chrome.tabs.onCreated.addListener(handleCreated);
    chrome.tabs.onUpdated.addListener(handleUpdated);
    chrome.tabs.onMoved?.addListener(handleMoved);
    chrome.tabs.onActivated?.addListener(handleActivated);
    chrome.tabs.onRemoved.addListener(handleRemoved);
    chrome.tabs.onAttached?.addListener(handleAttached);
    chrome.windows?.onRemoved?.addListener(handleWindowRemoved);
    chrome.windows?.onFocusChanged?.addListener(handleWindowFocus);

    return () => {
      chrome.tabs.onCreated.removeListener(handleCreated);
      chrome.tabs.onUpdated.removeListener(handleUpdated);
      chrome.tabs.onMoved?.removeListener(handleMoved);
      chrome.tabs.onActivated?.removeListener(handleActivated);
      chrome.tabs.onRemoved.removeListener(handleRemoved);
      chrome.tabs.onAttached?.removeListener(handleAttached);
      chrome.windows?.onRemoved?.removeListener(handleWindowRemoved);
      chrome.windows?.onFocusChanged?.removeListener(handleWindowFocus);
    };
  }, [commitInventorySnapshot, refreshLiveTabs, store.settings.discoveryPaused]);

  const persistStore = useCallback(
    async (nextStore: ContextStore): Promise<ContextStore | null> => {
      setSaving(true);
      try {
        const saved = await saveStore(nextStore);
        setStore(saved);
        storeRef.current = saved;
        setStorageError(null);
        await refreshStorageBytes();
        return saved;
      } catch (err) {
        const msg =
          err instanceof StorageUnavailableError
            ? err.message
            : 'Failed to persist changes to local storage.';
        setStorageError(msg);
        showToast(msg);
        return null;
      } finally {
        setSaving(false);
      }
    },
    [refreshStorageBytes, showToast]
  );

  const setActiveNav = useCallback(
    (nav: NavSection) => {
      setActiveNavState(nav);
      setActiveWorkspaceId(null);
    },
    [setActiveWorkspaceId]
  );

  const grantTabsPermission = useCallback(async () => {
    const granted = await requestTabsPermission();
    if (granted) {
      setPermissionDenied(false);
      await refreshLiveTabs();
      showToast('Tab permission granted.');
    } else {
      setPermissionDenied(true);
      showToast('Tab permission was not granted.');
    }
    return granted;
  }, [refreshLiveTabs, showToast]);

  const toggleTabSelection = useCallback((key: string) => {
    setSelectedTabKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const selectTabsByKeys = useCallback((keys: string[]) => {
    setSelectedTabKeys(new Set(keys));
  }, []);

  const clearTabSelection = useCallback(() => {
    setSelectedTabKeys(new Set());
  }, []);

  const dismissSuggestion = useCallback((id: string) => {
    setDismissedSuggestionIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  }, []);

  const [grouping, setGrouping] = useState<GroupingResult>(() => ({
    groups: [],
    unsortedTabs: [],
    restrictedTabs: [],
    excludedTabs: [],
    suggestedMatches: []
  }));

  useEffect(() => {
    const structKey = liveTabs
      .map(
        (t) =>
          `${t.chromeTabId ?? t.position}:${t.windowId}:${t.title}:${t.url}:${t.nativeGroupId ?? -1}:${t.isExcluded ? 1 : 0}`
      )
      .join('\n');
    const prevInputs = lastGroupingInputsRef.current;
    if (
      prevInputs &&
      prevInputs.structKey === structKey &&
      prevInputs.workspaces === store.workspaces &&
      prevInputs.corrections === store.groupCorrections
    ) {
      return;
    }
    lastGroupingInputsRef.current = {
      structKey,
      workspaces: store.workspaces,
      corrections: store.groupCorrections
    };
    setGrouping((prev) =>
      classifyLiveTabs(liveTabs, store.workspaces, store.groupCorrections, prev)
    );
  }, [liveTabs, store.workspaces, store.groupCorrections]);

  const suggestions: TabGroupSuggestion[] = useMemo(() => {
    return grouping.groups.map((g) => ({
      id: g.id,
      suggestedName: g.name,
      reason: g.reason,
      signals: g.signals,
      tabKeys: g.tabKeys,
      tabs: g.tabs,
      score: g.score
    }));
  }, [grouping.groups]);

  const renameAutoGroup = useCallback(
    async (group: AutoGroup, newName: string) => {
      setCorrectionUndoStack((prev) => [store.groupCorrections, ...prev].slice(0, 12));
      const nextCorrections = applyGroupRename(store.groupCorrections, group, newName);
      const nextStore = appendActivityEvent(
        { ...store, groupCorrections: nextCorrections },
        { eventType: 'group_corrected', summary: `Renamed live cluster to "${newName.trim()}"` }
      );
      await persistStore(nextStore);
      showToast(`Renamed group to "${newName.trim()}"`);
    },
    [persistStore, showToast, store]
  );

  const toggleLockAutoGroup = useCallback(
    async (group: AutoGroup) => {
      setCorrectionUndoStack((prev) => [store.groupCorrections, ...prev].slice(0, 12));
      const nextCorrections = applyToggleGroupLock(store.groupCorrections, group);
      await persistStore({ ...store, groupCorrections: nextCorrections });
      showToast(group.locked ? `Unlocked "${group.name}"` : `Locked "${group.name}"`);
    },
    [persistStore, showToast, store]
  );

  const reassignTabToGroup = useCallback(
    async (tab: LiveTab, targetGroupName: string) => {
      setCorrectionUndoStack((prev) => [store.groupCorrections, ...prev].slice(0, 12));
      const nextCorrections = applyReassignTab(store.groupCorrections, tab, targetGroupName);
      await persistStore({ ...store, groupCorrections: nextCorrections });
      showToast(
        targetGroupName === '__UNSORTED__'
          ? `Moved "${tab.title}" to Unsorted`
          : `Moved tab to "${targetGroupName}"`
      );
    },
    [persistStore, showToast, store]
  );

  const batchAssignTabs = useCallback(
    async (assignments: Array<{ tab: LiveTab; groupName: string }>) => {
      if (assignments.length === 0) return;
      setCorrectionUndoStack((prev) => [store.groupCorrections, ...prev].slice(0, 12));
      const nextCorrections = applyBatchAssignTabs(store.groupCorrections, assignments);
      const nextStore = appendActivityEvent(
        { ...store, groupCorrections: nextCorrections },
        {
          eventType: 'group_corrected',
          summary: `Organized ${assignments.length} tab(s) into groups`
        }
      );
      await persistStore(nextStore);
      setSelectedTabKeys(new Set());
      showToast(`Organized ${assignments.length} tab${assignments.length === 1 ? '' : 's'} into groups`);
    },
    [persistStore, showToast, store]
  );

  const mergeAutoGroups = useCallback(
    async (source: AutoGroup, target: AutoGroup) => {
      setCorrectionUndoStack((prev) => [store.groupCorrections, ...prev].slice(0, 12));
      const nextCorrections = applyMergeGroups(store.groupCorrections, source, target);
      await persistStore({ ...store, groupCorrections: nextCorrections });
      showToast(`Merged "${source.name}" into "${target.name}"`);
    },
    [persistStore, showToast, store]
  );

  const splitAutoGroup = useCallback(
    async (group: AutoGroup) => {
      setCorrectionUndoStack((prev) => [store.groupCorrections, ...prev].slice(0, 12));
      const nextCorrections = applySplitGroupToUnsorted(store.groupCorrections, group);
      await persistStore({ ...store, groupCorrections: nextCorrections });
      showToast(`Split "${group.name}" to Unsorted`);
    },
    [persistStore, showToast, store]
  );

  const dismissAutoGroup = useCallback(
    async (group: AutoGroup) => {
      setCorrectionUndoStack((prev) => [store.groupCorrections, ...prev].slice(0, 12));
      const nextCorrections = applyDismissGroupSignature(
        store.groupCorrections,
        group.signature,
        group.tabs
      );
      await persistStore({ ...store, groupCorrections: nextCorrections });
      showToast(`Dismissed "${group.name}" suggestion to Unsorted`);
    },
    [persistStore, showToast, store]
  );

  const excludeTab = useCallback(
    async (tab: LiveTab) => {
      setCorrectionUndoStack((prev) => [store.groupCorrections, ...prev].slice(0, 12));
      const nextCorrections = applyExcludeTabUrl(store.groupCorrections, tab.url);
      await persistStore({ ...store, groupCorrections: nextCorrections });
      showToast(`Excluded "${tab.title}" from automatic grouping`);
    },
    [persistStore, showToast, store]
  );

  const unexcludeTabUrl = useCallback(
    async (url: string) => {
      const nextCorrections = applyRestoreExcludedTabUrl(store.groupCorrections, url);
      await persistStore({ ...store, groupCorrections: nextCorrections });
      showToast('Restored tab to Live Desk grouping');
    },
    [persistStore, showToast, store]
  );

  const undoLastCorrection = useCallback(async () => {
    const previous = correctionUndoStack[0];
    if (!previous) return;
    setCorrectionUndoStack((prev) => prev.slice(1));
    await persistStore({ ...store, groupCorrections: previous });
    showToast('Undid last group correction');
  }, [correctionUndoStack, persistStore, showToast, store]);

  const applyGroupToChrome = useCallback(
    async (group: AutoGroup) => {
      const res = await applyGroupToChromeTabs(group.name, group.tabs);
      if (res.ok) {
        showToast(`Applied "${group.name}" (${res.groupedCount} tabs) to Chrome Tab Groups`);
        await refreshLiveTabs();
      } else {
        showToast(res.reason || 'Could not apply Chrome Tab Group.');
      }
    },
    [refreshLiveTabs, showToast]
  );

  const excludeDomain = useCallback(
    async (domain: string) => {
      const clean = domain.trim().toLowerCase().replace(/^www\./, '');
      if (!clean) return;
      const nextExcluded = Array.from(new Set([...store.settings.excludedDomains, clean]));
      const nextStore: ContextStore = {
        ...store,
        settings: { ...store.settings, excludedDomains: nextExcluded }
      };
      const saved = await persistStore(nextStore);
      if (saved) {
        inventoryRef.current.setExcludedDomains(nextExcluded);
        await refreshLiveTabs(nextExcluded, saved.settings);
        showToast(`Excluded ${clean} from automatic grouping`);
      }
    },
    [persistStore, refreshLiveTabs, showToast, store]
  );

  const unexcludeDomain = useCallback(
    async (domain: string) => {
      const clean = domain.trim().toLowerCase().replace(/^www\./, '');
      const nextExcluded = store.settings.excludedDomains.filter((d) => d !== clean);
      const nextStore: ContextStore = {
        ...store,
        settings: { ...store.settings, excludedDomains: nextExcluded }
      };
      const saved = await persistStore(nextStore);
      if (saved) {
        inventoryRef.current.setExcludedDomains(nextExcluded);
        await refreshLiveTabs(nextExcluded, saved.settings);
        showToast(`Restored ${clean} to discovery`);
      }
    },
    [persistStore, refreshLiveTabs, showToast, store]
  );

  const createWorkspace = useCallback(
    async (input: CreateWorkspaceInput): Promise<Workspace | null> => {
      const record = createWorkspaceRecord(input);
      const nextStore = addWorkspaceToStore(store, record);
      const persisted = await persistStore(nextStore);
      if (!persisted) return null;
      setSelectedTabKeys(new Set());
      showToast(`Saved "${record.name}"`);
      return record;
    },
    [persistStore, showToast, store]
  );

  const createThreadedWorkspace = useCallback(
    async (input: CreateThreadedWorkspaceInput): Promise<Workspace | null> => {
      const record = createThreadedWorkspaceRecord(input);
      const nextStore = addWorkspaceToStore(store, record);
      const persisted = await persistStore(nextStore);
      if (!persisted) return null;
      setSelectedTabKeys(new Set());
      showToast(`Saved "${record.name}" (${record.threads?.length ?? 1} thread(s))`);
      return record;
    },
    [persistStore, showToast, store]
  );

  const parkWorkspace = useCallback(
    async (input: {
      name: string;
      contextNote: string;
      nextStep: string;
      tabs: LiveTab[];
      groupsToSave?: AutoGroup[];
      existingWorkspaceId?: string;
    }): Promise<{ workspace: Workspace; parkOperation: ParkOperation } | null> => {
      const tabsToPark =
        input.groupsToSave && input.groupsToSave.length > 0
          ? input.groupsToSave.flatMap((g) => g.tabs)
          : input.tabs;
      if (tabsToPark.length === 0) return null;

      // 1. Commit workspace + initial checkpoint first cleanly (never close before commit succeeds!)
      let workingStore = store;
      let targetWs: Workspace | undefined;
      if (input.existingWorkspaceId) {
        workingStore = addTabsToWorkspaceInStore(workingStore, input.existingWorkspaceId, tabsToPark);
        targetWs = workingStore.workspaces.find((w) => w.id === input.existingWorkspaceId);
      } else if (input.groupsToSave && input.groupsToSave.length > 0) {
        targetWs = createThreadedWorkspaceRecord({
          name: input.name,
          contextNote: input.contextNote,
          nextStep: input.nextStep,
          groups: input.groupsToSave
        });
        workingStore = addWorkspaceToStore(workingStore, targetWs);
      } else {
        targetWs = createWorkspaceRecord({
          name: input.name,
          contextNote: input.contextNote,
          nextStep: input.nextStep,
          tabs: tabsToPark
        });
        workingStore = addWorkspaceToStore(workingStore, targetWs);
      }

      if (!targetWs) return null;

      const threadIdByUrl: Record<string, string> = {};
      for (const st of targetWs.tabs) {
        if (st.threadId) {
          threadIdByUrl[normalizeUrlForComparison(st.url)] = st.threadId;
        }
      }

      // 2. Persist durable Park operation + recovery snapshot BEFORE closing tabs
      const { store: withParkJournal, parkOperation } = recordParkOperationInStore(workingStore, {
        workspaceId: targetWs.id,
        workspaceName: targetWs.name,
        checkpointId: targetWs.checkpoints?.[0]?.id,
        tabs: tabsToPark,
        closedTabCount: tabsToPark.filter((t) => !t.isRestricted && !t.isInternal).length,
        threadIdByUrl
      });

      const saved = await persistStore(withParkJournal);
      if (!saved) {
        // Storage write failed: abort closing any tabs!
        return null;
      }

      // 3. Only close specifically saved tabs now that save + park journal are committed
      await closeSpecificLiveTabs(tabsToPark);
      setSelectedTabKeys(new Set());
      setRecentParkBanner(parkOperation);
      await refreshLiveTabs();
      showToast(`Parked "${targetWs.name}" safely. Use Undo Park anytime to reopen.`);
      return { workspace: targetWs, parkOperation };
    },
    [persistStore, refreshLiveTabs, showToast, store]
  );

  const undoPark = useCallback(
    async (parkId: string): Promise<UndoParkResult> => {
      const targetOp = (store.parkOperations ?? []).find((p) => p.id === parkId);
      if (!targetOp) {
        return {
          ok: false,
          reopenedCount: 0,
          skippedDuplicateCount: 0,
          replacementWindowUsed: false,
          message: 'Park record not found.'
        };
      }

      const res = await undoParkOperation(targetOp);
      if (res.ok && !res.alreadyUndone) {
        const nextStore = markParkOperationUndoneInStore(store, parkId, res.message);
        await persistStore(nextStore);
        setRecentParkBanner(null);
        await refreshLiveTabs();
      } else if (res.alreadyUndone) {
        setRecentParkBanner(null);
      }
      showToast(res.message);
      return res;
    },
    [persistStore, refreshLiveTabs, showToast, store]
  );

  const dismissParkBanner = useCallback(() => {
    setRecentParkBanner(null);
  }, []);

  const foldDriftedTabs = useCallback(
    async (workspaceId: string): Promise<number> => {
      const ws = store.workspaces.find((w) => w.id === workspaceId);
      if (!ws) return 0;
      const drift = computeWorkspaceDrift(ws, liveTabs);
      if (drift.newRelatedTabs.length === 0) {
        showToast('No new drifted tabs found to fold.');
        return 0;
      }
      let nextStore = addTabsToWorkspaceInStore(store, workspaceId, drift.newRelatedTabs);
      nextStore = appendActivityEvent(nextStore, {
        eventType: 'drift_folded',
        entityId: workspaceId,
        summary: `Folded ${drift.newRelatedTabs.length} drifted live tab(s) into "${ws.name}"`
      });
      const saved = await persistStore(nextStore);
      if (!saved) return 0;
      showToast(`Added ${drift.newRelatedTabs.length} new related tab(s) to "${ws.name}"`);
      return drift.newRelatedTabs.length;
    },
    [liveTabs, persistStore, showToast, store]
  );

  const updateWorkspace = useCallback(
    async (id: string, patch: UpdateWorkspaceDetailsInput): Promise<boolean> => {
      let nextStore = store;
      if (store.settings.autoCheckpoints) {
        nextStore = createCheckpointInStore(nextStore, id, 'Auto-checkpoint before edit', Date.now(), 'auto_interval');
      }
      nextStore = updateWorkspaceInStore(nextStore, id, patch);
      const persisted = await persistStore(nextStore);
      if (!persisted) return false;
      showToast('Workspace updated');
      return true;
    },
    [persistStore, showToast, store]
  );

  const addTabsToWorkspace = useCallback(
    async (workspaceId: string, tabs: LiveTab[], targetThreadId?: string): Promise<boolean> => {
      const nextStore = addTabsToWorkspaceInStore(store, workspaceId, tabs, Date.now(), targetThreadId);
      const persisted = await persistStore(nextStore);
      if (!persisted) return false;
      showToast(`Added ${tabs.length} tab${tabs.length === 1 ? '' : 's'} to workspace`);
      return true;
    },
    [persistStore, showToast, store]
  );

  const removeTabFromWorkspace = useCallback(
    async (workspaceId: string, tabId: string): Promise<boolean> => {
      const nextStore = removeTabFromWorkspaceInStore(store, workspaceId, tabId);
      const persisted = await persistStore(nextStore);
      if (!persisted) return false;
      showToast('Removed tab from workspace');
      return true;
    },
    [persistStore, showToast, store]
  );

  const toggleSavedTabDone = useCallback(
    async (workspaceId: string, tabId: string): Promise<boolean> => {
      const nextStore = toggleSavedTabDoneInStore(store, workspaceId, tabId);
      const persisted = await persistStore(nextStore);
      return Boolean(persisted);
    },
    [persistStore, store]
  );

  const deduplicateWorkspace = useCallback(
    async (workspaceId: string): Promise<number> => {
      const { store: nextStore, removedCount } = deduplicateWorkspaceTabsInStore(store, workspaceId);
      if (removedCount === 0) {
        showToast('No duplicate URLs found in workspace');
        return 0;
      }
      await persistStore(nextStore);
      showToast(`Removed ${removedCount} duplicate tab${removedCount === 1 ? '' : 's'}`);
      return removedCount;
    },
    [persistStore, showToast, store]
  );

  const createThread = useCallback(
    async (workspaceId: string, name: string): Promise<boolean> => {
      const nextStore = createThreadInWorkspaceInStore(store, workspaceId, name);
      const persisted = await persistStore(nextStore);
      if (!persisted) return false;
      showToast(`Added thread "${name.trim()}"`);
      return true;
    },
    [persistStore, showToast, store]
  );

  const moveTabThread = useCallback(
    async (workspaceId: string, tabId: string, targetThreadId?: string): Promise<boolean> => {
      const nextStore = moveTabBetweenThreadsInStore(store, workspaceId, tabId, targetThreadId);
      const persisted = await persistStore(nextStore);
      if (!persisted) return false;
      showToast('Moved tab between threads');
      return true;
    },
    [persistStore, showToast, store]
  );

  const promoteThreadToWorkspace = useCallback(
    async (workspaceId: string, threadId: string): Promise<Workspace | null> => {
      const { store: nextStore, createdWorkspace } = promoteThreadToWorkspaceInStore(store, workspaceId, threadId);
      if (!createdWorkspace) return null;
      const persisted = await persistStore(nextStore);
      if (!persisted) return null;
      showToast(`Promoted "${createdWorkspace.name}" to a standalone Workspace`);
      return createdWorkspace;
    },
    [persistStore, showToast, store]
  );

  const createCheckpoint = useCallback(
    async (workspaceId: string, label = ''): Promise<boolean> => {
      let nextStore = createCheckpointInStore(store, workspaceId, label, Date.now(), 'manual');
      nextStore = appendActivityEvent(nextStore, {
        eventType: 'checkpoint_created',
        entityId: workspaceId,
        summary: `Saved checkpoint ${label.trim() ? `"${label.trim()}"` : ''}`
      });
      const persisted = await persistStore(nextStore);
      if (!persisted) return false;
      showToast('Saved workspace checkpoint');
      return true;
    },
    [persistStore, showToast, store]
  );

  const restoreCheckpoint = useCallback(
    async (workspaceId: string, checkpointId: string): Promise<boolean> => {
      const nextStore = restoreCheckpointInStore(store, workspaceId, checkpointId);
      const persisted = await persistStore(nextStore);
      if (!persisted) return false;
      showToast('Restored workspace to selected checkpoint');
      return true;
    },
    [persistStore, showToast, store]
  );

  const toggleCheckpointPin = useCallback(
    async (workspaceId: string, checkpointId: string): Promise<boolean> => {
      const nextStore = toggleCheckpointPinInStore(store, workspaceId, checkpointId);
      const persisted = await persistStore(nextStore);
      return Boolean(persisted);
    },
    [persistStore, store]
  );

  const deleteWorkspace = useCallback(
    async (workspaceId: string): Promise<boolean> => {
      const target = store.workspaces.find((w) => w.id === workspaceId);
      const nextStore = deleteWorkspaceFromStore(store, workspaceId);
      const persisted = await persistStore(nextStore);
      if (!persisted) return false;
      if (activeWorkspaceId === workspaceId) {
        setActiveWorkspaceId(null);
      }
      showToast(target ? `Moved "${target.name}" to Recovery` : 'Workspace moved to Recovery');
      return true;
    },
    [activeWorkspaceId, persistStore, setActiveWorkspaceId, showToast, store]
  );

  const restoreFromRecovery = useCallback(
    async (recoveryId: string): Promise<Workspace | null> => {
      const { store: nextStore, restoredWorkspace } = restoreRecoveryRecordInStore(store, recoveryId);
      if (!restoredWorkspace) return null;
      const persisted = await persistStore(nextStore);
      if (!persisted) return null;
      showToast(`Recovered "${restoredWorkspace.name}"`);
      return restoredWorkspace;
    },
    [persistStore, showToast, store]
  );

  const purgeRecovery = useCallback(
    async (recoveryId: string) => {
      const nextStore = purgeRecoveryRecordInStore(store, recoveryId);
      await persistStore(nextStore);
      showToast('Removed recovery snapshot permanently');
    },
    [persistStore, showToast, store]
  );

  const captureLiveRecoverySnapshot = useCallback(async () => {
    const saveable = liveTabs.filter((t) => !t.isRestricted && !t.isExcluded && !t.incognito);
    if (saveable.length === 0) {
      showToast('No active web tabs available to snapshot');
      return false;
    }
    const rec = {
      id: createId(),
      recordType: 'rolling_crash_guard' as const,
      label: `Manual live snapshot (${saveable.length} tabs)`,
      tabCount: saveable.length,
      liveTabsSnapshot: saveable.map((t) => ({
        title: t.title,
        url: t.url,
        domain: t.domain,
        faviconUrl: t.faviconUrl,
        pinned: t.pinned,
        windowIndex: t.windowIndex
      })),
      createdAt: Date.now(),
      expiresAt: null
    };
    const nextStore: ContextStore = {
      ...store,
      recoveryRecords: [rec, ...store.recoveryRecords].slice(0, 40)
    };
    const persisted = await persistStore(nextStore);
    if (!persisted) return false;
    showToast(`Captured recovery snapshot (${saveable.length} tabs)`);
    return true;
  }, [liveTabs, persistStore, showToast, store]);

  const resumeWorkspace = useCallback(
    async (
      workspace: Workspace,
      opts?: { onlyRemaining?: boolean; threadId?: string; applyChromeTabGroups?: boolean }
    ): Promise<RestoreResult> => {
      setRestoringWorkspaceId(workspace.id);
      setRestoreResult({
        workspaceId: workspace.id,
        workspaceName: workspace.name,
        status: 'restoring',
        openedCount: 0,
        skippedDuplicateCount: 0,
        failedTabs: [],
        message: `Restoring "${workspace.name}"...`
      });

      const result = await restoreWorkspace(workspace, {
        mode: store.settings.restoreMode,
        skipAlreadyOpenTabs: store.settings.skipAlreadyOpenTabs,
        onlyRemaining: opts?.onlyRemaining,
        threadId: opts?.threadId,
        applyChromeTabGroups: opts?.applyChromeTabGroups
      });

      setRestoreResult(result);
      setRestoringWorkspaceId(null);

      let updated = recordPreRestoreSafetyInStore(store, workspace);
      updated = recordRestoreOperationInStore(updated, {
        workspaceId: workspace.id,
        workspaceName: workspace.name,
        threadId: opts?.threadId,
        mode: store.settings.restoreMode,
        onlyRemaining: Boolean(opts?.onlyRemaining),
        openedCount: result.openedCount,
        skippedDuplicateCount: result.skippedDuplicateCount,
        failedTabs: result.failedTabs,
        targetWindowId: result.targetWindowId,
        executedAt: Date.now()
      });
      if (result.openedCount > 0) {
        updated = markWorkspaceOpenedInStore(updated, workspace.id);
      }
      await persistStore(updated);
      return result;
    },
    [persistStore, store]
  );

  const openSavedTab = useCallback(
    async (tab: SavedTab) => {
      const res = await restoreSingleTab(tab);
      if (!res.ok) {
        showToast(res.reason || 'Could not open tab URL.');
      }
      return res;
    },
    [showToast]
  );

  const openSidePanel = useCallback(async () => {
    const ok = await openSidePanelForActiveWindow();
    if (!ok) {
      showToast('Side Panel is available inside the installed Chrome extension.');
    }
    return ok;
  }, [showToast]);

  const openResumePreflight = useCallback(
    (
      workspace: Workspace,
      opts?: {
        initialThreadId?: string;
        initialCheckpointId?: string;
        onlyRemaining?: boolean;
        existingInterruptedRun?: RestoreRun;
      }
    ) => {
      // Double-click / in-flight guard (RT-14): if already running for this workspace, show existing progress cleanly
      if (activeRestoreRun && activeRestoreRun.taskId === workspace.id && activeRestoreRun.status === 'running') {
        setResumePreflightTarget({ workspace, ...opts });
        return;
      }
      setResumePreflightTarget({ workspace, ...opts });
    },
    [activeRestoreRun]
  );

  const closeResumePreflight = useCallback(() => {
    setResumePreflightTarget(null);
  }, []);

  const runJournaledRestore = useCallback(
    async (input: JournaledRestoreInput): Promise<RestoreRun> => {
      setRestoringWorkspaceId(input.workspace.id);
      let workingStore = storeRef.current;

      const finalRun = await executeJournaledRestore({
        ...input,
        onProgress: async (runSnapshot) => {
          setActiveRestoreRun(runSnapshot);
          workingStore = upsertRestoreRunInStore(workingStore, runSnapshot);
          const persisted = await saveStore(workingStore);
          workingStore = persisted;
          setStore(persisted);
          storeRef.current = persisted;
        }
      });

      setActiveRestoreRun(finalRun);
      setRestoringWorkspaceId(null);

      // Update RestoreResult banner + activity history + status ('active' on completion without editing user notes)
      const statusMapped: RestoreResult['status'] =
        finalRun.status === 'completed'
          ? 'success'
          : finalRun.status === 'partial'
            ? 'partial'
            : 'failed';

      setRestoreResult({
        workspaceId: input.workspace.id,
        workspaceName: input.workspace.name,
        status: statusMapped,
        openedCount: finalRun.createdTabIds.length,
        skippedDuplicateCount: finalRun.skippedTabIds.length,
        failedTabs: finalRun.failedTabs.map((f) => ({
          tabId: f.savedTabId,
          title: f.title,
          url: f.url,
          reason: f.message
        })),
        targetWindowId: finalRun.targetWindowIds[0],
        message:
          finalRun.status === 'completed'
            ? `Resumed ${finalRun.createdTabIds.length} tab${finalRun.createdTabIds.length === 1 ? '' : 's'}${finalRun.skippedTabIds.length > 0 ? ` (${finalRun.skippedTabIds.length} skipped)` : ''}. Other windows untouched.`
            : finalRun.status === 'partial'
              ? `Opened ${finalRun.createdTabIds.length} tab(s), ${finalRun.failedTabs.length} failed.`
              : finalRun.status === 'cancelled'
                ? `Stopped after opening ${finalRun.createdTabIds.length} tab(s).`
                : finalRun.status === 'interrupted'
                  ? 'Restoration was interrupted before completion. Check Recovery or Resume remaining.'
                  : `Could not restore "${input.workspace.name}".`
      });

      let updated = upsertRestoreRunInStore(storeRef.current, finalRun);
      updated = recordRestoreOperationInStore(updated, {
        workspaceId: input.workspace.id,
        workspaceName: input.workspace.name,
        mode: input.layoutMode === 'original_windows' ? 'current-window' : 'new-window',
        onlyRemaining: false,
        openedCount: finalRun.createdTabIds.length,
        skippedDuplicateCount: finalRun.skippedTabIds.length,
        failedTabs: finalRun.failedTabs.map((f) => ({
          tabId: f.savedTabId,
          title: f.title,
          url: f.url,
          reason: f.message
        })),
        targetWindowId: finalRun.targetWindowIds[0],
        executedAt: Date.now()
      });
      if (finalRun.createdTabIds.length > 0) {
        updated = markWorkspaceOpenedInStore(updated, input.workspace.id);
        updated = updateWorkspaceInStore(updated, input.workspace.id, { status: 'active' });
      }
      await persistStore(updated);
      return finalRun;
    },
    [persistStore]
  );

  const stopActiveRestoreRun = useCallback((runId: string) => {
    requestStopRestoreRun(runId);
  }, []);

  const dismissRestoreRun = useCallback(
    async (runId: string) => {
      const next = dismissRestoreRunInStore(store, runId);
      await persistStore(next);
    },
    [persistStore, store]
  );

  const clearRestoreResult = useCallback(() => {
    setRestoreResult(null);
  }, []);

  const updateSettings = useCallback(
    async (patch: Partial<UserSettings>) => {
      const current = storeRef.current;
      const nextStore: ContextStore = {
        ...current,
        settings: {
          ...current.settings,
          ...patch
        }
      };
      const saved = await persistStore(nextStore);
      if (
        saved &&
        (patch.discoveryPaused === false ||
          patch.incognitoOptIn !== undefined ||
          patch.showContextTabInLiveDesk !== undefined)
      ) {
        await refreshLiveTabs(saved.settings.excludedDomains, saved.settings);
      }
    },
    [persistStore, refreshLiveTabs]
  );

  const completeOnboarding = useCallback(
    async (requestPerms: boolean) => {
      let granted = true;
      if (requestPerms) {
        granted = await requestTabsPermission();
      }
      const current = storeRef.current;
      const nextStore: ContextStore = {
        ...current,
        settings: {
          ...current.settings,
          onboardingCompleted: true,
          permissionsAcknowledged: granted
        }
      };
      await persistStore(nextStore);
      await refreshLiveTabs(nextStore.settings.excludedDomains, nextStore.settings);
    },
    [persistStore, refreshLiveTabs]
  );

  const exportData = useCallback(() => {
    const current = storeRef.current;
    const now = Date.now();
    const updatedStore: ContextStore = {
      ...current,
      lastPortableExportAt: now
    };
    void persistStore(updatedStore);
    return exportStoreToJson(updatedStore);
  }, [persistStore]);

  const importData = useCallback(
    async (jsonText: string, mode: 'merge' | 'replace') => {
      const parsed = parseImportPayload(jsonText);
      if (!parsed.ok) {
        return { ok: false, error: parsed.error };
      }

      const current = storeRef.current;
      const now = Date.now();
      const preImportRecords =
        mode === 'replace' && current.workspaces.length > 0
          ? current.workspaces.slice(0, 12).map((ws) => ({
              id: createId(),
              recordType: 'pre_import' as const,
              label: `Pre-replace backup: "${ws.name}"`,
              relatedWorkspaceId: ws.id,
              tabCount: ws.tabs.length,
              workspace: { ...ws },
              createdAt: now,
              expiresAt: now + 7 * 24 * 60 * 60 * 1000
            }))
          : [
              {
                id: createId(),
                recordType: 'pre_import' as const,
                label: `Pre-import checkpoint (${current.workspaces.length} workspaces)`,
                tabCount: current.workspaces.reduce((acc, w) => acc + w.tabs.length, 0),
                createdAt: now,
                expiresAt: now + 7 * 24 * 60 * 60 * 1000
              }
            ];

      let mergedWorkspaces: Workspace[];
      if (mode === 'replace') {
        mergedWorkspaces = parsed.workspaces;
      } else {
        const wsSignature = (ws: Workspace) =>
          `${ws.name.trim().toLowerCase()}::${ws.tabs
            .map((t) => normalizeUrlForComparison(t.url))
            .sort()
            .join('|')}`;
        const byId = new Map(current.workspaces.map((w) => [w.id, w]));
        const sigToId = new Map(current.workspaces.map((w) => [wsSignature(w), w.id]));
        for (const ws of parsed.workspaces) {
          const sig = wsSignature(ws);
          const dupId = !byId.has(ws.id) ? sigToId.get(sig) : undefined;
          const targetId = dupId ?? ws.id;
          byId.set(targetId, { ...ws, id: targetId });
          sigToId.set(sig, targetId);
        }
        mergedWorkspaces = [...byId.values()].sort((a, b) => b.updatedAt - a.updatedAt);
      }

      let nextStore: ContextStore = {
        ...current,
        workspaces: mergedWorkspaces,
        groupCorrections: parsed.groupCorrections ?? current.groupCorrections,
        recoveryRecords: [...preImportRecords, ...current.recoveryRecords].slice(0, 40)
      };
      nextStore = appendActivityEvent(nextStore, {
        eventType: 'backup_imported',
        summary: `Imported ${parsed.workspaces.length} workspace(s) (${mode} mode)`
      });
      const persisted = await persistStore(nextStore);
      if (!persisted) {
        return { ok: false, error: 'Failed to save imported workspaces.' };
      }
      showToast(`Imported ${parsed.workspaces.length} workspace(s)`);
      return { ok: true, count: parsed.workspaces.length };
    },
    [persistStore, showToast]
  );

  const wipeAllData = useCallback(async () => {
    const empty = await clearAllLocalData();
    const keepOnboarded: ContextStore = {
      ...empty,
      settings: {
        ...empty.settings,
        onboardingCompleted: true,
        permissionsAcknowledged: store.settings.permissionsAcknowledged
      }
    };
    await persistStore(keepOnboarded);
    setActiveWorkspaceId(null);
    setRestoreResult(null);
    showToast('All local workspace data deleted');
  }, [persistStore, setActiveWorkspaceId, showToast, store.settings.permissionsAcknowledged]);

  const activeWorkspace = useMemo(
    () => store.workspaces.find((w) => w.id === activeWorkspaceId) ?? null,
    [activeWorkspaceId, store.workspaces]
  );

  const value: ContextAppValue = {
    loading,
    saving,
    runtimeMode,
    resolvedTheme,
    storageError,
    permissionDenied,
    incognitoAllowed,
    store,
    liveTabs,
    grouping,
    suggestions,
    dismissedSuggestionIds,
    selectedTabKeys,
    activeNav,
    activeWorkspaceId,
    activeWorkspaceDetailTab,
    activeWorkspace,
    restoreResult,
    restoringWorkspaceId,
    activeRestoreRun,
    resumePreflightTarget,
    recentParkBanner,
    canUndoCorrection: correctionUndoStack.length > 0,
    toastMessage,
    storageBytes,
    commandPaletteOpen,
    setCommandPaletteOpen,
    openResumePreflight,
    closeResumePreflight,
    runJournaledRestore,
    stopActiveRestoreRun,
    dismissRestoreRun,
    dismissParkBanner,
    setActiveNav,
    setActiveWorkspaceId,
    setActiveWorkspaceDetailTab,
    refreshLiveTabs,
    grantTabsPermission,
    toggleTabSelection,
    selectTabsByKeys,
    clearTabSelection,
    dismissSuggestion,
    dismissAutoGroup,
    excludeTab,
    unexcludeTabUrl,
    undoLastCorrection,
    renameAutoGroup,
    toggleLockAutoGroup,
    reassignTabToGroup,
    batchAssignTabs,
    mergeAutoGroups,
    splitAutoGroup,
    applyGroupToChrome,
    excludeDomain,
    unexcludeDomain,
    createWorkspace,
    createThreadedWorkspace,
    parkWorkspace,
    undoPark,
    foldDriftedTabs,
    updateWorkspace,
    addTabsToWorkspace,
    removeTabFromWorkspace,
    toggleSavedTabDone,
    deduplicateWorkspace,
    createThread,
    moveTabThread,
    promoteThreadToWorkspace,
    createCheckpoint,
    restoreCheckpoint,
    toggleCheckpointPin,
    deleteWorkspace,
    restoreFromRecovery,
    purgeRecovery,
    captureLiveRecoverySnapshot,
    resumeWorkspace,
    openSavedTab,
    openSidePanel,
    clearRestoreResult,
    updateSettings,
    completeOnboarding,
    exportData,
    importData,
    wipeAllData,
    clearToast,
    showToast
  };

  return <ContextAppContext.Provider value={value}>{children}</ContextAppContext.Provider>;
};

export function useContextApp(): ContextAppValue {
  const ctx = useContext(ContextAppContext);
  if (!ctx) {
    throw new Error('useContextApp must be used inside ContextAppProvider');
  }
  return ctx;
}
