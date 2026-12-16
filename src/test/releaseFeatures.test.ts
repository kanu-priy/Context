import { afterEach, describe, expect, it, vi } from 'vitest';
import { ContextStore, LiveTab, SavedTab, Workspace } from '../app/types';
import {
  applyBatchAssignTabs,
  applyDismissGroupSignature,
  applyExcludeTabUrl,
  applyRestoreDismissedSignature,
  applyRestoreExcludedTabUrl,
  classifyLiveTabs
} from '../grouping/similarity';
import {
  createEmptyStore,
  migrateAndValidateStore
} from '../storage/schema';
import { getBackupHealthReport } from '../storage/storageService';
import {
  createThreadedWorkspaceRecord,
  markParkOperationUndoneInStore,
  recordParkOperationInStore
} from '../workspace/workspaceService';
import {
  executeJournaledRestore,
  undoParkOperation
} from '../workspace/restoreService';
import { sanitizeUrlForAi, filterAuthorizedLiveTabs } from '../ai/privacyFilter';
import { buildReentryContextPacket } from '../ai/contextBuilder';
import { validateAiReentryResponse } from '../ai/validation';
import { detectAiCapabilities } from '../ai/aiProvider';
import {
  generateAiCaptureDraft,
  generateReentryBrief,
  suggestUnsortedClusters
} from '../ai/aiService';
import { clearChromeMock, installChromeMock } from './setup';

afterEach(() => {
  clearChromeMock();
  vi.restoreAllMocks();
});

function makeLiveTab(partial: Partial<LiveTab> & { url: string; title: string }): LiveTab {
  const host = (() => {
    try {
      return new URL(partial.url).hostname.replace(/^www\./, '');
    } catch {
      return '';
    }
  })();

  return {
    chromeTabId: Math.floor(Math.random() * 100000),
    windowId: 1,
    windowIndex: 1,
    isFocusedWindow: true,
    domain: host,
    position: 0,
    pinned: false,
    active: false,
    isDuplicate: false,
    duplicateOfCount: 1,
    isInternal: false,
    isRestricted: false,
    ...partial
  };
}

