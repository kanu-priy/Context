export const CURRENT_SCHEMA_VERSION = 2 as const;

export type ThemePalette = 'studio' | 'orbit' | 'greenhouse' | 'archive';
export type ThemeMode = 'light' | 'dark' | 'system';
export type ResolvedThemeMode = 'light' | 'dark';
export type MotionMode = 'full' | 'reduced' | 'system';

export type RestoreMode = 'new-window' | 'current-window';
export type WorkspaceStatus = 'active' | 'paused' | 'completed' | 'archived';
export type GroupConfidence = 'high' | 'medium';

export interface SavedTab {
  id: string;
  url: string;
  title: string;
  faviconUrl?: string;
  position: number;
  pinned: boolean;
  done?: boolean;
  threadId?: string;
  windowGroupIndex?: number;
}

export interface WorkspaceThread {
  id: string;
  name: string;
  reason?: string;
  tabIds: string[];
  notes?: {
    whereLeftOff: string;
    nextStep: string;
    updatedAt: number;
  };
  isCollapsed?: boolean;
}

export type CheckpointTriggerReason = 'manual' | 'pre_restore' | 'auto_interval' | 'initial';

export interface WorkspaceCheckpoint {
  id: string;
  label: string;
  createdAt: number;
  contextNote: string;
  nextStep: string;
  tabs: SavedTab[];
  threads?: WorkspaceThread[];
  triggerReason?: CheckpointTriggerReason;
  isPinned?: boolean;
  contentHash?: string;
}

export interface Workspace {
  id: string;
  name: string;
  description?: string;
  status?: WorkspaceStatus;
  isPinned?: boolean;
  contextNote: string;
  nextStep: string;
  tabs: SavedTab[];
  threads?: WorkspaceThread[];
  checkpoints?: WorkspaceCheckpoint[];
  createdAt: number;
  updatedAt: number;
  lastOpenedAt?: number;
  deletedAt?: number | null;
}

export interface UserSettings {
  themePalette: ThemePalette;
  theme: ThemeMode;
  motionMode: MotionMode;
  restoreMode: RestoreMode;
  skipAlreadyOpenTabs: boolean;
  lazyLoadOnRestore: boolean;
  confirmBeforeDelete: boolean;
  onboardingCompleted: boolean;
  permissionsAcknowledged: boolean;
  discoveryPaused: boolean;
  incognitoOptIn: boolean;
  showContextTabInLiveDesk: boolean;
  excludedDomains: string[];
  autoCheckpoints: boolean;
  checkpointRetentionCount: number;
}

export interface LockedGroupSnapshot {
  id: string;
  name: string;
  tabUrls: string[]; // Canonical URLs locked into this group
  lockedAt: number;
}

export interface GroupCorrections {
  /** Maps canonical tab URL -> user-assigned group name (or '__UNSORTED__' to force unsorted) */
  tabAssignments: Record<string, string>;
  /** Maps deterministic cluster signature -> user-renamed group title */
  renamedSignatures: Record<string, string>;
  /** Explicit user-locked groups preserved across incremental updates & browser restarts */
  lockedGroups: LockedGroupSnapshot[];
}

export type RecoveryRecordType =
  | 'rolling_crash_guard'
  | 'pre_restore'
  | 'deleted_workspace'
  | 'pre_import';

export interface RecoveryRecord {
  id: string;
  recordType: RecoveryRecordType;
  label: string;
  relatedWorkspaceId?: string;
  tabCount: number;
  workspace?: Workspace;
  liveTabsSnapshot?: Array<{
    title: string;
    url: string;
    domain: string;
    faviconUrl?: string;
    pinned: boolean;
    windowIndex: number;
  }>;
  createdAt: number;
  expiresAt?: number | null;
}

export interface RestoreOperation {
  id: string;
  workspaceId: string;
  workspaceName: string;
  threadId?: string;
  mode: RestoreMode;
  onlyRemaining: boolean;
  openedCount: number;
  skippedDuplicateCount: number;
  failedTabs: FailedTabRestore[];
  targetWindowId?: number;
  executedAt: number;
}

export interface ActivityEvent {
  id: string;
  eventType:
    | 'workspace_saved'
    | 'workspace_updated'
    | 'workspace_deleted'
    | 'workspace_restored'
    | 'recovery_restored'
    | 'checkpoint_created'
    | 'checkpoint_rolled_back'
    | 'group_corrected'
    | 'backup_imported';
  entityId?: string;
  summary: string;
  timestamp: number;
}

export type DuplicatePolicy = 'separate_copies' | 'skip_existing' | 'reassemble_window';
export type RestoreLayoutMode = 'single_new_window' | 'original_windows';

