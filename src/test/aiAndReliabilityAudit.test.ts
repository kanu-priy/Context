import { afterEach, describe, expect, it, vi } from 'vitest';
import { LiveTab, Workspace } from '../app/types';
import {
  clearAiCache,
  generateAiCaptureDraft,
  generateReentryBrief,
  suggestUnsortedClusters
} from '../ai/aiService';
import { buildReentryContextPacket } from '../ai/contextBuilder';
import { filterAuthorizedLiveTabs, sanitizeTitleForAi, sanitizeUrlForAi } from '../ai/privacyFilter';
import { validateAiReentryResponse } from '../ai/validation';
import { migrateAndValidateStore } from '../storage/schema';
import { executeJournaledRestore } from '../workspace/restoreService';
import { clearChromeMock, installChromeMock } from './setup';

afterEach(() => {
  clearChromeMock();
  clearAiCache();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function makeTab(partial: Partial<LiveTab> & { url: string; title: string }): LiveTab {
  return {
    chromeTabId: Math.floor(Math.random() * 10000),
    windowId: 1,
    windowIndex: 1,
    isFocusedWindow: true,
    domain: 'example.com',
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

describe('AI Re-entry Intelligence, Privacy Filtering & Cache Invalidation', () => {
  it('sanitizes sensitive query params, path tokens, JWTs, and emails in URLs and titles', () => {
    const cleanUrl = sanitizeUrlForAi(
      'https://app.example.com/reset-password/9f8e7d6c5b4a3f2e1d0c9b8a/alice@acme.com?token=secret99&tab=security#access_token=xyz'
    );
    expect(cleanUrl).not.toContain('9f8e7d6c5b4a3f2e1d0c9b8a');
    expect(cleanUrl).not.toContain('alice@acme.com');
    expect(cleanUrl).not.toContain('secret99');
    expect(cleanUrl).not.toContain('#access_token');
    expect(cleanUrl).toContain('[redacted]');
    expect(cleanUrl).toContain('tab=security');

    const cleanTitle = sanitizeTitleForAi(
      'Reset account for alice@acme.com using eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjMifQ.abc123456'
    );
    expect(cleanTitle).toContain('[redacted-email]');
    expect(cleanTitle).toContain('[redacted-jwt]');
    expect(cleanTitle).not.toContain('alice@acme.com');

    const filtered = filterAuthorizedLiveTabs(
      [
        makeTab({ title: 'Incognito Secret', url: 'https://secret.dev', incognito: true }),
        makeTab({ title: 'Chrome Settings', url: 'chrome://settings', isRestricted: true }),
        makeTab({ title: 'Bank Login', url: 'https://bank.example.com/login' }),
        makeTab({ title: 'Docs Page', url: 'https://docs.example.com/oauth' })
      ],
      ['bank.example.com'],
      []
    );
    expect(filtered).toHaveLength(1);
    expect(filtered[0].title).toBe('Docs Page');
  });

  it('rejects unknown evidence IDs, unverified completion claims, and invalid JSON cleanly', async () => {
    const ws: Workspace = {
      id: 'ws-strict',
      name: 'Auth Migration',
      status: 'paused',
      contextNote: 'Investigating PKCE verifier mismatch.',
      nextStep: 'Run integration test suite.',
      tabs: [
        { id: 't1', title: 'PKCE Docs', url: 'https://oauth.net/2/pkce', position: 0, pinned: false, done: false },
        { id: 't2', title: 'PR #42', url: 'https://github.com/org/repo/pull/42', position: 1, pinned: false, done: true }
      ],
      checkpoints: [
        {
          id: 'cp-1',
          label: 'Initial save',
          createdAt: 1000,
          contextNote: 'Investigating PKCE verifier mismatch.',
          nextStep: 'Run integration test suite.',
          tabs: [{ id: 't1', title: 'PKCE Docs', url: 'https://oauth.net/2/pkce', position: 0, pinned: false }]
        }
      ],
      createdAt: 1000,
      updatedAt: 2000
    };

    const packet = buildReentryContextPacket({
      workspace: ws,
      liveTabs: [makeTab({ title: 'PKCE Docs', url: 'https://oauth.net/2/pkce', windowIndex: 2 })],
      activityEvents: [],
      excludedDomains: []
    });

    // Reject invalid JSON
    expect(
      validateAiReentryResponse({
        rawText: 'Sorry, here is some plain text without JSON.',
        packet,
        providerUsed: 'byo_openai'
      })
    ).toBeNull();

    // Reject unknown evidence IDs and unverified "all tabs completed" claim while pendingChecklistCount > 0
    const validated = validateAiReentryResponse({
      rawText: JSON.stringify({
        whereYouStopped: 'Stopped on PKCE debugging.',
        whatChanged: ['Added PR #42 since initial checkpoint'],
        whatsStillPending: ['Run integration test suite'],
        suggestedNextAction: 'Verify callback endpoint',
        verifiedFacts: [
          { text: 'Note recorded', citedSourceIds: ['note:ws-strict'] },
          { text: 'All tabs completed and finished', citedSourceIds: ['note:ws-strict'] },
          { text: 'Fabricated fact', citedSourceIds: ['made_up:123'] }
        ],
        interpretations: [
          { text: 'PR #42 is related to PKCE investigation', citedSourceIds: ['cp:cp-1'] }
        ],
        citedSourceIds: ['note:ws-strict', 'hallucinated:999']
      }),
      packet,
      providerUsed: 'byo_openai'
    });

    expect(validated).not.toBeNull();
    expect(validated?.verifiedFacts?.some((f) => f.text.includes('Fabricated fact'))).toBe(false);
    expect(validated?.verifiedFacts?.some((f) => f.text.includes('All tabs completed'))).toBe(false);
    expect(validated?.verifiedFacts?.some((f) => f.text.includes('Note recorded'))).toBe(true);
    expect(validated?.interpretations?.[0].text).toContain('PKCE');
    expect(validated?.alreadyOpenTabs).toEqual(['PKCE Docs (Window 2)']);
    expect(validated?.missingSavedTabs).toEqual(['PR #42']);
    expect(validated?.evidence.some((e) => e.id === 'hallucinated:999')).toBe(false);
  });

  it('invalidates cached Re-entry Briefs when drift or checkpoint changes and falls back on timeout/unavailable provider', async () => {
    const ws: Workspace = {
      id: 'ws-cache',
      name: 'Caching Test',
      contextNote: 'Checking stale cache invalidation',
      nextStep: 'Inspect timeout fallback',
      tabs: [{ id: 't1', title: 'Target Page', url: 'https://acme.dev/spec', position: 0, pinned: false }],
      checkpoints: [
        {
          id: 'cp-a',
          label: 'Checkpoint A',
          createdAt: 1000,
          contextNote: 'Checking stale cache invalidation',
          nextStep: 'Inspect timeout fallback',
          tabs: [{ id: 't1', title: 'Target Page', url: 'https://acme.dev/spec', position: 0, pinned: false }]
        }
      ],
      createdAt: 1000,
      updatedAt: 2000
    };

    let callCount = 0;
    const fetchMock = vi.fn(async () => {
      callCount += 1;
      return {
        ok: true,
        json: async () => ({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  whereYouStopped: `AI run #${callCount}`,
                  whatChanged: ['No drift'],
                  whatsStillPending: ['Inspect timeout fallback'],
                  suggestedNextAction: 'Proceed',
                  citedSourceIds: ['note:ws-cache']
                })
              }
            }
          ]
        })
      };
    });
    vi.stubGlobal('fetch', fetchMock);

    const aiCfg = {
      provider: 'byo_openai' as const,
      apiKey: 'sk-test-123',
      externalConsentGranted: true
    };

    const r1 = await generateReentryBrief({
      workspace: ws,
      liveTabs: [],
      activityEvents: [],
      aiSettings: aiCfg,
      excludedDomains: []
    });
    expect(r1.whereYouStopped).toBe('AI run #1');
    expect(callCount).toBe(1);

    // Same workspace + checkpoint + live drift -> hits cache
    const r2 = await generateReentryBrief({
      workspace: ws,
      liveTabs: [],
      activityEvents: [],
      aiSettings: aiCfg,
      excludedDomains: []
    });
    expect(r2.whereYouStopped).toBe('AI run #1');
    expect(callCount).toBe(1);

    // New live drift matching saved tab -> MUST invalidate cache cleanly!
    const r3 = await generateReentryBrief({
      workspace: ws,
      liveTabs: [makeTab({ title: 'Target Page', url: 'https://acme.dev/spec', windowIndex: 1 })],
      activityEvents: [],
      aiSettings: aiCfg,
      excludedDomains: []
    });
    expect(r3.whereYouStopped).toBe('AI run #2');
    expect(callCount).toBe(2);

    // Provider failure / AbortError -> deterministic fallback cleanly
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        const err = new Error('The operation was aborted.');
        err.name = 'AbortError';
        throw err;
      })
    );
    const fallbackBrief = await generateReentryBrief({
      workspace: { ...ws, updatedAt: 3000 },
      liveTabs: [],
      activityEvents: [],
      aiSettings: aiCfg,
      excludedDomains: []
    });
    expect(fallbackBrief.isFallback).toBe(true);
    expect(fallbackBrief.providerUsed).toBe('deterministic');
    expect(fallbackBrief.whereYouStopped).toContain('Checking stale cache invalidation');
  });

  it('validates Capture Draft multi-group descriptions and Unsorted tab IDs strictly', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        choices: [
          {
            message: {
              content: JSON.stringify({
                suggestedName: 'OAuth Refactor',
                whereLeftOff: 'Audited PKCE specs and webhook logs.',
                nextStep: 'Fix token rotation bug.',
                suggestedThreadDescriptions: [
                  { groupName: 'Auth Docs', description: 'OAuth RFC & PKCE references' },
                  { groupName: 'Invented Group', description: 'Should be rejected' }
                ]
              })
            }
          }
        ]
      })
    }));
    vi.stubGlobal('fetch', fetchMock);

    const draft = await generateAiCaptureDraft({
      tabs: [makeTab({ chromeTabId: 10, title: 'PKCE Spec', url: 'https://oauth.net/2/pkce' })],
      groups: [
        {
          id: 'g1',
          signature: 's1',
          name: 'Auth Docs',
          reason: 'OAuth pages',
          signals: [],
          confidence: 'high',
          locked: false,
          userModified: false,
          tabKeys: ['tab:10'],
          tabs: [makeTab({ chromeTabId: 10, title: 'PKCE Spec', url: 'https://oauth.net/2/pkce' })],
          score: 0.9
        }
      ],
      fallbackName: 'Fallback',
      aiSettings: { provider: 'byo_openai', apiKey: 'sk-123', externalConsentGranted: true },
      excludedDomains: []
    });

    expect(draft.suggestedThreadDescriptions).toEqual([
      { groupName: 'Auth Docs', description: 'OAuth RFC & PKCE references' }
    ]);

    // Unsorted AI response with unknown chromeTabId 9999 + valid 101 & 102
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  clusters: [
                    { name: 'Stripe Billing', reason: 'Payment API docs', tabIds: [101, 102, 9999] }
                  ]
                })
              }
            }
          ]
        })
      }))
    );

    const clusters = await suggestUnsortedClusters({
      unsortedTabs: [
        makeTab({ chromeTabId: 101, title: 'Stripe Invoices', url: 'https://stripe.com/docs/invoicing' }),
        makeTab({ chromeTabId: 102, title: 'Webhook Events', url: 'https://acme.dev/webhooks' }),
        makeTab({ chromeTabId: 103, title: 'Incognito Private', url: 'https://private.dev', incognito: true })
      ],
      aiSettings: { provider: 'byo_openai', apiKey: 'sk-123', externalConsentGranted: true },
      excludedDomains: []
    });

    expect(clusters).toHaveLength(1);
    expect(clusters[0].tabs.map((t) => t.chromeTabId)).toEqual([101, 102]);
  });
});

