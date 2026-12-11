import {
  ActivityEvent,
  AutoGroup,
  ChromeTabGroupColor,
  ContextStore,
  LiveTab,
  ParkedTabSnapshot,
  ParkOperation,
  RecoveryRecord,
  RestoreOperation,
  RestoreRun,
  SavedTab,
  Workspace,
  WorkspaceCheckpoint,
  WorkspaceStatus,
  WorkspaceThread
} from '../app/types';
import { createId } from '../utils/id';
import { extractDomain, normalizeUrlForComparison, validateSafeUrl } from '../utils/url';
import { extractDevEntityKeys } from './driftDetector';

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

export interface CreateWorkspaceInput {
  name: string;
  description?: string;
  contextNote: string;
  nextStep: string;
  tabs: Array<
    Pick<LiveTab, 'title' | 'url' | 'faviconUrl' | 'pinned'> &
      Partial<Pick<LiveTab, 'windowIndex' | 'nativeGroupColor'>>
  >;
}

export interface CreateThreadedWorkspaceInput {
  name: string;
  description?: string;
  contextNote: string;
  nextStep: string;
  groups: AutoGroup[];
}

export interface UpdateWorkspaceDetailsInput {
  name?: string;
  description?: string;
  status?: WorkspaceStatus;
  isPinned?: boolean;
  contextNote?: string;
  nextStep?: string;
}

export function upsertRestoreRunInStore(store: ContextStore, run: RestoreRun): ContextStore {
  const existingIdx = store.restoreRuns.findIndex((r) => r.id === run.id);
  const nextRuns =
    existingIdx >= 0
      ? store.restoreRuns.map((r, idx) => (idx === existingIdx ? run : r))
      : [run, ...store.restoreRuns].slice(0, 30);
  return {
    ...store,
    restoreRuns: nextRuns
  };
}

export function markActiveRunsInterruptedInStore(store: ContextStore): ContextStore {
  let changed = false;
  const nextRuns = store.restoreRuns.map((r) => {
    if (r.status === 'running' || r.status === 'preparing') {
      changed = true;
      return { ...r, status: 'interrupted' as const };
    }
    return r;
  });
  return changed ? { ...store, restoreRuns: nextRuns } : store;
}

export function dismissRestoreRunInStore(store: ContextStore, runId: string): ContextStore {
  return {
    ...store,
    restoreRuns: store.restoreRuns.filter((r) => r.id !== runId)
  };
}

export function appendActivityEvent(
  store: ContextStore,
  event: Omit<ActivityEvent, 'id' | 'timestamp'>,
  now = Date.now()
): ContextStore {
  const entry: ActivityEvent = {
    id: createId(),
    ...event,
    timestamp: now
  };
  return {
    ...store,
    activityEvents: [entry, ...store.activityEvents].slice(0, 120)
  };
}

export function recordRestoreOperationInStore(
  store: ContextStore,
  op: Omit<RestoreOperation, 'id'>
): ContextStore {
  const entry: RestoreOperation = {
    id: createId(),
    ...op
  };
  const next = {
    ...store,
    restoreOperations: [entry, ...store.restoreOperations].slice(0, 60)
  };
  return appendActivityEvent(
    next,
    {
      eventType: 'workspace_restored',
      entityId: op.workspaceId,
      summary: `Resumed "${op.workspaceName}" (${op.openedCount} opened, ${op.skippedDuplicateCount} skipped)`
    },
    op.executedAt
  );
}

const DEFAULT_THREAD_COLOR_CYCLE: ChromeTabGroupColor[] = [
  'green',
  'blue',
  'cyan',
  'yellow',
  'purple',
  'orange',
  'pink',
  'red',
  'grey'
];

const VALID_CHROME_COLORS = new Set<string>(DEFAULT_THREAD_COLOR_CYCLE);