export type RestoreRunStatus =
  | 'preparing'
  | 'running'
  | 'paused'
  | 'completed'
  | 'partial'
  | 'failed'
  | 'cancelled'
  | 'interrupted';

export interface RestoreRunCreatedTab {
  savedTabId: string;
  browserTabId: number;
  windowId: number;
  url: string;
  title: string;
  loadingState: 'created' | 'loading' | 'complete';
  createdAt: number;
}

export interface RestoreRunFailedTab {
  savedTabId: string;
  title: string;
  url: string;
  errorCode?: string;
  message: string;
}

export interface RestoreRun {
  id: string;
  taskId: string;
  taskName: string;
  checkpointId: string;
  status: RestoreRunStatus;
  duplicatePolicy: DuplicatePolicy;
  layoutMode: RestoreLayoutMode;
  applyChromeTabGroups: boolean;
  chromeGroupsUnavailableReason?: string;
  plannedTabIds: string[];
  targetWindowIds: number[];
  createdTabIds: RestoreRunCreatedTab[];
  skippedTabIds: string[];
  failedTabs: RestoreRunFailedTab[];
  currentIndex: number;
  currentTabTitle?: string;
  startedAt: number;
  completedAt?: number;
}

export interface OpenTabMatchInfo {
  chromeTabId?: number;
  windowId: number;
  windowIndex: number;
  title: string;
  url: string;
  matchKind: 'exact' | 'possible';
}

export interface PreflightTabInspection {
  tab: SavedTab;
  threadId?: string;
  threadName: string;
  validUrl: boolean;
  invalidReason?: string;
  exactMatch?: OpenTabMatchInfo;
  possibleMatch?: OpenTabMatchInfo;
}

export interface RestorePreflightReport {
  taskId: string;
  checkpointId: string;
  checkpointLabel: string;
  checkpointTimestamp: number;
  inspectedTabs: PreflightTabInspection[];
  exactDuplicateCount: number;
  possibleDuplicateCount: number;
  invalidCount: number;
  allAlreadyOpen: boolean;
  openWindowSpreadCount: number;
  newRelatedLiveTabs: LiveTab[];
}

export interface ContextStoreV2 {
  schemaVersion: typeof CURRENT_SCHEMA_VERSION;
  workspaces: Workspace[];
  settings: UserSettings;
  groupCorrections: GroupCorrections;
  recoveryRecords: RecoveryRecord[];
  restoreOperations: RestoreOperation[];
  restoreRuns: RestoreRun[];
  activityEvents: ActivityEvent[];
}

export type ContextStore = ContextStoreV2;

export interface LiveTab {
  chromeTabId?: number;
  openerTabId?: number;
  windowId: number;
  windowIndex: number;
  isFocusedWindow: boolean;
  title: string;
  url: string;
  domain: string;
  faviconUrl?: string;
  position: number;
  pinned: boolean;
  active: boolean;
  incognito?: boolean;
  nativeGroupId?: number;
  nativeGroupTitle?: string;
  nativeGroupColor?: string;
  isDuplicate: boolean;
  duplicateOfCount: number;
  isInternal: boolean;
  isRestricted: boolean;
  restrictedReason?: string;
  isExcluded?: boolean;
  lastUpdatedAt?: number;
}

export interface AutoGroup {
  id: string;
  signature: string;
  name: string;
  reason: string;
  signals: string[];
  confidence: GroupConfidence;
  locked: boolean;
  userModified: boolean;
  tabKeys: string[];
  tabs: LiveTab[];
  score: number;
}

export interface GroupingResult {
  groups: AutoGroup[];
  unsortedTabs: LiveTab[];
  restrictedTabs: LiveTab[];
  excludedTabs: LiveTab[];
}

export interface TabGroupSuggestion {
  id: string;
  suggestedName: string;
  reason: string;
  signals: string[];
  tabKeys: string[];
  tabs: LiveTab[];
  score: number;
}

export interface FailedTabRestore {
  tabId: string;
  title: string;
  url: string;
  reason: string;
}

export interface RestoreResult {
  workspaceId: string;
  workspaceName: string;
  status: 'idle' | 'restoring' | 'success' | 'partial' | 'failed';
  openedCount: number;
  skippedDuplicateCount: number;
  failedTabs: FailedTabRestore[];
  targetWindowId?: number;
  message: string;
}

export type NavSection = 'current-tabs' | 'workspaces' | 'recovery' | 'settings';

export type WorkspaceDetailTab = 'overview' | 'threads' | 'studio' | 'map' | 'checkpoints';

export type BrowserRuntimeMode = 'extension' | 'preview';
