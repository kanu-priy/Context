import { afterEach, describe, expect, it, vi } from 'vitest';
import { LiveTab } from '../app/types';
import { LiveTabInventory } from '../browser/inventoryStore';
import { applyGroupToChromeTabs, queryCurrentTabs } from '../browser/chromeClient';
import {
  applyGroupRename,
  applyMergeGroups,
  applyReassignTab,
  applySplitGroupToUnsorted,
  applyToggleGroupLock,
  classifyLiveTabs
} from '../grouping/similarity';
import { createEmptyStore } from '../storage/schema';
import { loadStore, saveStore } from '../storage/storageService';
import {
  addWorkspaceToStore,
  createCheckpointInStore,
  createThreadedWorkspaceRecord,
  restoreCheckpointInStore
} from '../workspace/workspaceService';
import { extractDomain } from '../utils/url';
import { clearChromeMock, installChromeMock } from './setup';

afterEach(() => {
  clearChromeMock();
});

function build25TabsAcross3Windows(): chrome.windows.Window[] {
  const mk = (id: number, windowId: number, index: number, title: string, url: string, openerTabId?: number) => ({
    id,
    windowId,
    index,
    title,
    url,
    openerTabId,
    pinned: index === 0 && windowId === 1,
    active: index === 0,
    highlighted: false,
    incognito: false,
    selected: false,
    discarded: false,
    autoDiscardable: true,
    groupId: -1
  }) as unknown as chrome.tabs.Tab;

  return [
    {
      id: 1,
      focused: true,
      alwaysOnTop: false,
      incognito: false,
      tabs: [
        mk(1, 1, 0, 'OAuth 2.0 PKCE Flow — RFC 7636', 'https://oauth.net/2/pkce/'),
        mk(2, 1, 1, 'OAuth Refresh Token Rotation Guide', 'https://auth-docs.example/oauth-refresh', 1),
        mk(3, 1, 2, 'Issue #412: OAuth token refresh fails', 'https://github.com/org/app/issues/412', 2),
        mk(4, 1, 3, 'Chrome MV3 Service Worker OAuth', 'https://developer.chrome.com/docs/oauth-mv3', 1),
        mk(5, 1, 4, 'Kyoto Rail Pass Guide', 'https://travel.example/kyoto-rail-pass'),
        mk(6, 1, 5, 'Kyoto Station Luggage Lockers', 'https://kyotoguide.example/kyoto-lockers', 5),
        mk(7, 1, 6, 'Kyoto Autumn Temple Map', 'https://maps.example/kyoto-autumn-temples', 5),
        mk(8, 1, 7, 'Daily Mix 4 — Spotify', 'https://open.spotify.com/playlist/123'),
        mk(9, 1, 8, 'Chrome Settings', 'chrome://settings/')
      ]
    },
    {
      id: 2,
      focused: false,
      alwaysOnTop: false,
      incognito: false,
      tabs: [
        mk(10, 2, 0, 'Postgres Indexing Strategy — Docs', 'https://postgresql.org/docs/indexes'),
        mk(11, 2, 1, 'Postgres GIN vs GiST Benchmarks', 'https://db-notes.example/postgres-gin-indexes', 10),
        mk(12, 2, 2, 'Postgres Query Plan Analyzer', 'https://explain.example/postgres-indexes', 10),
        mk(13, 2, 3, 'Local Weather Today', 'https://weather.example/forecast'),
        mk(14, 2, 4, 'CSS Grid Subgrid Patterns — MDN', 'https://developer.mozilla.org/docs/css-subgrid'),
        mk(15, 2, 5, 'CSS Subgrid Layout Examples', 'https://css-tricks.example/css-subgrid-guide', 14),
        mk(16, 2, 6, 'Subgrid Responsive Cards', 'https://web.example/subgrid-cards', 14),
        mk(17, 2, 7, 'Random News Headline', 'https://news.example/story-99')
      ]
    },
    {
      id: 3,
      focused: false,
      alwaysOnTop: false,
      incognito: false,
      tabs: [
        mk(18, 3, 0, 'Q4 Budget Spreadsheet', 'https://sheets.example/q4-budget'),
        mk(19, 3, 1, 'Q4 Budget Variance Slides', 'https://slides.example/q4-budget-variance', 18),
        mk(20, 3, 2, 'Q4 Budget Review Notes', 'https://notes.example/q4-budget-review', 18),
        mk(21, 3, 3, 'WebAssembly Memory Model', 'https://wasm.example/memory-model'),
        mk(22, 3, 4, 'WebAssembly Linear Memory Spec', 'https://spec.example/wasm-memory-model', 21),
        mk(23, 3, 5, 'Timer Countdown', 'https://timer.example/25m'),
        mk(24, 3, 6, 'Calculator Tool', 'https://calc.example/scientific'),
        mk(25, 3, 7, 'Podcast Episode 42', 'https://podcast.example/ep42')
      ]
    }
  ] as unknown as chrome.windows.Window[];
}

