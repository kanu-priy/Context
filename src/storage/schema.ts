import {
  ActivityEvent,
  AiProviderMode,
  AiSettings,
  ChromeTabGroupColor,
  ContextStoreV2,
  CURRENT_SCHEMA_VERSION,
  GroupCorrections,
  LockedGroupSnapshot,
  ParkedTabSnapshot,
  ParkOperation,
  RecoveryRecord,
  RestoreOperation,
  RestoreRun,
  SavedTab,
  ThemePalette,
  UiDensity,
  UserSettings,
  Workspace,
  WorkspaceCheckpoint,
  WorkspaceStatus,
  WorkspaceThread
} from '../app/types';
import { createId } from '../utils/id';
import { isSafeFaviconUrl, validateSafeUrl } from '../utils/url';

export const DEFAULT_AI_SETTINGS: AiSettings = {
  provider: 'auto',
  externalConsentGranted: false,
  ollamaEndpoint: 'http://localhost:11434',
  ollamaModel: 'llama3.2'
};

export const DEFAULT_SETTINGS: UserSettings = {
  themePalette: 'studio',
  theme: 'light',
  motionMode: 'system',
  uiDensity: 'comfortable',
  aiSettings: { ...DEFAULT_AI_SETTINGS },
  restoreMode: 'new-window',
  skipAlreadyOpenTabs: true,
  lazyLoadOnRestore: true,
  confirmBeforeDelete: true,
  onboardingCompleted: false,
  permissionsAcknowledged: false,
  discoveryPaused: false,
  incognitoOptIn: false,
  showContextTabInLiveDesk: false,
  excludedDomains: [],
  autoCheckpoints: true,
  checkpointRetentionCount: 25
};

export const DEFAULT_GROUP_CORRECTIONS: GroupCorrections = {
  tabAssignments: {},
  renamedSignatures: {},
  lockedGroups: [],
  excludedTabUrls: [],
  dismissedSignatures: []
};

export function createEmptyStore(): ContextStoreV2 {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    workspaces: [],
    settings: {
      ...DEFAULT_SETTINGS,
      aiSettings: { ...DEFAULT_AI_SETTINGS },
      excludedDomains: []
    },
    groupCorrections: {
      tabAssignments: {},
      renamedSignatures: {},
      lockedGroups: [],
      excludedTabUrls: [],
      dismissedSignatures: []
    },
    recoveryRecords: [],
    restoreOperations: [],
    restoreRuns: [],
    parkOperations: [],
    activityEvents: []
  };
}

function sanitizeString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value.trim() : fallback;
}

function sanitizeTimestamp(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback;
}

export function sanitizeSavedTab(raw: unknown, index: number): SavedTab | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const rawUrl = typeof obj.url === 'string' ? obj.url.trim() : '';
  if (!rawUrl) return null;

  const urlCheck = validateSafeUrl(rawUrl);
  const title = sanitizeString(obj.title) || rawUrl;
  const faviconUrl =
    typeof obj.faviconUrl === 'string' && isSafeFaviconUrl(obj.faviconUrl)
      ? obj.faviconUrl
      : undefined;
  const threadId = sanitizeString(obj.threadId);

  return {
    id: sanitizeString(obj.id) || createId(),
    url: urlCheck.valid ? urlCheck.normalizedUrl : rawUrl,
    title,
    faviconUrl,
    position: typeof obj.position === 'number' && Number.isFinite(obj.position) ? obj.position : index,
    pinned: Boolean(obj.pinned),
    ...(obj.done === true ? { done: true } : {}),
    ...(threadId ? { threadId } : {}),
    ...(typeof obj.windowGroupIndex === 'number' ? { windowGroupIndex: obj.windowGroupIndex } : {})
  };
}

const VALID_GROUP_COLORS = new Set<ChromeTabGroupColor>([
  'grey',
  'blue',
  'red',
  'yellow',
  'green',
  'pink',
  'purple',
  'cyan',
  'orange'
]);

