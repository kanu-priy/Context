import '@testing-library/jest-dom/vitest';
import { vi } from 'vitest';

// Clean global chrome mock helper available to individual test suites
export function installChromeMock(overrides?: Partial<typeof chrome>) {
  const storageMap: Record<string, unknown> = {};

  const mockChrome = {
    runtime: {
      id: 'test-extension-id',
      lastError: undefined,
      getURL: (path: string) => `chrome-extension://test-extension-id/${path}`,
      onInstalled: { addListener: vi.fn() },
      onStartup: { addListener: vi.fn() },
      onMessage: { addListener: vi.fn() }
    },
    extension: {
      isAllowedIncognitoAccess: vi.fn((cb: (allowed: boolean) => void) => cb(false))
    },
    action: {
      setBadgeText: vi.fn(async () => {}),
      setBadgeBackgroundColor: vi.fn(async () => {})
    },
    storage: {
      local: {
        get: vi.fn(async (key: string) => {
          return key in storageMap ? { [key]: storageMap[key] } : {};
        }),
        set: vi.fn(async (obj: Record<string, unknown>) => {
          Object.assign(storageMap, obj);
        }),
        remove: vi.fn(async (key: string) => {
          delete storageMap[key];
        }),
        getBytesInUse: vi.fn(async () => JSON.stringify(storageMap).length)
      }
    },
    permissions: {
      contains: vi.fn(async () => true),
      request: vi.fn(async () => true)
    },
    windows: {
      getAll: vi.fn(async () => []),
      getLastFocused: vi.fn(async () => ({ id: 1 })),
      create: vi.fn(async () => ({ id: 99, tabs: [{ id: 1001 }] })),
      update: vi.fn(async () => ({})),
      onCreated: { addListener: vi.fn(), removeListener: vi.fn() },
      onRemoved: { addListener: vi.fn(), removeListener: vi.fn() },
      onFocusChanged: { addListener: vi.fn(), removeListener: vi.fn() }
    },
    tabGroups: {
      query: vi.fn(async () => []),
      update: vi.fn(async () => ({}))
    },
    tabs: {
      query: vi.fn(async () => []),
      create: vi.fn(async (opts: chrome.tabs.CreateProperties) => ({
        id: Math.floor(Math.random() * 10000),
        url: opts.url,
        pinned: Boolean(opts.pinned)
      })),
      update: vi.fn(async () => ({})),
      group: vi.fn(async () => 500),
      onCreated: { addListener: vi.fn(), removeListener: vi.fn() },
      onUpdated: { addListener: vi.fn(), removeListener: vi.fn() },
      onMoved: { addListener: vi.fn(), removeListener: vi.fn() },
      onActivated: { addListener: vi.fn(), removeListener: vi.fn() },
      onRemoved: { addListener: vi.fn(), removeListener: vi.fn() },
      onAttached: { addListener: vi.fn(), removeListener: vi.fn() },
      onDetached: { addListener: vi.fn(), removeListener: vi.fn() }
    },
    ...overrides
  };

  (globalThis as unknown as { chrome: typeof chrome }).chrome = mockChrome as unknown as typeof chrome;
  return { mockChrome, storageMap };
}

export function clearChromeMock() {
  delete (globalThis as unknown as { chrome?: unknown }).chrome;
}