export function createWorkspaceRecord(input: CreateWorkspaceInput, now = Date.now()): Workspace {
  const cleanName = input.name.trim();
  if (!cleanName) {
    throw new Error('Workspace name is required.');
  }
  if (input.tabs.length === 0) {
    throw new Error('Select at least one tab to save a workspace.');
  }

  const savedTabs: SavedTab[] = input.tabs.map((tab, index) => {
    const checked = validateSafeUrl(tab.url);
    return {
      id: createId(),
      url: checked.valid ? checked.normalizedUrl : tab.url.trim(),
      title: tab.title.trim() || tab.url.trim(),
      faviconUrl: tab.faviconUrl,
      position: index,
      pinned: Boolean(tab.pinned),
      ...(typeof tab.windowIndex === 'number' && tab.windowIndex >= 1
        ? { windowGroupIndex: tab.windowIndex - 1 }
        : {})
    };
  });

  const desc = input.description?.trim();
  const initialCheckpoint: WorkspaceCheckpoint = {
    id: createId(),
    label: 'Initial save',
    createdAt: now,
    contextNote: input.contextNote.trim(),
    nextStep: input.nextStep.trim(),
    tabs: savedTabs.map((t) => ({ ...t })),
    triggerReason: 'initial'
  };

  return {
    id: createId(),
    name: cleanName,
    ...(desc ? { description: desc } : {}),
    status: 'active',
    contextNote: input.contextNote.trim(),
    nextStep: input.nextStep.trim(),
    tabs: savedTabs,
    checkpoints: [initialCheckpoint],
    createdAt: now,
    updatedAt: now
  };
}

/**
 * Saves one or multiple detected AutoGroups into a single Workspace while preserving
 * each group as a distinct WorkspaceThread.
 */
export function createThreadedWorkspaceRecord(
  input: CreateThreadedWorkspaceInput,
  now = Date.now()
): Workspace {
  const cleanName = input.name.trim();
  if (!cleanName) {
    throw new Error('Workspace name is required.');
  }

  const validGroups = input.groups.filter((g) => g.tabs.length > 0);
  if (validGroups.length === 0) {
    throw new Error('Select at least one group with tabs to save.');
  }

  const savedTabs: SavedTab[] = [];
  const threads: WorkspaceThread[] = [];
  const seenUrls = new Set<string>();

  validGroups.forEach((group, groupIdx) => {
    const threadId = createId();
    const threadTabIds: string[] = [];
    const nativeColorRaw = group.tabs.find(
      (t) => t.nativeGroupColor && VALID_CHROME_COLORS.has(t.nativeGroupColor)
    )?.nativeGroupColor;
    const threadColor: ChromeTabGroupColor =
      (nativeColorRaw as ChromeTabGroupColor | undefined) ??
      DEFAULT_THREAD_COLOR_CYCLE[groupIdx % DEFAULT_THREAD_COLOR_CYCLE.length];

    for (const tab of group.tabs) {
      const checked = validateSafeUrl(tab.url);
      const url = checked.valid ? checked.normalizedUrl : tab.url.trim();
      if (!url || seenUrls.has(url)) continue;
      seenUrls.add(url);

      const tabId = createId();
      threadTabIds.push(tabId);
      savedTabs.push({
        id: tabId,
        url,
        title: tab.title.trim() || url,
        faviconUrl: tab.faviconUrl,
        position: savedTabs.length,
        pinned: Boolean(tab.pinned),
        threadId,
        ...(typeof tab.windowIndex === 'number' && tab.windowIndex >= 1
          ? { windowGroupIndex: tab.windowIndex - 1 }
          : {})
      });
    }

    if (threadTabIds.length > 0) {
      threads.push({
        id: threadId,
        name: group.name,
        color: threadColor,
        reason: group.reason,
        tabIds: threadTabIds
      });
    }
  });

  if (savedTabs.length === 0) {
    throw new Error('No valid tabs found in the selected groups.');
  }

  const desc = input.description?.trim();

  return {
    id: createId(),
    name: cleanName,
    ...(desc ? { description: desc } : {}),
    status: 'active',
    contextNote: input.contextNote.trim(),
    nextStep: input.nextStep.trim(),
    tabs: savedTabs,
    threads,
    checkpoints: [
      {
        id: createId(),
        label: 'Initial save',
        createdAt: now,
        contextNote: input.contextNote.trim(),
        nextStep: input.nextStep.trim(),
        tabs: savedTabs.map((t) => ({ ...t })),
        threads: threads.map((th) => ({ ...th, tabIds: [...th.tabIds] })),
        triggerReason: 'initial'
      }
    ],
    createdAt: now,
    updatedAt: now
  };
}