function sanitizeThreads(raw: unknown): WorkspaceThread[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const threads: WorkspaceThread[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const name = sanitizeString(obj.name);
    if (!name) continue;
    const reason = sanitizeString(obj.reason);
    const color =
      typeof obj.color === 'string' && VALID_GROUP_COLORS.has(obj.color as ChromeTabGroupColor)
        ? (obj.color as ChromeTabGroupColor)
        : undefined;
    const tabIds = Array.isArray(obj.tabIds)
      ? obj.tabIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
      : [];
    const notesObj =
      obj.notes && typeof obj.notes === 'object'
        ? (obj.notes as Record<string, unknown>)
        : undefined;
    threads.push({
      id: sanitizeString(obj.id) || createId(),
      name,
      ...(color ? { color } : {}),
      ...(reason ? { reason } : {}),
      tabIds,
      ...(obj.isCollapsed === true ? { isCollapsed: true } : {}),
      ...(notesObj
        ? {
            notes: {
              whereLeftOff: typeof notesObj.whereLeftOff === 'string' ? notesObj.whereLeftOff : '',
              nextStep: typeof notesObj.nextStep === 'string' ? notesObj.nextStep : '',
              updatedAt: sanitizeTimestamp(notesObj.updatedAt, Date.now())
            }
          }
        : {})
    });
  }
  return threads.length > 0 ? threads : undefined;
}

function sanitizeCheckpoints(raw: unknown): WorkspaceCheckpoint[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const checkpoints: WorkspaceCheckpoint[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const label = sanitizeString(obj.label) || 'Checkpoint';
    const rawTabs = Array.isArray(obj.tabs) ? obj.tabs : [];
    const tabs: SavedTab[] = [];
    rawTabs.forEach((t, idx) => {
      const parsed = sanitizeSavedTab(t, idx);
      if (parsed) tabs.push(parsed);
    });
    const threads = sanitizeThreads(obj.threads);
    const triggerReason =
      obj.triggerReason === 'manual' ||
      obj.triggerReason === 'pre_restore' ||
      obj.triggerReason === 'auto_interval' ||
      obj.triggerReason === 'initial'
        ? obj.triggerReason
        : undefined;
    checkpoints.push({
      id: sanitizeString(obj.id) || createId(),
      label,
      createdAt: sanitizeTimestamp(obj.createdAt, Date.now()),
      contextNote: typeof obj.contextNote === 'string' ? obj.contextNote : '',
      nextStep: typeof obj.nextStep === 'string' ? obj.nextStep : '',
      tabs,
      ...(threads ? { threads } : {}),
      ...(triggerReason ? { triggerReason } : {}),
      ...(obj.isPinned === true ? { isPinned: true } : {}),
      ...(typeof obj.contentHash === 'string' ? { contentHash: obj.contentHash } : {})
    });
  }
  return checkpoints.length > 0 ? checkpoints : undefined;
}

function sanitizeWorkspaceStatus(raw: unknown): WorkspaceStatus {
  if (raw === 'paused' || raw === 'completed' || raw === 'archived') return raw;
  return 'active';
}

