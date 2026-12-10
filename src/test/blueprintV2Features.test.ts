import { afterEach, describe, expect, it, vi } from 'vitest';
import { LiveTab } from '../app/types';
import { queryCurrentTabs } from '../browser/chromeClient';
import { LiveTabInventory } from '../browser/inventoryStore';
import { classifyLiveTabs } from '../grouping/similarity';
import { createEmptyStore, migrateAndValidateStore } from '../storage/schema';
import { computeCheckpointDiff } from '../workspace/checkpointDiff';
import {
  addWorkspaceToStore,
  createCheckpointInStore,
  createThreadedWorkspaceRecord,
  createThreadInWorkspaceInStore,
  createWorkspaceRecord,
  deduplicateWorkspaceTabsInStore,
  deleteWorkspaceFromStore,
  moveTabBetweenThreadsInStore,
  promoteThreadToWorkspaceInStore,
  restoreCheckpointInStore,
  restoreRecoveryRecordInStore,
  toggleCheckpointPinInStore
} from '../workspace/workspaceService';
import { clearChromeMock, installChromeMock } from './setup';

afterEach(() => {
  clearChromeMock();
});

describe('Blueprint v2 Architecture: Recovery, Checkpoint Diff, Privacy & Scale', () => {
  it('computes structural and cognitive-note diffs across workspace checkpoints and protects rollbacks', () => {
    let store = createEmptyStore();
    const ws = createWorkspaceRecord({
      name: 'Auth Revamp',
      contextNote: 'Read OAuth RFC.',
      nextStep: 'Implement PKCE verifier.',
      tabs: [
        { title: 'RFC 7636', url: 'https://oauth.net/2/pkce/', pinned: false },
        { title: 'Issue #12', url: 'https://github.com/org/repo/issues/12', pinned: false }
      ]
    });
    store = addWorkspaceToStore(store, ws);

    const updatedTabs = [
      ws.tabs[0],
      {
        id: 'new-tab-3',
        title: 'PR #19',
        url: 'https://github.com/org/repo/pull/19',
        position: 1,
        pinned: false
      }
    ];
    store = {
      ...store,
      workspaces: store.workspaces.map((w) =>
        w.id === ws.id
          ? {
              ...w,
              tabs: updatedTabs,
              nextStep: 'Merge PR #19 after CI.'
            }
          : w
      )
    };
    store = createCheckpointInStore(store, ws.id, 'After PR #19');

    const updatedWs = store.workspaces[0];
    const olderCp = updatedWs.checkpoints![1]; // Initial save
    const newerCp = updatedWs.checkpoints![0]; // After PR #19

    const diff = computeCheckpointDiff(olderCp, newerCp);
    expect(diff.addedTabs.map((t) => t.title)).toEqual(['PR #19']);
    expect(diff.removedTabs.map((t) => t.title)).toEqual(['Issue #12']);
    expect(diff.unchangedCount).toBe(1);
    expect(diff.nextStepChanged).toBe(true);
    expect(diff.oldNextStep).toBe('Implement PKCE verifier.');
    expect(diff.newNextStep).toBe('Merge PR #19 after CI.');

    // Rollback creates an automatic pre-rollback safety checkpoint
    store = restoreCheckpointInStore(store, ws.id, olderCp.id);
    const rolled = store.workspaces[0];
    expect(rolled.nextStep).toBe('Implement PKCE verifier.');
    expect(rolled.tabs).toHaveLength(2);
    expect(rolled.checkpoints!.some((c) => c.triggerReason === 'pre_restore')).toBe(true);
  });

  it('soft-deletes workspaces into Recovery and restores them losslessly', () => {
    let store = createEmptyStore();
    const ws = createWorkspaceRecord({
      name: 'Visa Research',
      contextNote: 'Checked embassy dates.',
      nextStep: 'Book biometrics appointment.',
      tabs: [{ title: 'Embassy Portal', url: 'https://embassy.example/book', pinned: true }]
    });
    store = addWorkspaceToStore(store, ws);

    store = deleteWorkspaceFromStore(store, ws.id);
    expect(store.workspaces).toHaveLength(0);
    expect(store.recoveryRecords).toHaveLength(1);
    expect(store.recoveryRecords[0].recordType).toBe('deleted_workspace');

    const { store: restoredStore, restoredWorkspace } = restoreRecoveryRecordInStore(
      store,
      store.recoveryRecords[0].id
    );
    expect(restoredWorkspace?.name).toBe('Visa Research');
    expect(restoredStore.workspaces).toHaveLength(1);
    expect(restoredStore.workspaces[0].tabs[0].pinned).toBe(true);
    expect(restoredStore.recoveryRecords).toHaveLength(0);
  });

  it('enforces incognito privacy boundary by default even if Chrome enables incognito access', async () => {
    installChromeMock({
      extension: {
        isAllowedIncognitoAccess: vi.fn((cb?: (allowed: boolean) => void) => {
          if (cb) {
            cb(true);
            return undefined;
          }
          return Promise.resolve(true);
        })
      } as unknown as typeof chrome.extension,
      windows: {
        getAll: vi.fn(async () => [
          {
            id: 1,
            focused: true,
            incognito: false,
            tabs: [{ id: 1, index: 0, title: 'Normal Tab', url: 'https://example.com', incognito: false }]
          },
          {
            id: 2,
            focused: false,
            incognito: true,
            tabs: [{ id: 2, index: 0, title: 'Private Banking', url: 'https://bank.example/secret', incognito: true }]
          }
        ]),
        getLastFocused: vi.fn(async () => ({ id: 1 })),
        create: vi.fn(),
        update: vi.fn()
      } as unknown as typeof chrome.windows
    });

    // Default opt-out hides incognito tabs completely
    const defaultRes = await queryCurrentTabs([], { includeIncognito: false });
    expect(defaultRes.tabs).toHaveLength(1);
    expect(defaultRes.tabs[0].title).toBe('Normal Tab');

    // Explicit opt-in includes incognito tabs cleanly
    const optInRes = await queryCurrentTabs([], { includeIncognito: true });
    expect(optInRes.tabs).toHaveLength(2);

    // LiveTabInventory drops incognito incremental events when opted out
    const inv = new LiveTabInventory();
    inv.setOptions({ includeIncognito: false });
    expect(
      inv.upsertChromeTab({ id: 99, windowId: 2, index: 0, title: 'Secret', url: 'https://secret.example', incognito: true } as chrome.tabs.Tab)
    ).toBeNull();
  });

  it('supports deduplication, threads management, thread promotion, and pinned checkpoint retention', () => {
    let store = createEmptyStore();
    store.settings.checkpointRetentionCount = 5;

    const baseWs = createWorkspaceRecord({
      name: 'Release Prep',
      contextNote: 'Preparing v1.0',
      nextStep: 'Verify bundle',
      tabs: [
        { title: 'Docs A', url: 'https://example.com/docs?utm_source=x', pinned: false },
        { title: 'Docs A Dup', url: 'https://example.com/docs', pinned: false },
        { title: 'Store Console', url: 'https://chrome.google.com/webstore/dev', pinned: false }
      ]
    });
    store = addWorkspaceToStore(store, baseWs);

    // Deduplicate identical canonical URLs
    const deduped = deduplicateWorkspaceTabsInStore(store, baseWs.id);
    expect(deduped.removedCount).toBe(1);
    store = deduped.store;
    expect(store.workspaces[0].tabs).toHaveLength(2);

    // Create Thread & move tab into Thread & promote Thread
    store = createThreadInWorkspaceInStore(store, baseWs.id, 'Submission Store');
    const threadId = store.workspaces[0].threads![0].id;
    const secondTabId = store.workspaces[0].tabs[1].id;
    store = moveTabBetweenThreadsInStore(store, baseWs.id, secondTabId, threadId);

    const promo = promoteThreadToWorkspaceInStore(store, baseWs.id, threadId);
    expect(promo.createdWorkspace?.name).toBe('Submission Store');
    expect(promo.createdWorkspace?.tabs).toHaveLength(1);

    // Pinned checkpoint survives retention pruning beyond limit=5
    store = createCheckpointInStore(store, baseWs.id, 'Milestone Alpha');
    const pinnedId = store.workspaces[0].checkpoints![0].id;
    store = toggleCheckpointPinInStore(store, baseWs.id, pinnedId);

    for (let i = 0; i < 8; i++) {
      store = createCheckpointInStore(store, baseWs.id, `Iteration ${i}`, Date.now() + i + 10);
    }
    const remainingIds = new Set(store.workspaces[0].checkpoints!.map((c) => c.id));
    expect(remainingIds.has(pinnedId)).toBe(true);
  });

  it('preserves new theme palettes and motion settings across schema validation', () => {
    const store = migrateAndValidateStore({
      schemaVersion: 2,
      settings: {
        themePalette: 'archive',
        theme: 'dark',
        motionMode: 'reduced',
        incognitoOptIn: true,
        onboardingCompleted: true
      },
      workspaces: [
        createThreadedWorkspaceRecord({
          name: 'Threaded Study',
          contextNote: 'N',
          nextStep: 'S',
          groups: [
            {
              id: 'g1',
              signature: 'sig1',
              name: 'Kernel Docs',
              reason: 'Shared domain',
              signals: ['docs'],
              confidence: 'high',
              locked: false,
              userModified: false,
              tabKeys: ['tab:1'],
              tabs: [
                {
                  chromeTabId: 1,
                  windowId: 1,
                  windowIndex: 1,
                  isFocusedWindow: true,
                  title: 'Kernel Guide',
                  url: 'https://kernel.org/doc',
                  domain: 'kernel.org',
                  position: 0,
                  pinned: false,
                  active: true,
                  isDuplicate: false,
                  duplicateOfCount: 1,
                  isInternal: false,
                  isRestricted: false
                } as LiveTab
              ],
              score: 1
            }
          ]
        })
      ]
    });

    expect(store.settings.themePalette).toBe('archive');
    expect(store.settings.theme).toBe('dark');
    expect(store.settings.motionMode).toBe('reduced');
    expect(store.settings.incognitoOptIn).toBe(true);
  });

  it('clusters 500 synthetic live tabs cleanly within performance budget', () => {
    const tabs: LiveTab[] = Array.from({ length: 500 }, (_, i) => {
      const topic = i % 10;
      return {
        chromeTabId: i + 1,
        windowId: (i % 5) + 1,
        windowIndex: (i % 5) + 1,
        isFocusedWindow: i % 5 === 0,
        title: `Project Topic-${topic} Guide #${i}`,
        url: `https://topic-${topic}.example.com/docs/page-${i}`,
        domain: `topic-${topic}.example.com`,
        position: i,
        pinned: false,
        active: i === 0,
        isDuplicate: false,
        duplicateOfCount: 1,
        isInternal: false,
        isRestricted: false
      };
    });

    const t0 = performance.now();
    const res = classifyLiveTabs(tabs);
    const duration = performance.now() - t0;

    const totalAccounted =
      res.groups.reduce((acc, g) => acc + g.tabs.length, 0) +
      res.unsortedTabs.length +
      res.restrictedTabs.length +
      res.excludedTabs.length;
    expect(totalAccounted).toBe(500);
    expect(duration).toBeLessThan(1500);
  });
});