export function addWorkspaceToStore(store: ContextStore, workspace: Workspace): ContextStore {
  const next: ContextStore = {
    ...store,
    workspaces: [workspace, ...store.workspaces]
  };
  return appendActivityEvent(
    next,
    {
      eventType: 'workspace_saved',
      entityId: workspace.id,
      summary: `Saved workspace "${workspace.name}" (${workspace.tabs.length} tabs)`
    },
    workspace.createdAt
  );
}

export function updateWorkspaceInStore(
  store: ContextStore,
  workspaceId: string,
  patch: UpdateWorkspaceDetailsInput,
  now = Date.now()
): ContextStore {
  return {
    ...store,
    workspaces: store.workspaces.map((ws) => {
      if (ws.id !== workspaceId) return ws;
      const nextName = patch.name !== undefined ? patch.name.trim() : ws.name;
      if (!nextName) {
        throw new Error('Workspace name cannot be empty.');
      }
      const nextDesc =
        patch.description !== undefined ? patch.description.trim() : ws.description;
      return {
        ...ws,
        name: nextName,
        ...(nextDesc ? { description: nextDesc } : { description: undefined }),
        ...(patch.status !== undefined ? { status: patch.status } : {}),
        ...(patch.isPinned !== undefined ? { isPinned: patch.isPinned } : {}),
        contextNote:
          patch.contextNote !== undefined ? patch.contextNote.trim() : ws.contextNote,
        nextStep: patch.nextStep !== undefined ? patch.nextStep.trim() : ws.nextStep,
        updatedAt: now
      };
    })
  };
}

export function removeTabFromWorkspaceInStore(
  store: ContextStore,
  workspaceId: string,
  tabId: string,
  now = Date.now()
): ContextStore {
  return {
    ...store,
    workspaces: store.workspaces.map((ws) => {
      if (ws.id !== workspaceId) return ws;
      const remaining = ws.tabs
        .filter((t) => t.id !== tabId)
        .map((t, index) => ({ ...t, position: index }));
      const nextThreads = ws.threads
        ?.map((th) => ({ ...th, tabIds: th.tabIds.filter((id) => id !== tabId) }))
        .filter((th) => th.tabIds.length > 0);
      return {
        ...ws,
        tabs: remaining,
        ...(nextThreads && nextThreads.length > 0 ? { threads: nextThreads } : { threads: undefined }),
        updatedAt: now
      };
    })
  };
}

export function addTabsToWorkspaceInStore(
  store: ContextStore,
  workspaceId: string,
  newTabs: Array<Pick<LiveTab, 'title' | 'url' | 'faviconUrl' | 'pinned'>>,
  now = Date.now(),
  targetThreadId?: string
): ContextStore {
  return {
    ...store,
    workspaces: store.workspaces.map((ws) => {
      if (ws.id !== workspaceId) return ws;
      const existingUrls = new Set(ws.tabs.map((t) => t.url));
      const appended: SavedTab[] = [];
      for (const tab of newTabs) {
        const checked = validateSafeUrl(tab.url);
        const normalized = checked.valid ? checked.normalizedUrl : tab.url.trim();
        if (!normalized || existingUrls.has(normalized)) continue;
        existingUrls.add(normalized);
        appended.push({
          id: createId(),
          url: normalized,
          title: tab.title.trim() || normalized,
          faviconUrl: tab.faviconUrl,
          position: ws.tabs.length + appended.length,
          pinned: Boolean(tab.pinned),
          ...(targetThreadId ? { threadId: targetThreadId } : {})
        });
      }
      if (appended.length === 0) return ws;

      const nextThreads = targetThreadId
        ? ws.threads?.map((th) =>
            th.id === targetThreadId
              ? { ...th, tabIds: [...th.tabIds, ...appended.map((a) => a.id)] }
              : th
          )
        : ws.threads;

      return {
        ...ws,
        tabs: [...ws.tabs, ...appended],
        ...(nextThreads ? { threads: nextThreads } : {}),
        updatedAt: now
      };
    })
  };
}