export function sanitizeWorkspace(raw: unknown): Workspace | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const name = sanitizeString(obj.name);
  if (!name) return null;

  const now = Date.now();
  const rawTabs = Array.isArray(obj.tabs) ? obj.tabs : [];
  const tabs: SavedTab[] = [];
  rawTabs.forEach((tab, idx) => {
    const parsed = sanitizeSavedTab(tab, idx);
    if (parsed) tabs.push(parsed);
  });

  tabs.sort((a, b) => a.position - b.position);
  tabs.forEach((t, idx) => {
    t.position = idx;
  });

  const createdAt = sanitizeTimestamp(obj.createdAt, now);
  const updatedAt = sanitizeTimestamp(obj.updatedAt, createdAt);
  const lastOpenedAt =
    typeof obj.lastOpenedAt === 'number' && Number.isFinite(obj.lastOpenedAt)
      ? obj.lastOpenedAt
      : undefined;
  const deletedAt =
    typeof obj.deletedAt === 'number' && Number.isFinite(obj.deletedAt)
      ? obj.deletedAt
      : null;

  const description = sanitizeString(obj.description);
  const threads = sanitizeThreads(obj.threads);
  const checkpoints = sanitizeCheckpoints(obj.checkpoints);

  return {
    id: sanitizeString(obj.id) || createId(),
    name,
    ...(description ? { description } : {}),
    status: sanitizeWorkspaceStatus(obj.status),
    ...(obj.isPinned === true ? { isPinned: true } : {}),
    contextNote: typeof obj.contextNote === 'string' ? obj.contextNote : '',
    nextStep: typeof obj.nextStep === 'string' ? obj.nextStep : '',
    tabs,
    ...(threads ? { threads } : {}),
    ...(checkpoints ? { checkpoints } : {}),
    createdAt,
    updatedAt,
    ...(lastOpenedAt ? { lastOpenedAt } : {}),
    ...(deletedAt !== null ? { deletedAt } : {})
  };
}

function sanitizeThemePalette(raw: unknown): ThemePalette {
  if (raw === 'orbit' || raw === 'greenhouse' || raw === 'archive') return raw;
  return 'studio';
}

function sanitizeAiSettings(raw: unknown): AiSettings {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_AI_SETTINGS };
  const obj = raw as Record<string, unknown>;
  const providerRaw = obj.provider;
  const provider: AiProviderMode =
    providerRaw === 'auto' ||
    providerRaw === 'disabled' ||
    providerRaw === 'chrome_builtin' ||
    providerRaw === 'local_ollama' ||
    providerRaw === 'byo_openai' ||
    providerRaw === 'byo_gemini'
      ? providerRaw
      : 'auto';
  return {
    provider,
    externalConsentGranted: Boolean(obj.externalConsentGranted),
    ollamaEndpoint: sanitizeString(obj.ollamaEndpoint) || DEFAULT_AI_SETTINGS.ollamaEndpoint,
    ollamaModel: sanitizeString(obj.ollamaModel) || DEFAULT_AI_SETTINGS.ollamaModel,
    ...(typeof obj.apiKey === 'string' && obj.apiKey.trim() ? { apiKey: obj.apiKey.trim() } : {}),
    ...(typeof obj.customModel === 'string' && obj.customModel.trim()
      ? { customModel: obj.customModel.trim() }
      : {})
  };
}