describe('Automatic Discovery, Multi-Window Sync, Grouping Corrections & 300-Tab Scale', () => {
  it('discovers 25 tabs across 3 windows, groups topics automatically, keeps ambiguous tabs in Unsorted, and never touches native Chrome tabs', async () => {
    const windows = build25TabsAcross3Windows();
    const { mockChrome } = installChromeMock({
      windows: {
        getAll: vi.fn(async () => windows),
        getLastFocused: vi.fn(async () => ({ id: 1 })),
        create: vi.fn(async () => ({ id: 99 })),
        update: vi.fn(async () => ({})),
        onCreated: { addListener: vi.fn(), removeListener: vi.fn() },
        onRemoved: { addListener: vi.fn(), removeListener: vi.fn() },
        onFocusChanged: { addListener: vi.fn(), removeListener: vi.fn() }
      } as unknown as typeof chrome.windows
    });

    const { mode, tabs } = await queryCurrentTabs();
    expect(mode).toBe('extension');
    expect(tabs).toHaveLength(25);
    expect(mockChrome.tabs.group).not.toHaveBeenCalled();

    const result = classifyLiveTabs(tabs);
    expect(result.groups.length).toBeGreaterThanOrEqual(5);
    expect(result.restrictedTabs.map((t) => t.url)).toContain('chrome://settings/');
    expect(result.unsortedTabs.map((t) => t.url)).toContain('https://open.spotify.com/playlist/123');
    expect(result.unsortedTabs.map((t) => t.url)).toContain('https://weather.example/forecast');

    // Verify OAuth and CSS Subgrid remain distinct groups (not bridged by "developer.*")
    const oauthGroup = result.groups.find((g) => g.name.toLowerCase().includes('oauth'));
    const subgridGroup = result.groups.find((g) => g.name.toLowerCase().includes('subgrid'));
    expect(oauthGroup).toBeDefined();
    expect(subgridGroup).toBeDefined();
    expect(oauthGroup?.id).not.toBe(subgridGroup?.id);

    if (oauthGroup) {
      const grouped = await applyGroupToChromeTabs(oauthGroup.name, oauthGroup.tabs);
      expect(grouped.ok).toBe(true);
      expect(mockChrome.tabs.group).toHaveBeenCalledTimes(1);
    }
  });

  it('synchronizes incremental tab creation, URL updates, and closures without touching saved workspaces', async () => {
    const windows = build25TabsAcross3Windows();
    installChromeMock({
      windows: {
        getAll: vi.fn(async () => windows),
        getLastFocused: vi.fn(async () => ({ id: 1 }))
      } as unknown as typeof chrome.windows
    });

    const { tabs } = await queryCurrentTabs();
    const inventory = new LiveTabInventory();
    inventory.reconcile(tabs);

    // Save a workspace first
    let store = createEmptyStore();
    const initialClassification = classifyLiveTabs(inventory.getSnapshot());
    const savedWs = createThreadedWorkspaceRecord({
      name: 'Research Snapshot',
      contextNote: 'Captured initial threads',
      nextStep: 'Review OAuth PR',
      groups: initialClassification.groups
    });
    store = addWorkspaceToStore(store, savedWs);
    await saveStore(store);

    // 1. New tab created incrementally
    const afterCreate = inventory.upsertChromeTab({
      id: 99,
      windowId: 1,
      index: 9,
      title: 'Kyoto Bamboo Forest Guide',
      url: 'https://kyotoguide.example/kyoto-bamboo',
      openerTabId: 5,
      pinned: false,
      active: true
    } as chrome.tabs.Tab);
    expect(afterCreate).not.toBeNull();
    expect(afterCreate!.some((t) => t.chromeTabId === 99)).toBe(true);

    // 2. Tab URL navigates/updates incrementally
    const afterNav = inventory.upsertChromeTab({
      id: 99,
      windowId: 1,
      index: 9,
      title: 'OAuth 2.1 Draft Spec',
      url: 'https://oauth.net/2.1/',
      pinned: false,
      active: true
    } as chrome.tabs.Tab);
    const updatedTab = afterNav!.find((t) => t.chromeTabId === 99);
    expect(updatedTab?.title).toBe('OAuth 2.1 Draft Spec');

    // 3. Tab closed removes from live inventory, while saved workspace persists untouched
    const afterClose = inventory.removeTab(99);
    expect(afterClose!.some((t) => t.chromeTabId === 99)).toBe(false);
    const reloaded = await loadStore();
    expect(reloaded.workspaces).toHaveLength(1);
    expect(reloaded.workspaces[0].tabs.length).toBe(savedWs.tabs.length);
  });

  it('persists user corrections (rename, lock, merge, split, reassign) across storage restarts and supports workspace checkpoints', async () => {
    const windows = build25TabsAcross3Windows();
    installChromeMock({
      windows: {
        getAll: vi.fn(async () => windows),
        getLastFocused: vi.fn(async () => ({ id: 1 }))
      } as unknown as typeof chrome.windows
    });

    const { tabs } = await queryCurrentTabs();
    const initial = classifyLiveTabs(tabs);
    const firstGroup = initial.groups[0];
    const secondGroup = initial.groups[1];
    expect(firstGroup).toBeDefined();
    expect(secondGroup).toBeDefined();

    let store = createEmptyStore();
    // Rename & Lock firstGroup
    store.groupCorrections = applyGroupRename(store.groupCorrections, firstGroup, 'Auth Architecture');
    const renamedClassification = classifyLiveTabs(tabs, [], store.groupCorrections);
    const renamedGroup = renamedClassification.groups.find((g) => g.name === 'Auth Architecture')!;
    expect(renamedGroup).toBeDefined();

    store.groupCorrections = applyToggleGroupLock(store.groupCorrections, renamedGroup);

    // Reassign Spotify from Unsorted into Auth Architecture
    const spotify = renamedClassification.unsortedTabs.find((t) => t.domain === 'open.spotify.com')!;
    store.groupCorrections = applyReassignTab(store.groupCorrections, spotify, 'Auth Architecture');

    // Persist and reload (simulating browser restart)
    await saveStore(store);
    const reloaded = await loadStore();

    const afterRestart = classifyLiveTabs(tabs, reloaded.workspaces, reloaded.groupCorrections);
    const lockedAuth = afterRestart.groups.find((g) => g.name === 'Auth Architecture');
    expect(lockedAuth?.locked).toBe(true);
    expect(lockedAuth?.tabs.some((t) => t.domain === 'open.spotify.com')).toBe(true);

    // Merge & Split corrections
    const thirdGroup = afterRestart.groups.find((g) => g.id !== lockedAuth!.id)!;
    const mergedCorr = applyMergeGroups(reloaded.groupCorrections, thirdGroup, lockedAuth!);
    const afterMerge = classifyLiveTabs(tabs, [], mergedCorr);
    expect(afterMerge.groups.find((g) => g.name === 'Auth Architecture')!.tabs.length).toBeGreaterThan(
      lockedAuth!.tabs.length
    );

    const splitCorr = applySplitGroupToUnsorted(mergedCorr, lockedAuth!);
    const afterSplit = classifyLiveTabs(tabs, [], splitCorr);
    expect(afterSplit.unsortedTabs.some((t) => t.domain === 'open.spotify.com')).toBe(true);

    // Save all groups into one Workspace + Checkpoint creation & restoration
    const ws = createThreadedWorkspaceRecord({
      name: 'Full Session',
      contextNote: 'Note v1',
      nextStep: 'Step v1',
      groups: initial.groups
    });
    store = addWorkspaceToStore(store, ws);
    store = createCheckpointInStore(store, ws.id, 'Before cleanup');
    const cpId = store.workspaces[0].checkpoints![0].id;
    store = {
      ...store,
      workspaces: store.workspaces.map((w) =>
        w.id === ws.id ? { ...w, contextNote: 'Edited v2', tabs: w.tabs.slice(0, 1) } : w
      )
    };
    store = restoreCheckpointInStore(store, ws.id, cpId);
    expect(store.workspaces[0].contextNote).toBe('Note v1');
    expect(store.workspaces[0].tabs.length).toBe(ws.tabs.length);
  });

  it('handles 300 open tabs across 5 windows rapidly without dropping any tab', () => {
    const manyTabs: LiveTab[] = [];
    for (let i = 0; i < 300; i++) {
      const topicIdx = i % 15;
      const winIdx = (i % 5) + 1;
      const url = `https://topic-${topicIdx}.example.com/section-${i % 4}/item-${i}`;
      manyTabs.push({
        chromeTabId: i + 1,
        windowId: winIdx,
        windowIndex: winIdx,
        isFocusedWindow: winIdx === 1,
        title: `TopicAlpha${topicIdx} Research Document ${i}`,
        url,
        domain: extractDomain(url),
        position: i,
        pinned: false,
        active: false,
        isDuplicate: false,
        duplicateOfCount: 1,
        isInternal: false,
        isRestricted: false
      });
    }

    const start = performance.now();
    const res = classifyLiveTabs(manyTabs);
    const elapsedMs = performance.now() - start;

    const totalOut =
      res.groups.reduce((sum, g) => sum + g.tabs.length, 0) +
      res.unsortedTabs.length +
      res.restrictedTabs.length +
      res.excludedTabs.length;

    expect(totalOut).toBe(300);
    expect(res.groups.length).toBeGreaterThanOrEqual(10);
    expect(elapsedMs).toBeLessThan(2500);
  });
});