/**
 * Moves a workspace to the 30-day Recovery bin while removing it cleanly from active Workspaces.
 */
export function deleteWorkspaceFromStore(
  store: ContextStore,
  workspaceId: string,
  now = Date.now()
): ContextStore {
  const target = store.workspaces.find((ws) => ws.id === workspaceId);
  if (!target) return store;

  const recoveryEntry: RecoveryRecord = {
    id: createId(),
    recordType: 'deleted_workspace',
    label: `Deleted workspace "${target.name}"`,
    relatedWorkspaceId: target.id,
    tabCount: target.tabs.length,
    workspace: { ...target, deletedAt: now },
    createdAt: now,
    expiresAt: now + THIRTY_DAYS_MS
  };

  const next: ContextStore = {
    ...store,
    workspaces: store.workspaces.filter((ws) => ws.id !== workspaceId),
    recoveryRecords: [recoveryEntry, ...store.recoveryRecords].slice(0, 40)
  };

  return appendActivityEvent(
    next,
    {
      eventType: 'workspace_deleted',
      entityId: workspaceId,
      summary: `Moved workspace "${target.name}" to Recovery (${target.tabs.length} tabs)`
    },
    now
  );
}

export function restoreRecoveryRecordInStore(
  store: ContextStore,
  recoveryId: string,
  now = Date.now()
): { store: ContextStore; restoredWorkspace?: Workspace } {
  const rec = store.recoveryRecords.find((r) => r.id === recoveryId);
  if (!rec) return { store };

  if (rec.workspace) {
    const cleanWs: Workspace = {
      ...rec.workspace,
      id: store.workspaces.some((w) => w.id === rec.workspace!.id) ? createId() : rec.workspace.id,
      deletedAt: null,
      updatedAt: now
    };
    const nextStore = appendActivityEvent(
      {
        ...store,
        workspaces: [cleanWs, ...store.workspaces],
        recoveryRecords: store.recoveryRecords.filter((r) => r.id !== recoveryId)
      },
      {
        eventType: 'recovery_restored',
        entityId: cleanWs.id,
        summary: `Restored "${cleanWs.name}" from Recovery`
      },
      now
    );
    return { store: nextStore, restoredWorkspace: cleanWs };
  }

  if (rec.liveTabsSnapshot && rec.liveTabsSnapshot.length > 0) {
    const cleanWs = createWorkspaceRecord(
      {
        name: `${rec.label} (Recovered)`,
        contextNote: `Recovered from ${new Date(rec.createdAt).toLocaleString()} snapshot.`,
        nextStep: 'Review recovered tabs and remove anything no longer needed.',
        tabs: rec.liveTabsSnapshot.map((t) => ({
          title: t.title,
          url: t.url,
          faviconUrl: t.faviconUrl,
          pinned: t.pinned
        }))
      },
      now
    );
    const nextStore = appendActivityEvent(
      {
        ...store,
        workspaces: [cleanWs, ...store.workspaces]
      },
      {
        eventType: 'recovery_restored',
        entityId: cleanWs.id,
        summary: `Saved recovery snapshot "${rec.label}" as Workspace`
      },
      now
    );
    return { store: nextStore, restoredWorkspace: cleanWs };
  }

  return { store };
}