describe('Schema Migration, Storage Failure & Restore Reliability Audit', () => {
  it('migrates schema v1 payloads safely into v2 with threads/checkpoints preserved', () => {
    const v1Raw = {
      schemaVersion: 1,
      workspaces: [
        {
          id: 'ws-legacy',
          name: 'Legacy Task',
          contextNote: 'Legacy note',
          nextStep: 'Legacy next',
          tabs: [
            { id: 't1', url: 'https://example.com/a', title: 'Tab A', position: 0, pinned: true },
            { id: 't2', url: 'https://example.com/b', title: 'Tab B', position: 1, pinned: false }
          ],
          createdAt: 1000,
          updatedAt: 2000
        }
      ],
      settings: { theme: 'dark', onboardingCompleted: true }
    };

    const migrated = migrateAndValidateStore(v1Raw);
    expect(migrated.schemaVersion).toBe(2);
    expect(migrated.workspaces).toHaveLength(1);
    expect(migrated.workspaces[0].status).toBe('active');
    expect(migrated.settings.aiSettings.provider).toBe('auto');
    expect(migrated.restoreRuns).toEqual([]);
    expect(migrated.parkOperations).toEqual([]);

    const preservedDisabled = migrateAndValidateStore({
      ...v1Raw,
      schemaVersion: 2,
      settings: { aiSettings: { provider: 'disabled', externalConsentGranted: false } }
    });
    expect(preservedDisabled.settings.aiSettings.provider).toBe('disabled');
  });

  it('halts restore cleanly if journal persist fails and never falsely marks closed tab as grouped', async () => {
    let nextTabId = 600;
    installChromeMock({
      windows: {
        getAll: vi.fn(async () => [{ id: 1 }]),
        getLastFocused: vi.fn(async () => ({ id: 1 })),
        create: vi.fn(async () => ({ id: 200, tabs: [{ id: ++nextTabId }] })),
        get: vi.fn(async () => ({ id: 200 })),
        update: vi.fn(async () => ({})),
        onCreated: { addListener: vi.fn(), removeListener: vi.fn() },
        onRemoved: { addListener: vi.fn(), removeListener: vi.fn() },
        onFocusChanged: { addListener: vi.fn(), removeListener: vi.fn() }
      } as unknown as typeof chrome.windows,
      tabs: {
        query: vi.fn(async () => []),
        create: vi.fn(async () => ({ id: ++nextTabId })),
        get: vi.fn(async () => null), // simulates tab closed mid-restore before verification!
        update: vi.fn(async () => ({})),
        group: vi.fn(async () => 777),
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
        update: vi.fn(async () => ({}))
      } as unknown as typeof chrome.tabGroups
    });

    const ws: Workspace = {
      id: 'ws-close-mid',
      name: 'Verification Check',
      contextNote: '',
      nextStep: '',
      tabs: [
        { id: 'st1', url: 'https://example.com/1', title: 'Tab 1', position: 0, pinned: false, threadId: 'th1' },
        { id: 'st2', url: 'https://example.com/2', title: 'Tab 2', position: 1, pinned: false, threadId: 'th1' }
      ],
      threads: [{ id: 'th1', name: 'Main Stream', tabIds: ['st1', 'st2'], color: 'green' }],
      createdAt: 1000,
      updatedAt: 2000
    };

    const verifiedRun = await executeJournaledRestore({
      workspace: ws,
      checkpointId: 'current',
      selectedTabs: ws.tabs,
      duplicatePolicy: 'separate_copies',
      layoutMode: 'single_new_window',
      groupingStrategy: 'preserve_grouping',
      applyChromeTabGroups: true
    });

    expect(verifiedRun.threadVerificationReport?.[0].groupedCount).toBe(0);
    expect(verifiedRun.threadVerificationReport?.[0].status).not.toBe('verified');

    // Simulate quota error during journal persistence
    let persistCalls = 0;
    const quotaRun = await executeJournaledRestore({
      workspace: ws,
      checkpointId: 'current',
      selectedTabs: ws.tabs,
      duplicatePolicy: 'separate_copies',
      layoutMode: 'single_new_window',
      groupingStrategy: 'preserve_grouping',
      applyChromeTabGroups: true,
      onProgress: async () => {
        persistCalls += 1;
        if (persistCalls >= 3) {
          throw new Error('QUOTA_BYTES quota exceeded');
        }
      }
    });

    expect(quotaRun.status).toBe('interrupted');
    expect(quotaRun.failedTabs.some((f) => f.errorCode === 'STORAGE_WRITE_FAILED')).toBe(true);
  });
});