export function sanitizeSettings(raw: unknown): UserSettings {
  if (!raw || typeof raw !== 'object') {
    return {
      ...DEFAULT_SETTINGS,
      aiSettings: { ...DEFAULT_AI_SETTINGS },
      excludedDomains: []
    };
  }
  const obj = raw as Record<string, unknown>;
  const excludedDomains = Array.isArray(obj.excludedDomains)
    ? Array.from(
        new Set(
          obj.excludedDomains
            .filter((d): d is string => typeof d === 'string')
            .map((d) => d.trim().toLowerCase().replace(/^www\./, ''))
            .filter(Boolean)
        )
      )
    : [];

  const theme =
    obj.theme === 'dark' || obj.theme === 'system' ? obj.theme : 'light';
  const motionMode =
    obj.motionMode === 'full' || obj.motionMode === 'reduced' ? obj.motionMode : 'system';
  const uiDensity: UiDensity = obj.uiDensity === 'compact' ? 'compact' : 'comfortable';

  return {
    themePalette: sanitizeThemePalette(obj.themePalette),
    theme,
    motionMode,
    uiDensity,
    aiSettings: sanitizeAiSettings(obj.aiSettings),
    restoreMode: obj.restoreMode === 'current-window' ? 'current-window' : 'new-window',
    skipAlreadyOpenTabs:
      typeof obj.skipAlreadyOpenTabs === 'boolean'
        ? obj.skipAlreadyOpenTabs
        : DEFAULT_SETTINGS.skipAlreadyOpenTabs,
    lazyLoadOnRestore:
      typeof obj.lazyLoadOnRestore === 'boolean'
        ? obj.lazyLoadOnRestore
        : DEFAULT_SETTINGS.lazyLoadOnRestore,
    confirmBeforeDelete:
      typeof obj.confirmBeforeDelete === 'boolean'
        ? obj.confirmBeforeDelete
        : DEFAULT_SETTINGS.confirmBeforeDelete,
    onboardingCompleted: Boolean(obj.onboardingCompleted),
    permissionsAcknowledged: Boolean(obj.permissionsAcknowledged),
    discoveryPaused: Boolean(obj.discoveryPaused),
    incognitoOptIn: Boolean(obj.incognitoOptIn),
    showContextTabInLiveDesk: Boolean(obj.showContextTabInLiveDesk),
    excludedDomains,
    autoCheckpoints:
      typeof obj.autoCheckpoints === 'boolean'
        ? obj.autoCheckpoints
        : DEFAULT_SETTINGS.autoCheckpoints,
    checkpointRetentionCount:
      typeof obj.checkpointRetentionCount === 'number' &&
      obj.checkpointRetentionCount >= 5 &&
      obj.checkpointRetentionCount <= 100
        ? Math.floor(obj.checkpointRetentionCount)
        : DEFAULT_SETTINGS.checkpointRetentionCount
  };
}

export function sanitizeGroupCorrections(raw: unknown): GroupCorrections {
  if (!raw || typeof raw !== 'object') {
    return {
      tabAssignments: {},
      renamedSignatures: {},
      lockedGroups: []
    };
  }
  const obj = raw as Record<string, unknown>;
  const tabAssignments: Record<string, string> = {};
  if (obj.tabAssignments && typeof obj.tabAssignments === 'object') {
    for (const [k, v] of Object.entries(obj.tabAssignments as Record<string, unknown>)) {
      if (typeof v === 'string' && k.trim() && v.trim()) {
        tabAssignments[k.trim()] = v.trim();
      }
    }
  }

  const renamedSignatures: Record<string, string> = {};
  if (obj.renamedSignatures && typeof obj.renamedSignatures === 'object') {
    for (const [k, v] of Object.entries(obj.renamedSignatures as Record<string, unknown>)) {
      if (typeof v === 'string' && k.trim() && v.trim()) {
        renamedSignatures[k.trim()] = v.trim();
      }
    }
  }

  const lockedGroups: LockedGroupSnapshot[] = [];
  if (Array.isArray(obj.lockedGroups)) {
    for (const item of obj.lockedGroups) {
      if (!item || typeof item !== 'object') continue;
      const g = item as Record<string, unknown>;
      const name = sanitizeString(g.name);
      const tabUrls = Array.isArray(g.tabUrls)
        ? Array.from(new Set(g.tabUrls.filter((u): u is string => typeof u === 'string' && Boolean(u.trim()))))
        : [];
      if (!name || tabUrls.length === 0) continue;
      lockedGroups.push({
        id: sanitizeString(g.id) || createId(),
        name,
        tabUrls,
        lockedAt: sanitizeTimestamp(g.lockedAt, Date.now())
      });
    }
  }

  const excludedTabUrls = Array.isArray(obj.excludedTabUrls)
    ? Array.from(new Set(obj.excludedTabUrls.filter((u): u is string => typeof u === 'string' && Boolean(u.trim()))))
    : [];
  const dismissedSignatures = Array.isArray(obj.dismissedSignatures)
    ? Array.from(new Set(obj.dismissedSignatures.filter((s): s is string => typeof s === 'string' && Boolean(s.trim()))))
    : [];

  return {
    tabAssignments,
    renamedSignatures,
    lockedGroups,
    excludedTabUrls,
    dismissedSignatures
  };
}