export function purgeRecoveryRecordInStore(store: ContextStore, recoveryId: string): ContextStore {
  return {
    ...store,
    recoveryRecords: store.recoveryRecords.filter((r) => r.id !== recoveryId)
  };
}

export function recordPreRestoreSafetyInStore(
  store: ContextStore,
  workspace: Workspace,
  now = Date.now()
): ContextStore {
  const entry: RecoveryRecord = {
    id: createId(),
    recordType: 'pre_restore',
    label: `Pre-resume snapshot: "${workspace.name}"`,
    relatedWorkspaceId: workspace.id,
    tabCount: workspace.tabs.length,
    workspace: { ...workspace },
    createdAt: now,
    expiresAt: now + 7 * 24 * 60 * 60 * 1000
  };
  return {
    ...store,
    recoveryRecords: [entry, ...store.recoveryRecords].slice(0, 40)
  };
}

export function markWorkspaceOpenedInStore(
  store: ContextStore,
  workspaceId: string,
  now = Date.now()
): ContextStore {
  return {
    ...store,
    workspaces: store.workspaces.map((ws) =>
      ws.id === workspaceId ? { ...ws, lastOpenedAt: now } : ws
    )
  };
}

export function toggleSavedTabDoneInStore(
  store: ContextStore,
  workspaceId: string,
  tabId: string,
  now = Date.now()
): ContextStore {
  return {
    ...store,
    workspaces: store.workspaces.map((ws) => {
      if (ws.id !== workspaceId) return ws;
      return {
        ...ws,
        tabs: ws.tabs.map((t) => (t.id === tabId ? { ...t, done: !t.done } : t)),
        updatedAt: now
      };
    })
  };
}

export function deduplicateWorkspaceTabsInStore(
  store: ContextStore,
  workspaceId: string,
  now = Date.now()
): { store: ContextStore; removedCount: number } {
  let removedCount = 0;
  const workspaces = store.workspaces.map((ws) => {
    if (ws.id !== workspaceId) return ws;
    const seen = new Set<string>();
    const kept: SavedTab[] = [];
    const removedIds = new Set<string>();

    for (const tab of ws.tabs) {
      const key = normalizeUrlForComparison(tab.url);
      if (seen.has(key)) {
        removedIds.add(tab.id);
        removedCount += 1;
      } else {
        seen.add(key);
        kept.push({ ...tab, position: kept.length });
      }
    }

    if (removedIds.size === 0) return ws;
    const nextThreads = ws.threads
      ?.map((th) => ({ ...th, tabIds: th.tabIds.filter((id) => !removedIds.has(id)) }))
      .filter((th) => th.tabIds.length > 0);

    return {
      ...ws,
      tabs: kept,
      ...(nextThreads ? { threads: nextThreads } : {}),
      updatedAt: now
    };
  });

  return { store: { ...store, workspaces }, removedCount };
}

export function createThreadInWorkspaceInStore(
  store: ContextStore,
  workspaceId: string,
  threadName: string,
  now = Date.now()
): ContextStore {
  const clean = threadName.trim();
  if (!clean) return store;
  return {
    ...store,
    workspaces: store.workspaces.map((ws) => {
      if (ws.id !== workspaceId) return ws;
      const nextThread: WorkspaceThread = {
        id: createId(),
        name: clean,
        tabIds: []
      };
      return {
        ...ws,
        threads: [...(ws.threads ?? []), nextThread],
        updatedAt: now
      };
    })
  };
}

