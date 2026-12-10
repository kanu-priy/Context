import { LiveTab } from '../app/types';
import { extractDomain, isInternalBrowserUrl, normalizeUrlForComparison } from '../utils/url';

/**
 * Simulated browser tabs used strictly in web-only preview mode (never inside the Chrome Extension).
 * Demonstrates 2 windows, multi-topic threads, opener relationships, duplicates, restricted pages, and unsorted tabs.
 */
export function getSimulatedPreviewTabs(excludedDomains: string[] = []): LiveTab[] {
  const excludedSet = new Set(excludedDomains.map((d) => d.toLowerCase().replace(/^www\./, '')));

  const rawTabs = [
    {
      chromeTabId: 101,
      windowId: 1,
      windowIndex: 1,
      isFocusedWindow: true,
      title: 'OAuth 2.0 PKCE & Refresh Token Lifecycle — RFC Notes',
      url: 'https://oauth.net/2/pkce/',
      position: 0,
      pinned: true,
      active: false
    },
    {
      chromeTabId: 102,
      openerTabId: 101,
      windowId: 1,
      windowIndex: 1,
      isFocusedWindow: true,
      title: 'MV3 Service Worker Lifecycle & OAuth Token Refresh — Chrome Docs',
      url: 'https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle',
      position: 1,
      pinned: false,
      active: true
    },
    {
      chromeTabId: 103,
      openerTabId: 102,
      windowId: 1,
      windowIndex: 1,
      isFocusedWindow: true,
      title: 'Issue #412: Token refresh fails after MV3 worker sleep — GitHub',
      url: 'https://github.com/northstar-labs/web-client/issues/412',
      position: 2,
      pinned: false,
      active: false
    },
    {
      chromeTabId: 104,
      openerTabId: 101,
      windowId: 1,
      windowIndex: 1,
      isFocusedWindow: true,
      title: 'Auth Refresh Rotation Checklist — Engineering Docs',
      url: 'https://docs.northstar.example.dev/auth/refresh-rotation',
      position: 3,
      pinned: false,
      active: false
    },
    {
      chromeTabId: 105,
      windowId: 1,
      windowIndex: 1,
      isFocusedWindow: true,
      title: 'Kyoto Autumn Rail Pass & Day Trips — Travel Notes',
      url: 'https://travel.example.org/kyoto-rail-pass',
      position: 4,
      pinned: false,
      active: false
    },
    {
      chromeTabId: 106,
      openerTabId: 105,
      windowId: 1,
      windowIndex: 1,
      isFocusedWindow: true,
      title: 'Kyoto Station Luggage Lockers & Map',
      url: 'https://kyotoguide.example.org/station-lockers',
      position: 5,
      pinned: false,
      active: false
    },
    {
      chromeTabId: 107,
      windowId: 1,
      windowIndex: 1,
      isFocusedWindow: true,
      title: 'Daily Mix 4 — Web Player',
      url: 'https://open.spotify.com/playlist/demo-focus',
      position: 6,
      pinned: false,
      active: false
    },
    {
      chromeTabId: 108,
      windowId: 1,
      windowIndex: 1,
      isFocusedWindow: true,
      title: 'OAuth 2.0 PKCE & Refresh Token Lifecycle — RFC Notes',
      url: 'https://oauth.net/2/pkce/?utm_source=bookmark',
      position: 7,
      pinned: false,
      active: false
    },
    {
      chromeTabId: 201,
      windowId: 2,
      windowIndex: 2,
      isFocusedWindow: false,
      title: 'CSS Scroll-Driven Animations Guide — MDN',
      url: 'https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_scroll-driven_animations',
      position: 0,
      pinned: false,
      active: true
    },
    {
      chromeTabId: 202,
      openerTabId: 201,
      windowId: 2,
      windowIndex: 2,
      isFocusedWindow: false,
      title: 'Accessible Motion & CSS Animations Patterns',
      url: 'https://web.dev/articles/prefers-reduced-motion-animations',
      position: 1,
      pinned: false,
      active: false
    },
    {
      chromeTabId: 203,
      windowId: 2,
      windowIndex: 2,
      isFocusedWindow: false,
      title: 'Local Weather Forecast',
      url: 'https://weather.example.net/today',
      position: 2,
      pinned: false,
      active: false
    },
    {
      chromeTabId: 204,
      windowId: 2,
      windowIndex: 2,
      isFocusedWindow: false,
      title: 'Chrome Settings (Restricted)',
      url: 'chrome://settings/',
      position: 3,
      pinned: false,
      active: false
    }
  ];

  const counts = new Map<string, number>();
  for (const t of rawTabs) {
    if (isInternalBrowserUrl(t.url)) continue;
    const key = normalizeUrlForComparison(t.url);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  return rawTabs.map((t) => {
    const restricted = isInternalBrowserUrl(t.url);
    const domain = extractDomain(t.url);
    const key = normalizeUrlForComparison(t.url);
    const count = restricted ? 1 : (counts.get(key) ?? 1);
    return {
      ...t,
      domain,
      isDuplicate: count > 1,
      duplicateOfCount: count,
      isInternal: restricted,
      isRestricted: restricted,
      restrictedReason: restricted ? 'Browser internal page cannot be inspected or reopened.' : undefined,
      isExcluded: excludedSet.has(domain.toLowerCase())
    };
  });
}
