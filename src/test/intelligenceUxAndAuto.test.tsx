import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import {
  clearAiCache,
  formatAiSourceLabel,
  generateAiCaptureDraft,
  generateReentryBrief,
  suggestUnsortedClusters
} from '../ai/aiService';
import {
  detectAiCapabilities,
  enableChromeBuiltinModel,
  runStructuredAiPrompt
} from '../ai/aiProvider';
import { App } from '../app/App';
import { LiveTab, Workspace } from '../app/types';
import { createEmptyStore, migrateAndValidateStore } from '../storage/schema';
import { clearChromeMock, installChromeMock } from './setup';

afterEach(() => {
  cleanup();
  clearChromeMock();
  clearAiCache();
  vi.unstubAllGlobals();
  delete (globalThis as unknown as { LanguageModel?: unknown }).LanguageModel;
});

function makeLiveTab(overrides: Partial<LiveTab> = {}): LiveTab {
  return {
    chromeTabId: 501,
    windowId: 1,
    windowIndex: 1,
    isFocusedWindow: true,
    title: 'Auth Token Refresh RFC',
    url: 'https://docs.acme.dev/oauth/refresh',
    domain: 'docs.acme.dev',
    position: 0,
    pinned: false,
    active: true,
    isDuplicate: false,
    duplicateOfCount: 1,
    isInternal: false,
    isRestricted: false,
    ...overrides
  };
}

function makeWorkspace(overrides: Partial<Workspace> = {}): Workspace {
  return {
    id: 'ws-auto-1',
    name: 'Auth Refresh (user@secret.dev)',
    status: 'paused',
    contextNote: 'Comparing token rotation vs session cookies.',
    nextStep: 'Run unit tests on refresh handler.',
    tabs: [
      {
        id: 'st-1',
        url: 'https://docs.acme.dev/oauth/refresh?token=supersecret',
        title: 'Auth Token Refresh RFC',
        position: 0,
        pinned: false
      }
    ],
    checkpoints: [
      {
        id: 'cp-1',
        label: 'Baseline bearer ghp_1234567890abcdefghij',
        createdAt: 1000,
        contextNote: 'Initial capture',
        nextStep: 'Review RFC',
        tabs: [
          {
            id: 'st-1',
            url: 'https://docs.acme.dev/oauth/refresh',
            title: 'Auth Token Refresh RFC',
            position: 0,
            pinned: false
          }
        ]
      }
    ],
    createdAt: 1000,
    updatedAt: 2000,
    ...overrides
  };
}