export function moveTabBetweenThreadsInStore(
  store: ContextStore,
  workspaceId: string,
  tabId: string,
  targetThreadId: string | undefined,
  now = Date.now()
): ContextStore {
  return {
    ...store,
    workspaces: store.workspaces.map((ws) => {
      if (ws.id !== workspaceId) return ws;
      const nextTabs = ws.tabs.map((t) =>
        t.id === tabId ? { ...t, threadId: targetThreadId } : t
      );
      const nextThreads = (ws.threads ?? []).map((th) => {
        const cleaned = th.tabIds.filter((id) => id !== tabId);
        if (targetThreadId && th.id === targetThreadId) {
          return { ...th, tabIds: [...cleaned, tabId] };
        }
        return { ...th, tabIds: cleaned };
      });
      return {
        ...ws,
        tabs: nextTabs,
        ...(nextThreads.length > 0 ? { threads: nextThreads } : {}),
        updatedAt: now
      };
    })
  };
}

export function promoteThreadToWorkspaceInStore(
  store: ContextStore,
  workspaceId: string,
  threadId: string,
  now = Date.now()
): { store: ContextStore; createdWorkspace?: Workspace } {
  const parent = store.workspaces.find((w) => w.id === workspaceId);
  const thread = parent?.threads?.find((th) => th.id === threadId);
  if (!parent || !thread) return { store };

  const threadTabs = parent.tabs.filter((t) => t.threadId === threadId);
  if (threadTabs.length === 0) return { store };

  const created = createWorkspaceRecord(
    {
      name: thread.name,
      contextNote: thread.notes?.whereLeftOff || parent.contextNote || `Promoted from "${parent.name}".`,
      nextStep: thread.notes?.nextStep || parent.nextStep || '',
      tabs: threadTabs.map((t) => ({
        title: t.title,
        url: t.url,
        faviconUrl: t.faviconUrl,
        pinned: t.pinned
      }))
    },
    now
  );

  return {
    store: addWorkspaceToStore(store, created),
    createdWorkspace: created
  };
}

export function createCheckpointInStore(
  store: ContextStore,
  workspaceId: string,
  label = '',
  now = Date.now(),
  triggerReason: WorkspaceCheckpoint['triggerReason'] = 'manual'
): ContextStore {
  const retention = store.settings.checkpointRetentionCount || 25;
  return {
    ...store,
    workspaces: store.workspaces.map((ws) => {
      if (ws.id !== workspaceId) return ws;
      const count = (ws.checkpoints?.length ?? 0) + 1;
      const checkpoint: WorkspaceCheckpoint = {
        id: createId(),
        label: label.trim() || `Checkpoint #${count}`,
        createdAt: now,
        contextNote: ws.contextNote,
        nextStep: ws.nextStep,
        tabs: ws.tabs.map((t) => ({ ...t })),
        ...(ws.threads ? { threads: ws.threads.map((th) => ({ ...th, tabIds: [...th.tabIds] })) } : {}),
        triggerReason
      };
      const combined = [checkpoint, ...(ws.checkpoints ?? [])];
      const pinned = combined.filter((c) => c.isPinned);
      const unpinned = combined.filter((c) => !c.isPinned).slice(0, Math.max(5, retention));
      const nextCheckpoints = [...pinned, ...unpinned].sort((a, b) => b.createdAt - a.createdAt);
      return {
        ...ws,
        checkpoints: nextCheckpoints,
        updatedAt: now
      };
    })
  };
}

export function toggleCheckpointPinInStore(
  store: ContextStore,
  workspaceId: string,
  checkpointId: string
): ContextStore {
  return {
    ...store,
    workspaces: store.workspaces.map((ws) => {
      if (ws.id !== workspaceId || !ws.checkpoints) return ws;
      return {
        ...ws,
        checkpoints: ws.checkpoints.map((c) =>
          c.id === checkpointId ? { ...c, isPinned: !c.isPinned } : c
        )
      };
    })
  };
}