function sanitizeRecoveryRecords(raw: unknown): RecoveryRecord[] {
  if (!Array.isArray(raw)) return [];
  const now = Date.now();
  const out: RecoveryRecord[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const expiresAt =
      typeof obj.expiresAt === 'number' && Number.isFinite(obj.expiresAt) ? obj.expiresAt : null;
    if (expiresAt !== null && expiresAt < now) continue;

    const recordType =
      obj.recordType === 'rolling_crash_guard' ||
      obj.recordType === 'pre_restore' ||
      obj.recordType === 'park_snapshot' ||
      obj.recordType === 'deleted_workspace' ||
      obj.recordType === 'pre_import'
        ? obj.recordType
        : 'pre_restore';
    const workspace = obj.workspace ? sanitizeWorkspace(obj.workspace) ?? undefined : undefined;
    const liveTabsSnapshot = Array.isArray(obj.liveTabsSnapshot)
      ? obj.liveTabsSnapshot
          .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object'))
          .map((t) => ({
            title: sanitizeString(t.title) || sanitizeString(t.url) || 'Tab',
            url: sanitizeString(t.url),
            domain: sanitizeString(t.domain),
            faviconUrl: typeof t.faviconUrl === 'string' && isSafeFaviconUrl(t.faviconUrl) ? t.faviconUrl : undefined,
            pinned: Boolean(t.pinned),
            windowIndex: typeof t.windowIndex === 'number' ? t.windowIndex : 1
          }))
          .filter((t) => Boolean(t.url))
      : undefined;

    out.push({
      id: sanitizeString(obj.id) || createId(),
      recordType,
      label: sanitizeString(obj.label) || 'Recovery Snapshot',
      relatedWorkspaceId: sanitizeString(obj.relatedWorkspaceId) || undefined,
      tabCount:
        typeof obj.tabCount === 'number' && Number.isFinite(obj.tabCount)
          ? obj.tabCount
          : workspace?.tabs.length ?? liveTabsSnapshot?.length ?? 0,
      ...(workspace ? { workspace } : {}),
      ...(liveTabsSnapshot ? { liveTabsSnapshot } : {}),
      createdAt: sanitizeTimestamp(obj.createdAt, now),
      expiresAt
    });
  }
  return out.slice(0, 40);
}

function sanitizeRestoreOperations(raw: unknown): RestoreOperation[] {
  if (!Array.isArray(raw)) return [];
  const out: RestoreOperation[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const workspaceId = sanitizeString(obj.workspaceId);
    const workspaceName = sanitizeString(obj.workspaceName);
    if (!workspaceId || !workspaceName) continue;
    out.push({
      id: sanitizeString(obj.id) || createId(),
      workspaceId,
      workspaceName,
      threadId: sanitizeString(obj.threadId) || undefined,
      mode: obj.mode === 'current-window' ? 'current-window' : 'new-window',
      onlyRemaining: Boolean(obj.onlyRemaining),
      openedCount: typeof obj.openedCount === 'number' ? obj.openedCount : 0,
      skippedDuplicateCount: typeof obj.skippedDuplicateCount === 'number' ? obj.skippedDuplicateCount : 0,
      failedTabs: Array.isArray(obj.failedTabs) ? obj.failedTabs : [],
      targetWindowId: typeof obj.targetWindowId === 'number' ? obj.targetWindowId : undefined,
      executedAt: sanitizeTimestamp(obj.executedAt, Date.now())
    });
  }
  return out.slice(0, 60);
}

function sanitizeActivityEvents(raw: unknown): ActivityEvent[] {
  if (!Array.isArray(raw)) return [];
  const out: ActivityEvent[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const summary = sanitizeString(obj.summary);
    if (!summary) continue;
    out.push({
      id: sanitizeString(obj.id) || createId(),
      eventType: (sanitizeString(obj.eventType) as ActivityEvent['eventType']) || 'workspace_updated',
      entityId: sanitizeString(obj.entityId) || undefined,
      summary,
      timestamp: sanitizeTimestamp(obj.timestamp, Date.now())
    });
  }
  return out.slice(0, 120);
}

