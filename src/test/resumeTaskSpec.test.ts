import { afterEach, describe, expect, it, vi } from 'vitest';
import { RestoreRun, SavedTab, Workspace } from '../app/types';
import {
  executeJournaledRestore,
  inspectRestorePreflight,
  requestStopRestoreRun
} from '../workspace/restoreService';
import { clearChromeMock, installChromeMock } from './setup';

afterEach(() => {
  clearChromeMock();
});

function buildSampleTask(): Workspace {
  const tabs: SavedTab[] = [
    { id: 't1', title: 'Auth Spec RFC', url: 'https://oauth.net/2/pkce/', position: 0, pinned: true, threadId: 'th-auth' },
    { id: 't2', title: 'Login Bug #10', url: 'https://github.com/org/api/issues?id=10', position: 1, pinned: false, threadId: 'th-auth' },
    { id: 't3', title: 'Session Docs', url: 'https://site.com/docs?utm_source=x', position: 2, pinned: false, threadId: 'th-auth' },
    { id: 't4', title: 'Token Refresh Guide', url: 'https://auth0.com/docs/refresh', position: 3, pinned: false, threadId: 'th-auth' },
    { id: 't5', title: 'Django Endpoints', url: 'https://djangoproject.com/en/docs/api/', position: 4, pinned: false, threadId: 'th-api' },
    { id: 't6', title: 'Local Test Server', url: 'http://localhost:8000/health', position: 5, pinned: false, threadId: 'th-api' }
  ];

  return {
    id: 'ws-backend',
    name: 'Backend Development',
    status: 'paused',
    contextNote: 'Investigating auth flow and comparing API docs.',
    nextStep: 'Verify refresh-token handling.',
    tabs,
    threads: [
      { id: 'th-auth', name: 'Authentication research', tabIds: ['t1', 't2', 't3', 't4'] },
      { id: 'th-api', name: 'API implementation', tabIds: ['t5', 't6'] }
    ],
    checkpoints: [
      {
        id: 'cp-latest',
        label: 'Before refactor',
        createdAt: 5000,
        contextNote: 'Investigating auth flow and comparing API docs.',
        nextStep: 'Verify refresh-token handling.',
        tabs: tabs.map((t) => ({ ...t })),
        threads: [
          { id: 'th-auth', name: 'Authentication research', tabIds: ['t1', 't2', 't3', 't4'] },
          { id: 'th-api', name: 'API implementation', tabIds: ['t5', 't6'] }
        ]
      }
    ],
    createdAt: 1000,
    updatedAt: 5000
  };
}