export function restoreCheckpointInStore(
  store: ContextStore,
  workspaceId: string,
  checkpointId: string,
  now = Date.now()
): ContextStore {
  // Take automatic pre-rollback checkpoint first so rollback is never destructive
  const targetWs = store.workspaces.find((w) => w.id === workspaceId);
  const cp = targetWs?.checkpoints?.find((c) => c.id === checkpointId);
  if (!targetWs || !cp) return store;

  const withSafety = createCheckpointInStore(
    store,
    workspaceId,
    `Before rollback to "${cp.label}"`,
    now,
    'pre_restore'
  );

  return appendActivityEvent(
    {
      ...withSafety,
      workspaces: withSafety.workspaces.map((ws) => {
        if (ws.id !== workspaceId) return ws;
        return {
          ...ws,
          contextNote: cp.contextNote,
          nextStep: cp.nextStep,
          tabs: cp.tabs.map((t, i) => ({ ...t, position: i })),
          ...(cp.threads
            ? { threads: cp.threads.map((th) => ({ ...th, tabIds: [...th.tabIds] })) }
            : { threads: undefined }),
          updatedAt: now
        };
      })
    },
    {
      eventType: 'checkpoint_rolled_back',
      entityId: workspaceId,
      summary: `Rolled back "${targetWs.name}" to checkpoint "${cp.label}"`
    },
    now
  );
}

/**
 * Formats a workspace as a clean, shareable Markdown Resumption Brief
 * for developer handoffs, PR descriptions, or personal notes without any cloud sync.
 */
export function formatWorkspaceBriefMarkdown(workspace: Workspace): string {
  const ordered = [...workspace.tabs].sort((a, b) => a.position - b.position);
  const doneCount = ordered.filter((t) => t.done).length;
  const lines: string[] = [
    `# ${workspace.name}`,
    `Status: ${workspace.status ?? 'active'} · ${ordered.length} tab${ordered.length === 1 ? '' : 's'} (${doneCount}/${ordered.length} reviewed)`,
    ''
  ];

  if (workspace.contextNote.trim()) {
    lines.push('## Where I left off', workspace.contextNote.trim(), '');
  }
  if (workspace.nextStep.trim()) {
    lines.push('## Next step', workspace.nextStep.trim(), '');
  }

  const threads = workspace.threads ?? [];
  if (threads.length > 0) {
    lines.push('## Threads & Tabs');
    const assignedIds = new Set<string>();
    for (const th of threads) {
      const thTabs = ordered.filter((t) => t.threadId === th.id || th.tabIds.includes(t.id));
      if (thTabs.length === 0) continue;
      lines.push(`### ${th.name}`);
      for (const tab of thTabs) {
        assignedIds.add(tab.id);
        lines.push(`- [${tab.done ? 'x' : ' '}] [${tab.title}](${tab.url})`);
      }
      lines.push('');
    }
    const remaining = ordered.filter((t) => !assignedIds.has(t.id));
    if (remaining.length > 0) {
      lines.push('### General');
      for (const tab of remaining) {
        lines.push(`- [${tab.done ? 'x' : ' '}] [${tab.title}](${tab.url})`);
      }
      lines.push('');
    }
  } else if (ordered.length > 0) {
    lines.push('## Saved Tabs');
    for (const tab of ordered) {
      lines.push(`- [${tab.done ? 'x' : ' '}] [${tab.title}](${tab.url})`);
    }
    lines.push('');
  }

  return lines.join('\n').trim();
}

/**
 * Generates a truthful deterministic capture-note prefill from selected LiveTabs
 * without any external AI calls. User always owns and can edit before saving.
 */
export function buildDeterministicCaptureDraft(
  tabs: LiveTab[],
  fallbackName = ''
): { suggestedName: string; whereLeftOff: string; nextStep: string } {
  if (tabs.length === 0) {
    return { suggestedName: fallbackName, whereLeftOff: '', nextStep: '' };
  }
  const activeTab = tabs.find((t) => t.active) ?? tabs[0];
  const domains = Array.from(
    new Set(tabs.map((t) => extractDomain(t.url)).filter(Boolean))
  ).slice(0, 3);
  const entities = Array.from(
    new Set(tabs.flatMap((t) => extractDevEntityKeys(t.title, t.url)))
  ).slice(0, 2);

  const entityText = entities
    .map((e) => e.replace(/^[a-z]+:/, ''))
    .join(', ');
  const suggestedName =
    fallbackName.trim() ||
    (entityText ? `${entityText} (${domains[0] ?? 'Task'})` : activeTab.title.slice(0, 48));

  const whereLeftOff = `Paused ${tabs.length} tab${tabs.length === 1 ? '' : 's'} (${domains.join(', ')}); last active on "${activeTab.title}".`;
  const nextStep = `Review "${activeTab.title}" and finish the remaining open pages.`;

  return { suggestedName, whereLeftOff, nextStep };
}