function sanitizeRestoreRuns(raw: unknown): RestoreRun[] {
  if (!Array.isArray(raw)) return [];
  const out: RestoreRun[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const id = sanitizeString(obj.id);
    const taskId = sanitizeString(obj.taskId);
    if (!id || !taskId) continue;
    const status =
      obj.status === 'preparing' ||
      obj.status === 'running' ||
      obj.status === 'paused' ||
      obj.status === 'completed' ||
      obj.status === 'partial' ||
      obj.status === 'failed' ||
      obj.status === 'cancelled' ||
      obj.status === 'interrupted'
        ? obj.status
        : 'interrupted';
    out.push({
      id,
      taskId,
      taskName: sanitizeString(obj.taskName) || 'Task',
      checkpointId: sanitizeString(obj.checkpointId) || 'current',
      status,
      duplicatePolicy:
        obj.duplicatePolicy === 'skip_existing' || obj.duplicatePolicy === 'reassemble_window'
          ? obj.duplicatePolicy
          : 'separate_copies',
      layoutMode: obj.layoutMode === 'original_windows' ? 'original_windows' : 'single_new_window',
      applyChromeTabGroups: Boolean(obj.applyChromeTabGroups),
      ...(obj.groupingStrategy === 'preserve_grouping' ||
      obj.groupingStrategy === 'plain_tabs' ||
      obj.groupingStrategy === 'original_windows'
        ? { groupingStrategy: obj.groupingStrategy }
        : {}),
      chromeGroupsUnavailableReason: sanitizeString(obj.chromeGroupsUnavailableReason) || undefined,
      ...(Array.isArray(obj.threadVerificationReport)
        ? { threadVerificationReport: obj.threadVerificationReport }
        : {}),
      plannedTabIds: Array.isArray(obj.plannedTabIds) ? obj.plannedTabIds.filter((s): s is string => typeof s === 'string') : [],
      targetWindowIds: Array.isArray(obj.targetWindowIds) ? obj.targetWindowIds.filter((n): n is number => typeof n === 'number') : [],
      createdTabIds: Array.isArray(obj.createdTabIds) ? obj.createdTabIds : [],
      skippedTabIds: Array.isArray(obj.skippedTabIds) ? obj.skippedTabIds.filter((s): s is string => typeof s === 'string') : [],
      failedTabs: Array.isArray(obj.failedTabs) ? obj.failedTabs : [],
      currentIndex: typeof obj.currentIndex === 'number' ? obj.currentIndex : 0,
      currentTabTitle: sanitizeString(obj.currentTabTitle) || undefined,
      startedAt: sanitizeTimestamp(obj.startedAt, Date.now()),
      completedAt: typeof obj.completedAt === 'number' ? obj.completedAt : undefined
    });
  }
  return out.slice(0, 30);
}