describe('Resume Task Specification (RT-01 through RT-20)', () => {
  it('RT-01, RT-02, RT-15, RT-20: restores 6-tab task with 2 threads, preserves pinned ordering, rebuilds groups & records durable RestoreRun', async () => {
    let tabCounter = 100;
    const { mockChrome } = installChromeMock({
      windows: {
        getAll: vi.fn(async () => []),
        getLastFocused: vi.fn(async () => ({ id: 1 })),
        get: vi.fn(async () => ({ id: 99, tabs: [] })),
        create: vi.fn(async () => ({ id: 99, tabs: [{ id: ++tabCounter, status: 'loading' }] })),
        update: vi.fn(async () => ({}))
      } as unknown as typeof chrome.windows,
      tabs: {
        query: vi.fn(async () => []),
        create: vi.fn(async () => ({ id: ++tabCounter, status: 'loading' })),
        update: vi.fn(async () => ({})),
        group: vi.fn(async () => 401)
      } as unknown as typeof chrome.tabs
    });

    const task = buildSampleTask();
    const persistedSnapshots: RestoreRun[] = [];
    const run = await executeJournaledRestore({
      workspace: task,
      checkpointId: 'cp-latest',
      selectedTabs: task.tabs,
      duplicatePolicy: 'separate_copies',
      layoutMode: 'single_new_window',
      applyChromeTabGroups: true,
      onProgress: (snap) => {
        persistedSnapshots.push(snap);
      }
    });

    expect(run.status).toBe('completed');
    expect(run.createdTabIds).toHaveLength(6);
    expect(run.targetWindowIds).toEqual([99]);
    // Pinned tab (t1) opened first in new window creation
    expect(mockChrome.windows.create).toHaveBeenCalledWith({
      url: 'https://oauth.net/2/pkce/',
      focused: true
    });
    expect(mockChrome.tabs.update).toHaveBeenCalledWith(101, { pinned: true });
    // Two unpinned thread groups created via chrome.tabs.group
    expect(mockChrome.tabs.group).toHaveBeenCalledTimes(2);
    // Durable progress persisted before & after operations
    expect(persistedSnapshots.length).toBeGreaterThanOrEqual(7);
  });

  it('RT-03: resumes only selected thread tabs cleanly', async () => {
    let tabCounter = 200;
    const { mockChrome } = installChromeMock({
      windows: {
        getAll: vi.fn(async () => []),
        create: vi.fn(async () => ({ id: 55, tabs: [{ id: ++tabCounter }] })),
        get: vi.fn(async () => ({ id: 55 })),
        update: vi.fn()
      } as unknown as typeof chrome.windows
    });

    const task = buildSampleTask();
    const apiTabs = task.tabs.filter((t) => t.threadId === 'th-api');
    const run = await executeJournaledRestore({
      workspace: task,
      checkpointId: 'current',
      selectedTabs: apiTabs,
      duplicatePolicy: 'separate_copies',
      layoutMode: 'single_new_window',
      applyChromeTabGroups: false
    });

    expect(run.status).toBe('completed');
    expect(run.createdTabIds).toHaveLength(2);
    expect(mockChrome.windows.create).toHaveBeenCalledWith({
      url: 'https://djangoproject.com/en/docs/api/',
      focused: true
    });
  });

  it('RT-04, RT-05, RT-06, RT-07, RT-18, RT-19: conservative duplicate detection distinguishes ?id=10 vs ?id=20, handles Option A vs Option B, and detects All-Open', async () => {
    installChromeMock({
      windows: {
        getAll: vi.fn(async () => [
          {
            id: 10,
            focused: true,
            tabs: [
              { id: 1, index: 0, title: 'Session Docs Clean', url: 'https://site.com/docs' }, // matches ?utm_source=x cleanly
              { id: 2, index: 1, title: 'Login Bug #20', url: 'https://github.com/org/api/issues?id=20' } // DIFFERENT from ?id=10!
            ]
          },
          {
            id: 20,
            focused: false,
            tabs: [
              { id: 3, index: 0, title: 'Local Health', url: 'http://localhost:8000/health' }
            ]
          }
        ]),
        create: vi.fn(async (opts: { url?: string }) => ({ id: 99, tabs: [{ id: 901, url: opts?.url }] })),
        get: vi.fn(async () => ({ id: 99 })),
        update: vi.fn(async () => ({}))
      } as unknown as typeof chrome.windows,
      tabs: {
        query: vi.fn(async () => [
          { id: 1, url: 'https://site.com/docs' },
          { id: 2, url: 'https://github.com/org/api/issues?id=20' },
          { id: 3, url: 'http://localhost:8000/health' }
        ]),
        create: vi.fn(async (p) => ({ id: Math.floor(Math.random() * 1000), url: p.url })),
        update: vi.fn(async () => ({}))
      } as unknown as typeof chrome.tabs
    });

    const task = buildSampleTask();
    const report = await inspectRestorePreflight({ workspace: task, checkpointId: 'cp-latest' });

    expect(report.exactDuplicateCount).toBe(2); // site.com/docs + localhost:8000/health across Window 1 & Window 2
    expect(report.possibleDuplicateCount).toBe(1); // github issues?id=10 vs ?id=20 -> Possible match, NOT exact duplicate!
    expect(report.allAlreadyOpen).toBe(false);
    expect(report.openWindowSpreadCount).toBe(2);

    // Option B (Skip exact duplicates) skips exactly the 2 exact matches and opens the remaining 4 (including ?id=10!)
    const skipRun = await executeJournaledRestore({
      workspace: task,
      checkpointId: 'cp-latest',
      selectedTabs: task.tabs,
      duplicatePolicy: 'skip_existing',
      layoutMode: 'single_new_window',
      applyChromeTabGroups: false
    });
    expect(skipRun.skippedTabIds.sort()).toEqual(['t3', 't6']);
    expect(skipRun.createdTabIds).toHaveLength(4);
    expect(skipRun.createdTabIds.some((c) => c.savedTabId === 't2')).toBe(true);
  });

  it('RT-08, RT-09, RT-10, RT-17: invalid URLs or single-tab errors produce partial result while continuing remaining tabs and preserving checkpoint', async () => {
    installChromeMock({
      windows: {
        getAll: vi.fn(async () => []),
        create: vi.fn(async () => ({ id: 88, tabs: [{ id: 1 }] })),
        get: vi.fn(async () => ({ id: 88 })),
        update: vi.fn()
      } as unknown as typeof chrome.windows
    });

    const task = buildSampleTask();
    const originalCheckpointCount = task.checkpoints!.length;
    const withBadTab: SavedTab[] = [
      ...task.tabs,
      { id: 'bad-1', title: 'Internal Restricted', url: 'chrome://settings/', position: 6, pinned: false }
    ];

    const run = await executeJournaledRestore({
      workspace: task,
      checkpointId: 'cp-latest',
      selectedTabs: withBadTab,
      duplicatePolicy: 'separate_copies',
      layoutMode: 'single_new_window',
      applyChromeTabGroups: false
    });

    expect(run.status).toBe('partial');
    expect(run.createdTabIds).toHaveLength(6);
    expect(run.failedTabs).toHaveLength(1);
    expect(run.failedTabs[0].savedTabId).toBe('bad-1');
    expect(task.checkpoints).toHaveLength(originalCheckpointCount);

    // RT-09: if window creation itself fails, zero false-success reported
    installChromeMock({
      windows: {
        getAll: vi.fn(async () => []),
        create: vi.fn(async () => {
          throw new Error('Window creation rejected by browser policy');
        })
      } as unknown as typeof chrome.windows
    });

    const failedRun = await executeJournaledRestore({
      workspace: task,
      checkpointId: 'cp-latest',
      selectedTabs: [task.tabs[0]],
      duplicatePolicy: 'separate_copies',
      layoutMode: 'single_new_window',
      applyChromeTabGroups: false
    });
    expect(failedRun.status).toBe('failed');
    expect(failedRun.createdTabIds).toHaveLength(0);
  });

  it('RT-11, RT-12, RT-13, RT-16: recovers interrupted run without duplicating created tabs, honors Stop request, handles closed target window, and handles missing tabGroups API', async () => {
    let createdCounter = 500;
    const { mockChrome } = installChromeMock({
      windows: {
        getAll: vi.fn(async () => []),
        // Simulate target window 333 was closed by user before resuming interrupted run!
        get: vi.fn(async () => {
          throw new Error('No window with id: 333');
        }),
        create: vi.fn(async () => ({ id: 444, tabs: [{ id: ++createdCounter }] })),
        update: vi.fn()
      } as unknown as typeof chrome.windows,
      permissions: {
        contains: vi.fn(async ({ permissions }) => !(permissions as string[]).includes('tabGroups')),
        request: vi.fn(async () => false)
      } as unknown as typeof chrome.permissions
    });

    const task = buildSampleTask();
    const interruptedRun: RestoreRun = {
      id: 'run-interrupted-1',
      taskId: task.id,
      taskName: task.name,
      checkpointId: 'cp-latest',
      status: 'interrupted',
      duplicatePolicy: 'separate_copies',
      layoutMode: 'single_new_window',
      applyChromeTabGroups: true,
      plannedTabIds: ['t1', 't2', 't3', 't4', 't5', 't6'],
      targetWindowIds: [333],
      createdTabIds: [
        { savedTabId: 't1', browserTabId: 91, windowId: 333, url: task.tabs[0].url, title: task.tabs[0].title, loadingState: 'complete', createdAt: 1000 },
        { savedTabId: 't2', browserTabId: 92, windowId: 333, url: task.tabs[1].url, title: task.tabs[1].title, loadingState: 'complete', createdAt: 1010 }
      ],
      skippedTabIds: [],
      failedTabs: [],
      currentIndex: 2,
      startedAt: 1000
    };

    const recovered = await executeJournaledRestore({
      workspace: task,
      checkpointId: 'cp-latest',
      selectedTabs: task.tabs,
      duplicatePolicy: 'separate_copies',
      layoutMode: 'single_new_window',
      applyChromeTabGroups: true,
      existingInterruptedRun: interruptedRun
    });

    // Only opens remaining 4 tabs (t3..t6) into fresh window 444 without duplicating t1..t2!
    expect(recovered.status).toBe('completed');
    expect(recovered.createdTabIds).toHaveLength(6);
    expect(mockChrome.windows.create).toHaveBeenCalledTimes(1);
    expect(mockChrome.tabs.create).toHaveBeenCalledTimes(3); // 1 in create + 3 in tabs.create = 4 missing tabs!
    // RT-16: Graceful note when tabGroups permission absent
    expect(recovered.chromeGroupsUnavailableReason).toMatch(/permission is unavailable/i);

    // RT-12: Stop mid-run cancels cleanly while keeping already-created tabs open
    installChromeMock({
      windows: {
        getAll: vi.fn(async () => []),
        create: vi.fn(async () => {
          requestStopRestoreRun('stop-test-id');
          return { id: 777, tabs: [{ id: 1 }] };
        }),
        get: vi.fn(async () => ({ id: 777 })),
        update: vi.fn()
      } as unknown as typeof chrome.windows
    });

    let activeRunId = '';
    const stoppedRun = await executeJournaledRestore({
      workspace: task,
      checkpointId: 'cp-latest',
      selectedTabs: task.tabs,
      duplicatePolicy: 'separate_copies',
      layoutMode: 'single_new_window',
      applyChromeTabGroups: false,
      onProgress: (snap) => {
        activeRunId = snap.id;
        if (snap.createdTabIds.length === 1) {
          requestStopRestoreRun(activeRunId);
        }
      }
    });
    expect(stoppedRun.status).toBe('cancelled');
    expect(stoppedRun.createdTabIds.length).toBeLessThan(6);
  });
});