export function recordParkOperationInStore(
  store: ContextStore,
  params: {
    workspaceId: string;
    workspaceName: string;
    checkpointId?: string;
    tabs: LiveTab[];
    closedTabCount: number;
    threadIdByUrl?: Record<string, string>;
  },
  now = Date.now()
): { store: ContextStore; parkOperation: ParkOperation } {
  const snapshots: ParkedTabSnapshot[] = params.tabs
    .filter((t) => !t.isRestricted && !t.isInternal)
    .map((t, idx) => ({
      url: t.url,
      title: t.title,
      faviconUrl: t.faviconUrl,
      position: typeof t.position === 'number' ? t.position : idx,
      pinned: Boolean(t.pinned),
      active: Boolean(t.active),
      originalWindowId: t.windowId,
      windowIndex: t.windowIndex,
      ...(params.threadIdByUrl?.[normalizeUrlForComparison(t.url)]
        ? { threadId: params.threadIdByUrl[normalizeUrlForComparison(t.url)] }
        : {})
    }));

  const parkOperation: ParkOperation = {
    id: createId(),
    workspaceId: params.workspaceId,
    workspaceName: params.workspaceName,
    ...(params.checkpointId ? { checkpointId: params.checkpointId } : {}),
    status: 'committed',
    tabs: snapshots,
    closedTabCount: params.closedTabCount,
    createdAt: now
  };

  const recoveryEntry: RecoveryRecord = {
    id: createId(),
    recordType: 'park_snapshot',
    label: `Parked "${params.workspaceName}" (${snapshots.length} tabs closed cleanly)`,
    relatedWorkspaceId: params.workspaceId,
    tabCount: snapshots.length,
    liveTabsSnapshot: snapshots.map((s) => ({
      title: s.title,
      url: s.url,
      domain: extractDomain(s.url),
      faviconUrl: s.faviconUrl,
      pinned: s.pinned,
      windowIndex: s.windowIndex
    })),
    createdAt: now,
    expiresAt: now + THIRTY_DAYS_MS
  };

  const withRecord: ContextStore = {
    ...store,
    parkOperations: [parkOperation, ...(store.parkOperations ?? [])].slice(0, 30),
    recoveryRecords: [recoveryEntry, ...store.recoveryRecords].slice(0, 40)
  };

  return {
    store: appendActivityEvent(
      withRecord,
      {
        eventType: 'workspace_parked',
        entityId: params.workspaceId,
        summary: `Parked "${params.workspaceName}" and closed ${params.closedTabCount} tab(s)`
      },
      now
    ),
    parkOperation
  };
}

export function markParkOperationUndoneInStore(
  store: ContextStore,
  parkId: string,
  summary: string,
  now = Date.now()
): ContextStore {
  const target = (store.parkOperations ?? []).find((p) => p.id === parkId);
  if (!target) return store;

  const updated: ContextStore = {
    ...store,
    parkOperations: (store.parkOperations ?? []).map((p) =>
      p.id === parkId
        ? { ...p, status: 'undone', undoneAt: now, undoResultSummary: summary }
        : p
    )
  };

  return appendActivityEvent(
    updated,
    {
      eventType: 'workspace_park_undone',
      entityId: target.workspaceId,
      summary: `Undid Park for "${target.workspaceName}": ${summary}`
    },
    now
  );
}
