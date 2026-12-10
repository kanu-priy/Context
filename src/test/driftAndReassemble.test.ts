import { afterEach, describe, expect, it, vi } from 'vitest';
import { LiveTab, Workspace } from '../app/types';
import { classifyLiveTabs } from '../grouping/similarity';
import { computeWorkspaceDrift, extractDevEntityKeys } from '../workspace/driftDetector';
import { executeJournaledRestore } from '../workspace/restoreService';
import { formatWorkspaceBriefMarkdown } from '../workspace/workspaceService';
import { clearChromeMock, installChromeMock } from './setup';

afterEach(() => {
  clearChromeMock();
});

describe('Cross-Window Dev Entity Intelligence, Live Drift & Re-Assembly', () => {
  it('links cross-domain developer tabs sharing ticket keys and repo slugs into one coherent task', () => {
    const tabs: LiveTab[] = [
      {
        chromeTabId: 1,
        windowId: 1,
        windowIndex: 1,
        isFocusedWindow: true,
        title: 'ENG-412: Fix webhook signature check',
        url: 'https://linear.app/acme/issue/ENG-412/fix-webhook-check',
        domain: 'linear.app',
        position: 0,
        pinned: false,
        active: true,
        isDuplicate: false,
        duplicateOfCount: 1,
        isInternal: false,
        isRestricted: false
      },
      {
        chromeTabId: 2,
        windowId: 2,
        windowIndex: 2,
        isFocusedWindow: false,
        title: 'PR #88 [ENG-412] Verify HMAC signature · acme/payments',
        url: 'https://github.com/acme/payments/pull/88',
        domain: 'github.com',
        position: 0,
        pinned: false,
        active: false,
        isDuplicate: false,
        duplicateOfCount: 1,
        isInternal: false,
        isRestricted: false
      },
      {
        chromeTabId: 3,
        windowId: 3,
        windowIndex: 3,
        isFocusedWindow: false,
        title: 'Webhook Logs — acme/payments Actions',
        url: 'https://github.com/acme/payments/actions',
        domain: 'github.com',
        position: 0,
        pinned: false,
        active: false,
        isDuplicate: false,
        duplicateOfCount: 1,
        isInternal: false,
        isRestricted: false
      }
    ];

    expect(extractDevEntityKeys(tabs[0].title, tabs[0].url)).toContain('ticket:eng-412');
    expect(extractDevEntityKeys(tabs[1].title, tabs[1].url)).toEqual(
      expect.arrayContaining(['ticket:eng-412', 'repo:acme/payments'])
    );

    const grouped = classifyLiveTabs(tabs);
    expect(grouped.groups).toHaveLength(1);
    expect(grouped.groups[0].tabs).toHaveLength(3);
  });

  it('computes accurate Live-to-Task drift across scattered windows and re-assembles cleanly when explicitly chosen', async () => {
    const ws: Workspace = {
      id: 'ws-pay',
      name: 'ENG-412 Payments',
      contextNote: 'Checking PR #88',
      nextStep: 'Run webhook test locally',
      createdAt: 1000,
      updatedAt: 2000,
      tabs: [
        { id: 'st1', title: 'PR #88', url: 'https://github.com/acme/payments/pull/88', position: 0, pinned: false },
        { id: 'st2', title: 'Stripe Docs', url: 'https://stripe.com/docs/webhooks', position: 1, pinned: false }
      ]
    };

    const liveTabs: LiveTab[] = [
      {
        chromeTabId: 41,
        windowId: 10,
        windowIndex: 1,
        isFocusedWindow: true,
        title: 'PR #88 — acme/payments',
        url: 'https://github.com/acme/payments/pull/88',
        domain: 'github.com',
        position: 2,
        pinned: false,
        active: false,
        isDuplicate: false,
        duplicateOfCount: 1,
        isInternal: false,
        isRestricted: false
      },
      {
        chromeTabId: 42,
        windowId: 20,
        windowIndex: 2,
        isFocusedWindow: false,
        title: 'ENG-412 Linear Issue',
        url: 'https://linear.app/acme/issue/ENG-412',
        domain: 'linear.app',
        position: 0,
        pinned: false,
        active: false,
        isDuplicate: false,
        duplicateOfCount: 1,
        isInternal: false,
        isRestricted: false
      },
      {
        chromeTabId: 43,
        windowId: 20,
        windowIndex: 2,
        isFocusedWindow: false,
        title: 'acme/payments Issues',
        url: 'https://github.com/acme/payments/issues',
        domain: 'github.com',
        position: 1,
        pinned: false,
        active: false,
        isDuplicate: false,
        duplicateOfCount: 1,
        isInternal: false,
        isRestricted: false
      }
    ];

    const drift = computeWorkspaceDrift(ws, liveTabs);
    expect(drift.hasDrift).toBe(true);
    expect(drift.openMatches).toHaveLength(1);
    expect(drift.missingSavedCount).toBe(1);
    expect(drift.newRelatedTabs.some((t) => t.url.includes('acme/payments/issues'))).toBe(true);

    // Explicitly re-assemble window: moves tab 41 into newly created window 777 & creates missing st2 cleanly
    const { mockChrome } = installChromeMock({
      windows: {
        getAll: vi.fn(async () => []),
        create: vi.fn(async (opts: { tabId?: number; url?: string }) => ({
          id: 777,
          tabs: [{ id: opts.tabId ?? 888 }]
        })),
        get: vi.fn(async () => ({ id: 777 })),
        update: vi.fn()
      } as unknown as typeof chrome.windows,
      tabs: {
        query: vi.fn(async () => [{ id: 41, url: 'https://github.com/acme/payments/pull/88' }]),
        create: vi.fn(async (p) => ({ id: 889, url: p.url })),
        move: vi.fn(async () => ({})),
        update: vi.fn(async () => ({}))
      } as unknown as typeof chrome.tabs
    });

    const run = await executeJournaledRestore({
      workspace: ws,
      checkpointId: 'current',
      selectedTabs: ws.tabs,
      duplicatePolicy: 'reassemble_window',
      layoutMode: 'single_new_window',
      applyChromeTabGroups: false
    });

    expect(run.status).toBe('completed');
    expect(run.createdTabIds).toHaveLength(2);
    expect(mockChrome.windows.create).toHaveBeenCalledWith({ tabId: 41, focused: true });
    expect(mockChrome.tabs.create).toHaveBeenCalledWith({
      windowId: 777,
      url: 'https://stripe.com/docs/webhooks',
      pinned: false,
      active: false
    });
  });

  it('formats a clean shareable Markdown Resumption Brief with threads and reviewed progress', () => {
    const ws: Workspace = {
      id: 'ws-md',
      name: 'ENG-412 Webhook Retry',
      status: 'paused',
      contextNote: 'Verified idempotency key mismatch on retry handler',
      nextStep: 'Add integration test covering 409 conflict path',
      threads: [
        { id: 'th-1', name: 'Specs & Docs', tabIds: ['t1'] }
      ],
      tabs: [
        { id: 't1', title: 'Stripe Webhooks', url: 'https://stripe.com/docs/webhooks', position: 0, pinned: false, done: true, threadId: 'th-1' },
        { id: 't2', title: 'PR #88', url: 'https://github.com/acme/payments/pull/88', position: 1, pinned: true, done: false }
      ],
      createdAt: 1000,
      updatedAt: 2000
    };

    const md = formatWorkspaceBriefMarkdown(ws);
    expect(md).toContain('# ENG-412 Webhook Retry');
    expect(md).toContain('1/2 reviewed');
    expect(md).toContain('## Where I left off');
    expect(md).toContain('## Next step');
    expect(md).toContain('### Specs & Docs');
    expect(md).toContain('- [x] [Stripe Webhooks](https://stripe.com/docs/webhooks)');
    expect(md).toContain('### General');
    expect(md).toContain('- [ ] [PR #88](https://github.com/acme/payments/pull/88)');
  });
});