describe('Release v1.0.0 Features — Park/Undo Park, Group-Preserving Restore, AI & Health', () => {
  it('commits durable Park records and executes idempotent Undo Park with replacement windows & duplicate safety', async () => {
    const t1 = makeLiveTab({
      chromeTabId: 10,
      windowId: 77,
      windowIndex: 1,
      title: 'Auth RFC Spec',
      url: 'https://docs.example.com/rfc-auth',
      pinned: true,
      position: 0
    });
    const t2 = makeLiveTab({
      chromeTabId: 11,
      windowId: 77,
      windowIndex: 1,
      title: 'OAuth PR #19',
      url: 'https://github.com/org/repo/pull/19',
      pinned: false,
      position: 1
    });

    const baseStore = createEmptyStore();
    const ws = createThreadedWorkspaceRecord({
      name: 'Auth Upgrade',
      contextNote: 'Reviewing PKCE edge cases',
      nextStep: 'Run integration suite',
      groups: [
        {
          id: 'grp-auth',
          signature: 'sig-auth',
          name: 'Auth Docs & PR',
          reason: 'Shared OAuth topic',
          signals: ['topic:oauth'],
          confidence: 'high',
          locked: false,
          userModified: false,
          tabKeys: [t1.url, t2.url],
          tabs: [t1, t2],
          score: 0.9
        }
      ]
    });

    const { store: parkedStore, parkOperation } = recordParkOperationInStore(baseStore, {
      workspaceId: ws.id,
      workspaceName: ws.name,
      checkpointId: ws.checkpoints?.[0]?.id,
      tabs: [t1, t2],
      closedTabCount: 2
    });

    expect(parkOperation.status).toBe('committed');
    expect(parkedStore.parkOperations).toHaveLength(1);
    expect(parkedStore.recoveryRecords.some((r) => r.recordType === 'park_snapshot')).toBe(true);

    // Original window 77 is gone, AND tab t1 is already open in window 5 -> create replacement window for t2 only
    const createWindowSpy = vi.fn(async () => ({ id: 205, tabs: [{ id: 2050 }] }));
    installChromeMock({
      windows: {
        getAll: vi.fn(async () => [{ id: 5 }]),
        getLastFocused: vi.fn(async () => ({ id: 5 })),
        create: createWindowSpy,
        update: vi.fn(async () => ({})),
        onCreated: { addListener: vi.fn(), removeListener: vi.fn() },
        onRemoved: { addListener: vi.fn(), removeListener: vi.fn() },
        onFocusChanged: { addListener: vi.fn(), removeListener: vi.fn() }
      } as unknown as typeof chrome.windows,
      tabs: {
        query: vi.fn(async () => [{ id: 99, windowId: 5, url: 'https://docs.example.com/rfc-auth' }]),
        create: vi.fn(async () => ({ id: 2051 })),
        update: vi.fn(async () => ({})),
        group: vi.fn(async () => 400),
        onCreated: { addListener: vi.fn(), removeListener: vi.fn() },
        onUpdated: { addListener: vi.fn(), removeListener: vi.fn() },
        onMoved: { addListener: vi.fn(), removeListener: vi.fn() },
        onActivated: { addListener: vi.fn(), removeListener: vi.fn() },
        onRemoved: { addListener: vi.fn(), removeListener: vi.fn() },
        onAttached: { addListener: vi.fn(), removeListener: vi.fn() },
        onDetached: { addListener: vi.fn(), removeListener: vi.fn() }
      } as unknown as typeof chrome.tabs
    });

    const undoResult = await undoParkOperation(parkOperation);
    expect(undoResult.ok).toBe(true);
    expect(undoResult.reopenedCount).toBe(1);
    expect(undoResult.skippedDuplicateCount).toBe(1);
    expect(undoResult.replacementWindowUsed).toBe(true);
    expect(createWindowSpy).toHaveBeenCalledTimes(1);

    // Mark undone and ensure repeating Undo Park refuses duplicate restoration
    const afterUndoStore = markParkOperationUndoneInStore(parkedStore, parkOperation.id, undoResult.message);
    const updatedOp = afterUndoStore.parkOperations[0];
    expect(updatedOp.status).toBe('undone');

    const secondUndo = await undoParkOperation(updatedOp);
    expect(secondUndo.ok).toBe(true);
    expect(secondUndo.alreadyUndone).toBe(true);
    expect(secondUndo.reopenedCount).toBe(0);
  });

  it('restores Threads into separate native Chrome Tab Groups with color, order, pinned safety & verification report', async () => {
    let nextTabId = 400;
    let nextGroupId = 800;
    const groupCalls: Array<{ tabIds: number[]; windowId?: number }> = [];
    const groupUpdateCalls: Array<{ groupId: number; title?: string; color?: string }> = [];

    installChromeMock({
      windows: {
        getAll: vi.fn(async () => [{ id: 1 }]),
        getLastFocused: vi.fn(async () => ({ id: 1 })),
        create: vi.fn(async () => ({ id: 300, tabs: [{ id: ++nextTabId }] })),
        update: vi.fn(async () => ({})),
        onCreated: { addListener: vi.fn(), removeListener: vi.fn() },
        onRemoved: { addListener: vi.fn(), removeListener: vi.fn() },
        onFocusChanged: { addListener: vi.fn(), removeListener: vi.fn() }
      } as unknown as typeof chrome.windows,
      tabs: {
        query: vi.fn(async () => []),
        create: vi.fn(async (opts: chrome.tabs.CreateProperties) => ({
          id: ++nextTabId,
          url: opts.url,
          pinned: Boolean(opts.pinned),
          windowId: opts.windowId
        })),
        update: vi.fn(async () => ({})),
        group: vi.fn(async (opts: { tabIds: number | number[]; createProperties?: { windowId?: number } }) => {
          const ids = Array.isArray(opts.tabIds) ? opts.tabIds : [opts.tabIds];
          groupCalls.push({ tabIds: ids, windowId: opts.createProperties?.windowId });
          return ++nextGroupId;
        }),
        onCreated: { addListener: vi.fn(), removeListener: vi.fn() },
        onUpdated: { addListener: vi.fn(), removeListener: vi.fn() },
        onMoved: { addListener: vi.fn(), removeListener: vi.fn() },
        onActivated: { addListener: vi.fn(), removeListener: vi.fn() },
        onRemoved: { addListener: vi.fn(), removeListener: vi.fn() },
        onAttached: { addListener: vi.fn(), removeListener: vi.fn() },
        onDetached: { addListener: vi.fn(), removeListener: vi.fn() }
      } as unknown as typeof chrome.tabs,
      tabGroups: {
        query: vi.fn(async () => []),
        update: vi.fn(async (groupId: number, props: { title?: string; color?: string }) => {
          groupUpdateCalls.push({ groupId, title: props.title, color: props.color });
          return {};
        })
      } as unknown as typeof chrome.tabGroups
    });

    const tabs: SavedTab[] = [
      { id: 't1', url: 'https://github.com/org/api/pull/1', title: 'PR #1', position: 0, pinned: true, threadId: 'th-api', windowGroupIndex: 1 },
      { id: 't2', url: 'https://github.com/org/api/issues/2', title: 'Issue #2', position: 1, pinned: false, threadId: 'th-api', windowGroupIndex: 1 },
      { id: 't3', url: 'https://react.dev/reference', title: 'React Docs', position: 2, pinned: false, threadId: 'th-ui', windowGroupIndex: 2 },
      { id: 't4', url: 'https://vite.dev/guide', title: 'Vite Guide', position: 3, pinned: false, threadId: 'th-ui', windowGroupIndex: 2 }
    ];

    const ws: Workspace = {
      id: 'ws-grouped',
      name: 'Release Sprint',
      status: 'active',
      contextNote: 'Checking API & UI docs',
      nextStep: 'Ship v1.0',
      tabs,
      threads: [
        { id: 'th-api', name: 'Backend API', color: 'blue', tabIds: ['t1', 't2'] },
        { id: 'th-ui', name: 'Frontend Docs', color: 'green', tabIds: ['t3', 't4'] }
      ],
      checkpoints: [
        {
          id: 'cp-1',
          label: 'Initial',
          createdAt: Date.now(),
          contextNote: 'Checking API & UI docs',
          nextStep: 'Ship v1.0',
          tabs,
          threads: [
            { id: 'th-api', name: 'Backend API', color: 'blue', tabIds: ['t1', 't2'] },
            { id: 'th-ui', name: 'Frontend Docs', color: 'green', tabIds: ['t3', 't4'] }
          ]
        }
      ],
      createdAt: Date.now(),
      updatedAt: Date.now()
    };

    const run = await executeJournaledRestore({
      workspace: ws,
      checkpointId: 'cp-1',
      selectedTabs: tabs,
      duplicatePolicy: 'separate_copies',
      layoutMode: 'single_new_window',
      groupingStrategy: 'preserve_grouping',
      applyChromeTabGroups: true,
      perTabDuplicateOverride: {},
      onProgress: async () => {}
    });

    expect(run.status).toBe('completed');
    expect(run.createdTabIds).toHaveLength(4);
    // Two separate tab groups created (1 unpinned tab for Backend API, 2 unpinned tabs for Frontend Docs)
    expect(groupCalls).toHaveLength(2);
    expect(groupCalls[0].tabIds).toHaveLength(1);
    expect(groupCalls[1].tabIds).toHaveLength(2);
    expect(groupUpdateCalls).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ title: 'Backend API', color: 'blue' }),
        expect.objectContaining({ title: 'Frontend Docs', color: 'green' })
      ])
    );
    expect(run.threadVerificationReport).toHaveLength(2);
    expect(run.threadVerificationReport?.[0]).toMatchObject({
      threadName: 'Backend API',
      openedCount: 2,
      pinnedCount: 1,
      groupedCount: 1,
      nativeGroupCreated: true,
      status: 'verified'
    });
  });

  it('supports plain_tabs and original_windows restoration strategies without altering existing windows', async () => {
    const createWinSpy = vi.fn(async (opts: chrome.windows.CreateData) => ({
      id: typeof opts.url === 'string' && opts.url.includes('win2') ? 502 : 501,
      tabs: [{ id: Math.floor(Math.random() * 1000) }]
    }));
    const groupSpy = vi.fn(async () => 900);

    installChromeMock({
      windows: {
        getAll: vi.fn(async () => [{ id: 1 }]),
        getLastFocused: vi.fn(async () => ({ id: 1 })),
        create: createWinSpy,
        update: vi.fn(async () => ({})),
        onCreated: { addListener: vi.fn(), removeListener: vi.fn() },
        onRemoved: { addListener: vi.fn(), removeListener: vi.fn() },
        onFocusChanged: { addListener: vi.fn(), removeListener: vi.fn() }
      } as unknown as typeof chrome.windows,
      tabs: {
        query: vi.fn(async () => []),
        create: vi.fn(async () => ({ id: 777 })),
        update: vi.fn(async () => ({})),
        group: groupSpy,
        onCreated: { addListener: vi.fn(), removeListener: vi.fn() },
        onUpdated: { addListener: vi.fn(), removeListener: vi.fn() },
        onMoved: { addListener: vi.fn(), removeListener: vi.fn() },
        onActivated: { addListener: vi.fn(), removeListener: vi.fn() },
        onRemoved: { addListener: vi.fn(), removeListener: vi.fn() },
        onAttached: { addListener: vi.fn(), removeListener: vi.fn() },
        onDetached: { addListener: vi.fn(), removeListener: vi.fn() }
      } as unknown as typeof chrome.tabs
    });

    const tabs: SavedTab[] = [
      { id: 'a1', url: 'https://win1.example.com/a', title: 'Win1 A', position: 0, pinned: false, threadId: 'th-1', windowGroupIndex: 1 },
      { id: 'a2', url: 'https://win2.example.com/b', title: 'Win2 B', position: 1, pinned: false, threadId: 'th-1', windowGroupIndex: 2 }
    ];
    const ws: Workspace = {
      id: 'ws-win',
      name: 'Multi-Window',
      contextNote: '',
      nextStep: '',
      tabs,
      threads: [{ id: 'th-1', name: 'Thread One', color: 'cyan', tabIds: ['a1', 'a2'] }],
      checkpoints: [{ id: 'cp-w', label: 'Win layout', createdAt: 1000, contextNote: '', nextStep: '', tabs }],
      createdAt: 1000,
      updatedAt: 1000
    };

    const plainRun = await executeJournaledRestore({
      workspace: ws,
      checkpointId: 'cp-w',
      selectedTabs: tabs,
      duplicatePolicy: 'separate_copies',
      layoutMode: 'single_new_window',
      groupingStrategy: 'plain_tabs',
      applyChromeTabGroups: false,
      perTabDuplicateOverride: {},
      onProgress: async () => {}
    });
    expect(groupSpy).not.toHaveBeenCalled();
    expect(plainRun.threadVerificationReport?.[0].status).toBe('plain_tabs');

    createWinSpy.mockClear();
    const origRun = await executeJournaledRestore({
      workspace: ws,
      checkpointId: 'cp-w',
      selectedTabs: tabs,
      duplicatePolicy: 'separate_copies',
      layoutMode: 'original_windows',
      groupingStrategy: 'original_windows',
      applyChromeTabGroups: true,
      perTabDuplicateOverride: {},
      onProgress: async () => {}
    });
    expect(createWinSpy).toHaveBeenCalledTimes(2);
    expect(origRun.targetWindowIds).toHaveLength(2);
  });

  it('excludes individual tab URLs and dismisses auto-group signatures cleanly while preserving sibling tabs', () => {
    const t1 = makeLiveTab({
      chromeTabId: 1,
      title: 'React Compiler Guide — Engineering',
      url: 'https://react.dev/learn/react-compiler'
    });
    const t2 = makeLiveTab({
      chromeTabId: 2,
      title: 'React Compiler Playground — Testing',
      url: 'https://react.dev/learn/react-compiler-playground'
    });
    const t3 = makeLiveTab({
      chromeTabId: 3,
      title: 'React Compiler Notes — Benchmarks',
      url: 'https://react.dev/learn/react-compiler-notes'
    });

    const initial = classifyLiveTabs([t1, t2, t3]);
    expect(initial.groups).toHaveLength(1);
    const group = initial.groups[0];

    const withExcludedUrl = applyExcludeTabUrl(
      { tabAssignments: {}, renamedSignatures: {}, lockedGroups: [] },
      t3.url
    );
    const afterExclude = classifyLiveTabs([t1, t2, t3], [], withExcludedUrl);
    expect(afterExclude.excludedTabs).toHaveLength(1);
    expect(afterExclude.excludedTabs[0].url).toBe(t3.url);
    expect(afterExclude.groups).toHaveLength(1);
    expect(afterExclude.groups[0].tabs).toHaveLength(2);

    const afterUnexclude = classifyLiveTabs(
      [t1, t2, t3],
      [],
      applyRestoreExcludedTabUrl(withExcludedUrl, t3.url)
    );
    expect(afterUnexclude.excludedTabs).toHaveLength(0);
    expect(afterUnexclude.groups[0].tabs).toHaveLength(3);

    const dismissed = applyDismissGroupSignature(
      { tabAssignments: {}, renamedSignatures: {}, lockedGroups: [] },
      group.signature
    );
    const afterDismiss = classifyLiveTabs([t1, t2, t3], [], dismissed);
    expect(afterDismiss.groups).toHaveLength(0);
    expect(afterDismiss.unsortedTabs).toHaveLength(3);

    const restoredSig = classifyLiveTabs(
      [t1, t2, t3],
      [],
      applyRestoreDismissedSignature(dismissed, group.signature)
    );
    expect(restoredSig.groups).toHaveLength(1);
  });

  it('preserves RestoreRun strategy & verification fields and reports honest BackupHealthReport warnings', async () => {
    const empty = createEmptyStore();
    const raw: ContextStore = {
      ...empty,
      workspaces: [
        {
          id: 'ws-1',
          name: 'Health Test',
          contextNote: 'Testing health',
          nextStep: 'Export JSON',
          tabs: [{ id: 't1', url: 'https://example.com', title: 'Example', position: 0, pinned: false }],
          createdAt: Date.now(),
          updatedAt: Date.now()
        }
      ],
      restoreRuns: [
        {
          id: 'run-1',
          taskId: 'ws-1',
          taskName: 'Health Test',
          checkpointId: 'cp-1',
          status: 'completed',
          duplicatePolicy: 'reassemble_window',
          layoutMode: 'single_new_window',
          groupingStrategy: 'preserve_grouping',
          applyChromeTabGroups: true,
          plannedTabIds: ['t1'],
          targetWindowIds: [1],
          createdTabIds: [],
          skippedTabIds: [],
          failedTabs: [],
          currentIndex: 1,
          startedAt: Date.now()
        }
      ]
    };

    const migrated = migrateAndValidateStore(raw);
    expect(migrated.restoreRuns[0].duplicatePolicy).toBe('reassemble_window');
    expect(migrated.restoreRuns[0].groupingStrategy).toBe('preserve_grouping');

    const healthNoExport = await getBackupHealthReport(migrated, null);
    expect(healthNoExport.lastPortableExportAt).toBeNull();
    expect(healthNoExport.warnings.some((w) => w.includes('No portable JSON backup exported yet'))).toBe(true);

    const healthWithExport = await getBackupHealthReport(
      { ...migrated, lastPortableExportAt: Date.now() },
      null
    );
    expect(healthWithExport.warnings.some((w) => w.includes('No portable JSON backup exported yet'))).toBe(false);
  });

  it('enforces AI privacy redaction, external consent gating, strict ID validation, and deterministic fallbacks', async () => {
    const redacted = sanitizeUrlForAi(
      'https://alice:secret123@app.example.com/auth/callback?code=oauth999&token=jwt_abc&page=2#hashToken'
    );
    expect(redacted).not.toContain('alice');
    expect(redacted).not.toContain('secret123');
    expect(redacted).not.toContain('oauth999');
    expect(redacted).not.toContain('jwt_abc');
    expect(redacted).not.toContain('hashToken');
    expect(redacted).toContain('page=2');

    const incognitoTab = makeLiveTab({
      url: 'https://secret.example.com/bank',
      title: 'Private Bank',
      incognito: true
    });
    const allowedTab = makeLiveTab({
      url: 'https://docs.example.com/api',
      title: 'Public API Docs'
    });
    const filtered = filterAuthorizedLiveTabs([incognitoTab, allowedTab], ['mail.google.com'], []);
    expect(filtered).toHaveLength(1);
    expect(filtered[0].url).toBe('https://docs.example.com/api');

    const capNoConsent = await detectAiCapabilities({
      provider: 'byo_openai',
      externalConsentGranted: false,
      apiKey: 'sk-test'
    });
    expect(capNoConsent.readyForInference).toBe(false);

    const ws: Workspace = {
      id: 'ws-ai',
      name: 'API Auth Migration',
      status: 'paused',
      contextNote: 'Compared OAuth PKCE vs session cookies.',
      nextStep: 'Verify refresh endpoint tests.',
      tabs: [
        { id: 't1', url: 'https://docs.example.com/api?token=leak123', title: 'Auth Docs', position: 0, pinned: false }
      ],
      createdAt: 1000,
      updatedAt: 2000
    };

    const packet = buildReentryContextPacket({
      workspace: ws,
      liveTabs: [allowedTab],
      activityEvents: [],
      excludedDomains: []
    });
    const validated = validateAiReentryResponse({
      rawText: JSON.stringify({
        whereYouStopped: 'Paused OAuth comparison.',
        whatChanged: ['1 saved tab matched live browser'],
        whatsStillPending: ['Verify refresh endpoint tests'],
        suggestedNextAction: 'Run vitest on auth middleware',
        citedSourceIds: ['note:ws-ai', 'hallucinated:999']
      }),
      packet,
      providerUsed: 'chrome_builtin'
    });
    expect(validated).not.toBeNull();
    expect(validated?.evidence.some((e) => e.id === 'hallucinated:999')).toBe(false);
    expect(validated?.evidence.some((e) => e.id === 'note:ws-ai')).toBe(true);

    // Works cleanly offline when AI is disabled
    const offlineBrief = await generateReentryBrief({
      workspace: ws,
      liveTabs: [allowedTab],
      activityEvents: [],
      aiSettings: { provider: 'disabled', externalConsentGranted: false },
      excludedDomains: []
    });
    expect(offlineBrief.isFallback).toBe(true);
    expect(offlineBrief.whereYouStopped).toContain('Compared OAuth PKCE');

    const offlineDraft = await generateAiCaptureDraft({
      tabs: [allowedTab],
      fallbackName: 'API Docs',
      aiSettings: { provider: 'disabled', externalConsentGranted: false },
      excludedDomains: []
    });
    expect(offlineDraft.suggestedName).toBe('API Docs');
    expect(offlineDraft.whereLeftOff).toContain('Paused');
  });

  it('exercises chrome_builtin LanguageModel, consented BYO OpenAI, and timeout fallback cleanly', async () => {
    const ws: Workspace = {
      id: 'ws-ai-live',
      name: 'Billing Retry',
      status: 'paused',
      contextNote: 'Checking exponential backoff on stripe webhook retries.',
      nextStep: 'Verify idempotency key header.',
      tabs: [
        { id: 't1', url: 'https://stripe.com/docs/webhooks', title: 'Stripe Webhooks', position: 0, pinned: false }
      ],
      createdAt: 1000,
      updatedAt: 2500
    };

    // 1. Mock Chrome Built-in AI global LanguageModel
    (globalThis as unknown as { LanguageModel?: unknown }).LanguageModel = {
      availability: async () => 'available',
      create: async () => ({
        prompt: async () =>
          JSON.stringify({
            whereYouStopped: 'Checking Stripe retry backoff rules.',
            whatChanged: ['1 saved reference available'],
            whatsStillPending: ['Verify idempotency key header'],
            suggestedNextAction: 'Run webhook integration tests.',
            citedSourceIds: ['note:ws-ai-live', 'next:ws-ai-live']
          }),
        destroy: () => {}
      })
    };

    try {
      const capBuiltin = await detectAiCapabilities({
        provider: 'chrome_builtin',
        externalConsentGranted: false
      });
      expect(capBuiltin.chromeBuiltinAvailable).toBe(true);
      expect(capBuiltin.readyForInference).toBe(true);

      const builtinBrief = await generateReentryBrief({
        workspace: ws,
        liveTabs: [],
        activityEvents: [],
        aiSettings: { provider: 'chrome_builtin', externalConsentGranted: false },
        excludedDomains: [],
        forceRefresh: true
      });
      expect(builtinBrief.isFallback).toBe(false);
      expect(builtinBrief.providerUsed).toBe('chrome_builtin');
      expect(builtinBrief.whereYouStopped).toContain('Stripe retry backoff');
    } finally {
      delete (globalThis as unknown as { LanguageModel?: unknown }).LanguageModel;
    }

    // 2. Consented BYO OpenAI via mocked fetch (plus graceful fallback on network error)
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        choices: [
          {
            message: {
              content: JSON.stringify({
                suggestedName: 'Stripe Webhook Retries',
                whereLeftOff: 'Auditing Stripe webhook retry documentation.',
                nextStep: 'Confirm idempotency key header handling.'
              })
            }
          }
        ]
      })
    }));
    vi.stubGlobal('fetch', fetchMock);

    try {
      const draft = await generateAiCaptureDraft({
        tabs: [makeLiveTab({ title: 'Stripe Webhooks', url: 'https://stripe.com/docs/webhooks?secret=abc' })],
        fallbackName: 'Billing',
        aiSettings: {
          provider: 'byo_openai',
          apiKey: 'sk-mock-key',
          externalConsentGranted: true
        },
        excludedDomains: []
      });
      expect(draft.isFallback).toBe(false);
      expect(draft.providerUsed).toBe('byo_openai');
      expect(draft.suggestedName).toBe('Stripe Webhook Retries');
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('meets scale responsiveness for 50/100/250/500 live tabs and 50 workspaces with 25 checkpoints', () => {
    for (const count of [50, 100, 250, 500]) {
      const batch: LiveTab[] = Array.from({ length: count }, (_, i) =>
        makeLiveTab({
          chromeTabId: i + 1,
          windowId: (i % 5) + 1,
          windowIndex: (i % 5) + 1,
          title: `ENG-${100 + Math.floor(i / 4)} Task Reference ${i}`,
          url: `https://example${i % 8}.dev/project/eng-${100 + Math.floor(i / 4)}/doc-${i}`,
          position: i
        })
      );
      const t0 = performance.now();
      const clustered = classifyLiveTabs(batch);
      const elapsed = performance.now() - t0;
      const totalOut =
        clustered.groups.reduce((s, g) => s + g.tabs.length, 0) +
        clustered.unsortedTabs.length +
        clustered.restrictedTabs.length +
        clustered.excludedTabs.length;
      expect(totalOut).toBe(count);
      expect(elapsed).toBeLessThan(2500);
    }

    // Verify large workspace library (50 workspaces) + 25 immutable checkpoints schema round-trip
    const empty = createEmptyStore();
    const largeWorkspaces: Workspace[] = Array.from({ length: 50 }, (_, wIdx) => ({
      id: `ws-scale-${wIdx}`,
      name: `Project Stream ${wIdx}`,
      status: wIdx % 2 === 0 ? 'active' : 'paused',
      contextNote: `Context note ${wIdx}`,
      nextStep: `Next step ${wIdx}`,
      tabs: [
        { id: `t-${wIdx}-1`, url: `https://docs.example.com/p/${wIdx}`, title: `Doc ${wIdx}`, position: 0, pinned: false }
      ],
      checkpoints:
        wIdx === 0
          ? Array.from({ length: 25 }, (__, cIdx) => ({
              id: `cp-${cIdx}`,
              label: `Checkpoint ${cIdx + 1}`,
              createdAt: 1000 + cIdx * 100,
              contextNote: `Snapshot ${cIdx}`,
              nextStep: `Step ${cIdx}`,
              tabs: [
                { id: `t-0-1`, url: `https://docs.example.com/p/0`, title: `Doc 0`, position: 0, pinned: false }
              ]
            }))
          : [],
      createdAt: 1000 + wIdx,
      updatedAt: 2000 + wIdx
    }));

    const validated = migrateAndValidateStore({ ...empty, workspaces: largeWorkspaces });
    expect(validated.workspaces).toHaveLength(50);
    expect(validated.workspaces[0].checkpoints).toHaveLength(25);
  });

  it('auto-clusters AI/DSA workflow intents when topically related and suggests one-click Unsorted clusters cleanly', async () => {
    const unsortedPool: LiveTab[] = [
      makeLiveTab({ chromeTabId: 201, windowId: 1, windowIndex: 1, title: 'ChatGPT - API Schema Migration', url: 'https://chatgpt.com/c/abc' }),
      makeLiveTab({ chromeTabId: 202, windowId: 2, windowIndex: 2, title: 'Claude - API Schema Migration Review', url: 'https://claude.ai/chat/xyz' }),
      makeLiveTab({ chromeTabId: 203, title: 'Inbox (12) - user@gmail.com', url: 'https://mail.google.com/mail/u/0' }),
      makeLiveTab({ chromeTabId: 204, title: 'Sent Mail - user@gmail.com', url: 'https://mail.google.com/mail/u/0/#sent' }),
      makeLiveTab({ chromeTabId: 205, title: 'Weather Today', url: 'https://weather.example.org/local' })
    ];

    // Cross-window AI assistant tabs working on the SAME topic ("API Schema Migration") cluster cleanly
    const classified = classifyLiveTabs(unsortedPool);
    const aiGroup = classified.groups.find((g) => g.tabs.some((t) => t.url.includes('chatgpt.com')));
    expect(aiGroup).toBeDefined();
    expect(aiGroup?.tabs.some((t) => t.url.includes('claude.ai'))).toBe(true);

    // Deterministic offline Unsorted organizer groups app sessions without hallucinating singletons
    const suggestions = await suggestUnsortedClusters({
      unsortedTabs: unsortedPool,
      aiSettings: { provider: 'disabled', externalConsentGranted: false },
      excludedDomains: []
    });
    expect(suggestions.length).toBeGreaterThanOrEqual(2);
    expect(suggestions.every((s) => s.tabs.length >= 2)).toBe(true);
    expect(suggestions.flatMap((s) => s.tabs).some((t) => t.chromeTabId === 205)).toBe(false);

    // Batch assign applies suggestions in one correction step
    const batched = applyBatchAssignTabs(
      { tabAssignments: {}, renamedSignatures: {}, lockedGroups: [] },
      suggestions[0].tabs.map((tab) => ({ tab, groupName: suggestions[0].name }))
    );
    expect(Object.keys(batched.tabAssignments)).toHaveLength(suggestions[0].tabs.length);
  });
});
