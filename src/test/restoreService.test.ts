import { afterEach, describe, expect, it, vi } from 'vitest';
import { Workspace } from '../app/types';
import { restoreWorkspace } from '../workspace/restoreService';
import { clearChromeMock, installChromeMock } from './setup';

afterEach(() => {
  clearChromeMock();
});

function sampleWorkspace(): Workspace {
  return {
    id: 'ws-restore-1',
    name: 'OAuth Investigation',
    contextNote: 'Compared PKCE flow vs implicit flow',
    nextStep: 'Verify redirect URI in staging',
    createdAt: 1000,
    updatedAt: 2000,
    tabs: [
      { id: 't1', title: 'RFC 7636', url: 'https://oauth.net/2/pkce/', position: 0, pinned: false },
      { id: 't2', title: 'Pinned Dashboard', url: 'https://console.example.com/', position: 1, pinned: true },
      { id: 't3', title: 'Auth0 Docs', url: 'https://auth0.com/docs/flows', position: 2, pinned: false }
    ]
  };
}

describe('Workspace restoration service', () => {
  it('restores tabs in a new window with pinned tabs first and leaves other windows untouched', async () => {
    const { mockChrome } = installChromeMock();
    const ws = sampleWorkspace();

    const result = await restoreWorkspace(ws, {
      mode: 'new-window',
      skipAlreadyOpenTabs: true
    });

    expect(result.status).toBe('success');
    expect(result.openedCount).toBe(3);
    expect(result.failedTabs).toHaveLength(0);
    expect(mockChrome.windows.create).toHaveBeenCalledTimes(1);
    expect(mockChrome.windows.create).toHaveBeenCalledWith({
      url: 'https://console.example.com/',
      focused: true
    });
    expect(mockChrome.tabs.update).toHaveBeenCalledWith(1001, { pinned: true });
    expect(mockChrome.tabs.create).toHaveBeenCalledTimes(2);
    expect(mockChrome.tabs.create).toHaveBeenNthCalledWith(1, {
      windowId: 99,
      url: 'https://oauth.net/2/pkce/',
      pinned: false,
      active: false
    });
    expect(mockChrome.tabs.create).toHaveBeenNthCalledWith(2, {
      windowId: 99,
      url: 'https://auth0.com/docs/flows',
      pinned: false,
      active: false
    });
  });

  it('handles partial failure when one saved URL is invalid or blocked and restores remaining tabs', async () => {
    installChromeMock();
    const ws = sampleWorkspace();
    ws.tabs.push({
      id: 't-bad',
      title: 'Broken Script URL',
      url: 'javascript:alert(1)',
      position: 3,
      pinned: false
    });

    const result = await restoreWorkspace(ws, {
      mode: 'new-window',
      skipAlreadyOpenTabs: false
    });

    expect(result.status).toBe('partial');
    expect(result.openedCount).toBe(3);
    expect(result.failedTabs).toHaveLength(1);
    expect(result.failedTabs[0].title).toBe('Broken Script URL');
  });

  it('skips tabs already open in Chrome when skipAlreadyOpenTabs is enabled', async () => {
    installChromeMock({
      tabs: {
        query: vi.fn(async () => [{ id: 5, url: 'https://oauth.net/2/pkce/?utm_source=mail' }]),
        create: vi.fn(async () => ({ id: 10 })),
        update: vi.fn(async () => ({})),
        onCreated: { addListener: vi.fn(), removeListener: vi.fn() },
        onRemoved: { addListener: vi.fn(), removeListener: vi.fn() },
        onUpdated: { addListener: vi.fn(), removeListener: vi.fn() }
      } as unknown as typeof chrome.tabs
    });

    const result = await restoreWorkspace(sampleWorkspace(), {
      mode: 'new-window',
      skipAlreadyOpenTabs: true
    });

    expect(result.status).toBe('success');
    expect(result.openedCount).toBe(2);
    expect(result.skippedDuplicateCount).toBe(1);
  });

  it('restores only unfinished tabs when onlyRemaining is true', async () => {
    const { mockChrome } = installChromeMock();
    const ws = sampleWorkspace();
    ws.tabs[0].done = true; // RFC 7636 already reviewed

    const result = await restoreWorkspace(ws, {
      mode: 'new-window',
      skipAlreadyOpenTabs: false,
      onlyRemaining: true
    });

    expect(result.status).toBe('success');
    expect(result.openedCount).toBe(2);
    expect(mockChrome.windows.create).toHaveBeenCalledWith({
      url: 'https://console.example.com/',
      focused: true
    });
    expect(mockChrome.tabs.create).toHaveBeenCalledTimes(1);
    expect(mockChrome.tabs.create).toHaveBeenCalledWith({
      windowId: 99,
      url: 'https://auth0.com/docs/flows',
      pinned: false,
      active: false
    });
  });
});