function sanitizeParkOperations(raw: unknown): ParkOperation[] {
  if (!Array.isArray(raw)) return [];
  const out: ParkOperation[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const id = sanitizeString(obj.id);
    const workspaceId = sanitizeString(obj.workspaceId);
    const workspaceName = sanitizeString(obj.workspaceName);
    if (!id || !workspaceId || !workspaceName) continue;
    const rawTabs = Array.isArray(obj.tabs) ? obj.tabs : [];
    const tabs: ParkedTabSnapshot[] = rawTabs
      .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object'))
      .map((t, idx) => ({
        url: sanitizeString(t.url),
        title: sanitizeString(t.title) || sanitizeString(t.url) || 'Tab',
        faviconUrl: typeof t.faviconUrl === 'string' && isSafeFaviconUrl(t.faviconUrl) ? t.faviconUrl : undefined,
        position: typeof t.position === 'number' ? t.position : idx,
        pinned: Boolean(t.pinned),
        active: Boolean(t.active),
        originalWindowId: typeof t.originalWindowId === 'number' ? t.originalWindowId : 0,
        windowIndex: typeof t.windowIndex === 'number' ? t.windowIndex : 1,
        ...(sanitizeString(t.threadId) ? { threadId: sanitizeString(t.threadId) } : {})
      }))
      .filter((t) => Boolean(t.url));
    if (tabs.length === 0) continue;
    out.push({
      id,
      workspaceId,
      workspaceName,
      ...(sanitizeString(obj.checkpointId) ? { checkpointId: sanitizeString(obj.checkpointId) } : {}),
      status: obj.status === 'undone' ? 'undone' : 'committed',
      tabs,
      closedTabCount: typeof obj.closedTabCount === 'number' ? obj.closedTabCount : tabs.length,
      createdAt: sanitizeTimestamp(obj.createdAt, Date.now()),
      ...(typeof obj.undoneAt === 'number' ? { undoneAt: obj.undoneAt } : {}),
      ...(typeof obj.undoResultSummary === 'string' ? { undoResultSummary: obj.undoResultSummary } : {})
    });
  }
  return out.slice(0, 30);
}

/**
 * Validates and migrates raw persisted store data (v1 or v2) into the current v2 schema.
 */
export function migrateAndValidateStore(raw: unknown): ContextStoreV2 {
  if (!raw || typeof raw !== 'object') {
    return createEmptyStore();
  }

  const obj = raw as Record<string, unknown>;
  const rawWorkspaces = Array.isArray(obj.workspaces) ? obj.workspaces : [];
  const workspaces: Workspace[] = [];
  const seenIds = new Set<string>();

  for (const item of rawWorkspaces) {
    const ws = sanitizeWorkspace(item);
    if (ws) {
      if (seenIds.has(ws.id)) {
        ws.id = createId();
      }
      seenIds.add(ws.id);
      workspaces.push(ws);
    }
  }

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    workspaces,
    settings: sanitizeSettings(obj.settings),
    groupCorrections: sanitizeGroupCorrections(obj.groupCorrections),
    recoveryRecords: sanitizeRecoveryRecords(obj.recoveryRecords),
    restoreOperations: sanitizeRestoreOperations(obj.restoreOperations),
    restoreRuns: sanitizeRestoreRuns(obj.restoreRuns),
    parkOperations: sanitizeParkOperations(obj.parkOperations),
    activityEvents: sanitizeActivityEvents(obj.activityEvents),
    ...(typeof obj.lastPortableExportAt === 'number' && Number.isFinite(obj.lastPortableExportAt)
      ? { lastPortableExportAt: obj.lastPortableExportAt }
      : {})
  };
}

export interface ExportEnvelopeV2 {
  product: 'Context';
  formatVersion: 2;
  exportedAt: number;
  store: ContextStoreV2;
}

export function buildExportEnvelope(store: ContextStoreV2): ExportEnvelopeV2 {
  return {
    product: 'Context',
    formatVersion: 2,
    exportedAt: Date.now(),
    store: migrateAndValidateStore(store)
  };
}

export function parseImportPayload(jsonText: string): {
  ok: true;
  workspaces: Workspace[];
  settings?: UserSettings;
  groupCorrections?: GroupCorrections;
} | {
  ok: false;
  error: string;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return { ok: false, error: 'Selected file is not valid JSON.' };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: 'Backup file structure is invalid.' };
  }

  const obj = parsed as Record<string, unknown>;
  const candidateStore =
    obj.product === 'Context' && obj.store && typeof obj.store === 'object'
      ? obj.store
      : obj;

  if (!('workspaces' in (candidateStore as Record<string, unknown>))) {
    return { ok: false, error: 'Backup file does not contain a workspaces list.' };
  }

  const migrated = migrateAndValidateStore(candidateStore);
  return {
    ok: true,
    workspaces: migrated.workspaces,
    settings: migrated.settings,
    groupCorrections: migrated.groupCorrections
  };
}