describe('Automatic Intelligence, Privacy & Simplified Settings UX', () => {
  it('defaults fresh installations to auto mode and works offline without an API key', async () => {
    const store = createEmptyStore();
    expect(store.settings.aiSettings.provider).toBe('auto');
    expect(store.settings.aiSettings.externalConsentGranted).toBe(false);
    expect(store.settings.aiSettings.apiKey).toBeUndefined();

    const ws = makeWorkspace();
    const tab = makeLiveTab();

    const brief = await generateReentryBrief({
      workspace: ws,
      liveTabs: [tab],
      activityEvents: [],
      aiSettings: store.settings.aiSettings,
      excludedDomains: []
    });
    expect(brief.isFallback).toBe(true);
    expect(brief.whereYouStopped).toContain('Comparing token rotation');
    expect(formatAiSourceLabel(brief.providerUsed, brief.isFallback)).toBe('Built-in smart assistance');

    const draft = await generateAiCaptureDraft({
      tabs: [tab],
      fallbackName: 'Auth Refresh',
      aiSettings: store.settings.aiSettings,
      excludedDomains: []
    });
    expect(draft.suggestedName).toBe('Auth Refresh');
    expect(draft.whereLeftOff).toContain('Paused');

    const cap = await detectAiCapabilities(store.settings.aiSettings);
    expect(cap.activeEngineLabel).toBe('Built-in smart assistance');
    expect(cap.reason).toContain("Context's smart features will continue working");
  });

  it('auto-upgrades seamlessly when Chrome Built-in AI is available, without auto-downloading when downloadable', async () => {
    const createSpy = vi.fn(async () => ({
      prompt: async () =>
        JSON.stringify({
          whereYouStopped: 'Comparing OAuth rotation strategies on-device.',
          whatChanged: ['Matches current workspace cleanly'],
          whatsStillPending: ['Run unit tests on refresh handler'],
          suggestedNextAction: 'Run refresh handler unit tests.',
          citedSourceIds: ['note:ws-auto-1']
        }),
      destroy: vi.fn()
    }));

    // 1. Downloadable -> auto mode must NOT call create() silently on its own
    (globalThis as unknown as { LanguageModel?: unknown }).LanguageModel = {
      availability: async () => 'downloadable',
      create: createSpy
    };

    const ws = makeWorkspace();
    const capDownloadable = await detectAiCapabilities({
      provider: 'auto',
      externalConsentGranted: false
    });
    expect(capDownloadable.chromeBuiltinState).toBe('downloadable');
    expect(capDownloadable.readyForInference).toBe(false);

    const briefWhileDownloadable = await generateReentryBrief({
      workspace: ws,
      liveTabs: [],
      activityEvents: [],
      aiSettings: { provider: 'auto', externalConsentGranted: false },
      excludedDomains: [],
      forceRefresh: true
    });
    expect(briefWhileDownloadable.isFallback).toBe(true);
    expect(createSpy).not.toHaveBeenCalled();

    // Explicit user gesture download works cleanly
    const downloadResult = await enableChromeBuiltinModel();
    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(downloadResult.state).toBe('downloadable');

    // 2. Downloading -> falls back gracefully
    (globalThis as unknown as { LanguageModel?: unknown }).LanguageModel = {
      availability: async () => 'downloading',
      create: createSpy
    };
    const capDownloading = await detectAiCapabilities({
      provider: 'auto',
      externalConsentGranted: false
    });
    expect(capDownloading.chromeBuiltinState).toBe('downloading');
    expect(capDownloading.reason).toContain('Smart features continue working');

    // 3. Available -> auto mode upgrades automatically with zero setup
    (globalThis as unknown as { LanguageModel?: unknown }).LanguageModel = {
      availability: async () => 'available',
      create: createSpy
    };
    const capAvailable = await detectAiCapabilities({
      provider: 'auto',
      externalConsentGranted: false
    });
    expect(capAvailable.readyForInference).toBe(true);
    expect(capAvailable.activeEngineLabel).toBe('Built-in browser AI');

    const autoBrief = await generateReentryBrief({
      workspace: ws,
      liveTabs: [],
      activityEvents: [],
      aiSettings: { provider: 'auto', externalConsentGranted: false },
      excludedDomains: [],
      forceRefresh: true
    });
    expect(autoBrief.isFallback).toBe(false);
    expect(autoBrief.providerUsed).toBe('chrome_builtin');
    expect(formatAiSourceLabel(autoBrief.providerUsed, autoBrief.isFallback)).toBe('On-device AI');
  });

  it('handles Ollama unavailable, HTTP 401 invalid key, and network disconnect with plain messages and local fallback', async () => {
    const ws = makeWorkspace();

    // 1. Ollama HTTP 500
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, status: 500 }))
    );
    await expect(
      runStructuredAiPrompt({
        aiSettings: { provider: 'local_ollama', externalConsentGranted: false, ollamaEndpoint: 'http://localhost:11434' },
        systemPrompt: 'sys',
        userPrompt: 'usr'
      })
    ).rejects.toThrow(/Ollama on your computer/i);

    // 2. OpenAI invalid key HTTP 401
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, status: 401 }))
    );
    await expect(
      runStructuredAiPrompt({
        aiSettings: { provider: 'byo_openai', apiKey: 'sk-invalid', externalConsentGranted: true },
        systemPrompt: 'sys',
        userPrompt: 'usr'
      })
    ).rejects.toThrow(/Couldn't connect to your AI service/i);

    const fallbackOn401 = await generateReentryBrief({
      workspace: ws,
      liveTabs: [],
      activityEvents: [],
      aiSettings: { provider: 'byo_openai', apiKey: 'sk-invalid', externalConsentGranted: true },
      excludedDomains: [],
      forceRefresh: true
    });
    expect(fallbackOn401.isFallback).toBe(true);
    expect(fallbackOn401.providerUsed).toBe('deterministic');

    // 3. Disconnected network
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      })
    );
    const offlineClusters = await suggestUnsortedClusters({
      unsortedTabs: [
        makeLiveTab({ chromeTabId: 1, title: 'ChatGPT - Auth Spec', url: 'https://chatgpt.com/c/1', domain: 'chatgpt.com' }),
        makeLiveTab({ chromeTabId: 2, title: 'Claude - Auth Spec', url: 'https://claude.ai/chat/2', domain: 'claude.ai' })
      ],
      aiSettings: { provider: 'byo_gemini', apiKey: 'AIza-test', externalConsentGranted: true },
      excludedDomains: []
    });
    expect(offlineClusters.length).toBeGreaterThanOrEqual(1);
    expect(offlineClusters[0].isFallback).toBe(true);
  });

  it('redacts workspaceName and checkpoint label secrets before calling an external consented provider', async () => {
    let sentBody = '';
    const fetchMock = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
      sentBody = typeof init?.body === 'string' ? init.body : '';
      return {
        ok: true,
        json: async () => ({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  whereYouStopped: 'Auth refactor paused.',
                  whatChanged: ['No drift'],
                  whatsStillPending: ['Run unit tests'],
                  suggestedNextAction: 'Run vitest.',
                  citedSourceIds: ['note:ws-auto-1']
                })
              }
            }
          ]
        })
      };
    });
    vi.stubGlobal('fetch', fetchMock);

    const ws = makeWorkspace();
    const res = await generateReentryBrief({
      workspace: ws,
      liveTabs: [],
      activityEvents: [],
      aiSettings: { provider: 'byo_openai', apiKey: 'sk-live', externalConsentGranted: true },
      excludedDomains: [],
      forceRefresh: true
    });

    expect(res.isFallback).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(sentBody).not.toContain('user@secret.dev');
    expect(sentBody).not.toContain('ghp_1234567890abcdefghij');
    expect(sentBody).not.toContain('supersecret');
  });

  it('preserves explicit disabled preference while migrating missing AI settings to auto', () => {
    const freshV1 = migrateAndValidateStore({ schemaVersion: 1, workspaces: [] });
    expect(freshV1.settings.aiSettings.provider).toBe('auto');

    const optedOutV2 = migrateAndValidateStore({
      schemaVersion: 2,
      workspaces: [],
      settings: { aiSettings: { provider: 'disabled', externalConsentGranted: false } }
    });
    expect(optedOutV2.settings.aiSettings.provider).toBe('disabled');
  });

  it('renders plain-language Settings -> AI & Intelligence with Smart assistance On and progressive Connect disclosure', async () => {
    const { storageMap } = installChromeMock({
      windows: {
        getAll: vi.fn(async () => [{ id: 1, focused: true, tabs: [] }]),
        getLastFocused: vi.fn(async () => ({ id: 1 }))
      } as unknown as typeof chrome.windows
    });
    storageMap['context_store_v1'] = {
      ...createEmptyStore(),
      settings: {
        ...createEmptyStore().settings,
        onboardingCompleted: true,
        permissionsAcknowledged: true
      }
    };

    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /Settings/i }));

    expect(await screen.findByText(/AI & Intelligence/i)).toBeInTheDocument();
    expect(screen.getByText(/Smart assistance/i)).toBeInTheDocument();
    expect(screen.getByText(/Enhanced AI assistance/i)).toBeInTheDocument();
    expect(screen.getByText(/Context's smart features will continue working/i)).toBeInTheDocument();

    // Progressive disclosure: provider dropdown hidden until Connect an AI service is clicked
    expect(screen.queryByLabelText(/AI assistance mode/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Connect an AI service/i }));
    const modeSelect = await screen.findByLabelText(/AI assistance mode/i);
    expect(modeSelect).toBeInTheDocument();

    // Selecting OpenAI shows clear plain-English disclosure & consent checkbox
    fireEvent.change(modeSelect, { target: { value: 'byo_openai' } });
    expect(await screen.findByText(/Before you connect this service:/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Disconnect AI service/i })).toBeInTheDocument();

    // Disconnecting resets cleanly back to auto & hides disclosure
    fireEvent.click(screen.getByRole('button', { name: /Disconnect AI service/i }));
    expect(screen.queryByLabelText(/AI assistance mode/i)).not.toBeInTheDocument();
  });
});
