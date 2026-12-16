import { describe, expect, it } from 'vitest';
import { GroupCorrections, LiveTab } from '../app/types';
import {
  applyDismissGroupSignature,
  applyGroupRename,
  applyReassignTab,
  applyToggleGroupLock,
  classifyLiveTabs,
  UNSORTED_SENTINEL
} from '../grouping/similarity';
import { clearFeatureCache } from '../grouping/identifiers';
import { extractDomain } from '../utils/url';

interface LabeledTabSpec {
  tab: LiveTab;
  expectedCluster: string | null;
}

function makeTab(
  id: number,
  partial: Partial<LiveTab> & { title: string; url: string; position?: number }
): LiveTab {
  return {
    chromeTabId: id,
    windowId: partial.windowId ?? 1,
    windowIndex: partial.windowIndex ?? partial.windowId ?? 1,
    isFocusedWindow: (partial.windowId ?? 1) === 1,
    domain: extractDomain(partial.url),
    position: partial.position ?? id,
    pinned: false,
    active: false,
    isDuplicate: false,
    duplicateOfCount: 1,
    isInternal: partial.url.startsWith('chrome://') || partial.url.startsWith('about:'),
    isRestricted:
      partial.url.startsWith('chrome://') ||
      partial.url.startsWith('chrome-extension://') ||
      partial.url.startsWith('about:') ||
      partial.url.startsWith('devtools://') ||
      partial.url.startsWith('file://'),
    firstSeenAt: 1_700_000_000_000 + id * 5_000,
    lastActivatedAt: 1_700_000_000_000 + id * 5_000,
    ...partial
  };
}

export interface EvalMetrics {
  precision: number;
  recall: number;
  falseMergeRate: number;
  falseSplitRate: number;
  unsortedRate: number;
  groupCount: number;
}

export function evaluateGroupingDataset(specs: LabeledTabSpec[]): EvalMetrics {
  clearFeatureCache();
  const tabs = specs.map((s) => s.tab);
  const res = classifyLiveTabs(tabs);

  const predictedByTab = new Map<number, string | null>();
  for (const g of res.groups) {
    for (const t of g.tabs) {
      if (typeof t.chromeTabId === 'number') {
        predictedByTab.set(t.chromeTabId, g.id);
      }
    }
  }
  for (const t of [...res.unsortedTabs, ...res.restrictedTabs, ...res.excludedTabs]) {
    if (typeof t.chromeTabId === 'number' && !predictedByTab.has(t.chromeTabId)) {
      predictedByTab.set(t.chromeTabId, null);
    }
  }

  let tp = 0;
  let fp = 0;
  let fn = 0;
  let tn = 0;

  const eligible = specs.filter((s) => !s.tab.isRestricted && !s.tab.isInternal && !s.tab.isExcluded);

  for (let i = 0; i < eligible.length; i++) {
    for (let j = i + 1; j < eligible.length; j++) {
      const a = eligible[i];
      const b = eligible[j];
      const sameExpected = a.expectedCluster !== null && a.expectedCluster === b.expectedCluster;
      const predA = predictedByTab.get(a.tab.chromeTabId!);
      const predB = predictedByTab.get(b.tab.chromeTabId!);
      const samePredicted = predA !== null && predA !== undefined && predA === predB;

      if (sameExpected && samePredicted) tp++;
      else if (!sameExpected && samePredicted) fp++;
      else if (sameExpected && !samePredicted) fn++;
      else tn++;
    }
  }

  return {
    precision: tp + fp > 0 ? tp / (tp + fp) : 1,
    recall: tp + fn > 0 ? tp / (tp + fn) : 1,
    falseMergeRate: fp + tn > 0 ? fp / (fp + tn) : 0,
    falseSplitRate: fn + tp > 0 ? fn / (fn + tp) : 0,
    unsortedRate: eligible.length > 0 ? res.unsortedTabs.length / eligible.length : 0,
    groupCount: res.groups.length
  };
}

export function buildEasyDataset(): LabeledTabSpec[] {
  return [
    { tab: makeTab(1, { windowId: 1, title: 'ENG-412 Fix OAuth token refresh race', url: 'https://github.com/acme/payments/pull/412' }), expectedCluster: 'oauth-fix' },
    { tab: makeTab(2, { windowId: 1, openerTabId: 1, title: 'Issues · acme/payments · OAuth refresh bug', url: 'https://github.com/acme/payments/issues/31' }), expectedCluster: 'oauth-fix' },
    { tab: makeTab(3, { windowId: 2, title: 'Acme Payments Local Dev · OAuth Callback', url: 'http://localhost:5173/oauth/callback' }), expectedCluster: 'oauth-fix' },
    { tab: makeTab(4, { windowId: 2, openerTabId: 1, title: 'OAuth 2.1 Refresh Token Rotation RFC', url: 'https://datatracker.ietf.org/doc/html/draft-ietf-oauth-v2-1' }), expectedCluster: 'oauth-fix' },
    { tab: makeTab(5, { windowId: 1, title: 'Kyoto Rail Pass Reservation', url: 'https://jrwest.example/kyoto-rail-pass' }), expectedCluster: 'kyoto-trip' },
    { tab: makeTab(6, { windowId: 3, title: 'Kyoto Nishiki Hotel Booking', url: 'https://booking.example/hotel/kyoto-nishiki' }), expectedCluster: 'kyoto-trip' },
    { tab: makeTab(7, { windowId: 3, title: 'Kyoto Station Coin Lockers Map', url: 'https://kyotoguide.example/lockers-map' }), expectedCluster: 'kyoto-trip' },
    { tab: makeTab(8, { windowId: 1, title: 'Daily Mix 2 — Spotify', url: 'https://open.spotify.com/playlist/mix2' }), expectedCluster: null },
    { tab: makeTab(9, { windowId: 2, title: 'City Weather Forecast', url: 'https://weather.example/forecast' }), expectedCluster: null }
  ];
}

export function buildDifficultDataset(): LabeledTabSpec[] {
  return [
    { tab: makeTab(101, { windowId: 1, title: 'PAY-88 Checkout Retry PR · acme/payments', url: 'https://github.com/acme/payments/pull/88' }), expectedCluster: 'pay-88' },
    { tab: makeTab(102, { windowId: 1, openerTabId: 101, title: 'PAY-88 Checkout Retry Spec — Linear', url: 'https://linear.app/acme/issue/PAY-88/checkout-retry' }), expectedCluster: 'pay-88' },
    { tab: makeTab(103, { windowId: 2, title: 'PAY-88 Checkout UI — Figma', url: 'https://www.figma.com/design/abcCheckout123/Checkout-PAY-88' }), expectedCluster: 'pay-88' },
    { tab: makeTab(104, { windowId: 2, title: 'Checkout Local Sandbox (:5173)', url: 'http://localhost:5173/checkout' }), expectedCluster: 'pay-88' },

    { tab: makeTab(105, { windowId: 1, title: 'Home · facebook/react · Compiler PR', url: 'https://github.com/facebook/react/pull/29001' }), expectedCluster: 'react-repo' },
    { tab: makeTab(106, { windowId: 1, title: 'Issues · facebook/react · Server Actions', url: 'https://github.com/facebook/react/issues/29010' }), expectedCluster: 'react-repo' },

    { tab: makeTab(107, { windowId: 1, title: 'Q4 Engineering Hiring Plan - Google Docs', url: 'https://docs.google.com/document/d/1hiringPlanDocAAA/edit' }), expectedCluster: null },
    { tab: makeTab(108, { windowId: 1, title: 'Sourdough Baking Fermentation Log - Google Docs', url: 'https://docs.google.com/document/d/1sourdoughBakeBBB/edit' }), expectedCluster: null },

    { tab: makeTab(109, { windowId: 2, title: 'Marketing Blog Illustrations — Figma', url: 'https://www.figma.com/file/xyzMarketing999/Blog-Art' }), expectedCluster: null },

    { tab: makeTab(110, { windowId: 3, title: 'best Mechanical Keyboards - Google Search', url: 'https://www.google.com/search?q=best+mechanical+keyboards' }), expectedCluster: null },
    { tab: makeTab(111, { windowId: 3, title: 'Sign in - Google Accounts', url: 'https://accounts.google.com/signin/v2/identifier' }), expectedCluster: null },

    { tab: makeTab(112, { windowId: 3, title: 'PostgreSQL B-Tree Internals Talk - YouTube', url: 'https://www.youtube.com/watch?v=pgbtree' }), expectedCluster: null },
    { tab: makeTab(113, { windowId: 3, title: '10-Minute Morning Yoga Stretch - YouTube', url: 'https://www.youtube.com/watch?v=morningyoga' }), expectedCluster: null },

    { tab: makeTab(114, { windowId: 2, title: 'Apollo Client GraphQL Caching Schema', url: 'https://apollographql.com/docs/react/caching/schema' }), expectedCluster: 'apollo' },
    { tab: makeTab(115, { windowId: 2, title: 'Apollo Client GraphQL Reactive Variables', url: 'https://apollographql.com/docs/react/local-state/reactive-variables' }), expectedCluster: 'apollo' },
    { tab: makeTab(116, { windowId: 2, title: 'Prisma Postgres Database Migration Schema', url: 'https://prisma.io/docs/concepts/components/prisma-migrate/schema' }), expectedCluster: null }
  ];
}

export function buildAmbiguousDataset(): LabeledTabSpec[] {
  return [
    { tab: makeTab(201, { windowId: 1, title: 'New Tab', url: 'about:blank' }), expectedCluster: null },
    { tab: makeTab(202, { windowId: 1, title: 'Dashboard', url: 'https://app.analytics.example/dashboard' }), expectedCluster: null },
    { tab: makeTab(203, { windowId: 1, title: 'Dashboard', url: 'https://billing.vendor.example/dashboard' }), expectedCluster: null },
    { tab: makeTab(204, { windowId: 2, title: 'Overview — Vercel', url: 'https://vercel.com/team-alpha/overview' }), expectedCluster: null },
    { tab: makeTab(205, { windowId: 2, title: 'Log in — GitHub', url: 'https://github.com/login' }), expectedCluster: null },
    { tab: makeTab(206, { windowId: 3, title: 'Chrome Extensions', url: 'chrome://extensions/' }), expectedCluster: null },
    { tab: makeTab(207, { windowId: 1, position: 0, title: 'Tailwind CSS Grid Gap Docs', url: 'https://tailwindcss.com/docs/gap' }), expectedCluster: null },
    { tab: makeTab(208, { windowId: 1, position: 1, title: 'Flight Deals to Lisbon', url: 'https://flights.example/lisbon' }), expectedCluster: null }
  ];
}

describe('Grouping Evaluation Suite (Easy / Difficult / Ambiguous + 18 Special Cases)', () => {
  it('achieves high pairwise precision & zero false merges across Easy, Difficult, and Ambiguous datasets', () => {
    const easy = evaluateGroupingDataset(buildEasyDataset());
    const difficult = evaluateGroupingDataset(buildDifficultDataset());
    const ambiguous = evaluateGroupingDataset(buildAmbiguousDataset());

    console.info('[EVAL_METRICS_AFTER] easy:', JSON.stringify(easy));
    console.info('[EVAL_METRICS_AFTER] difficult:', JSON.stringify(difficult));
    console.info('[EVAL_METRICS_AFTER] ambiguous:', JSON.stringify(ambiguous));

    expect(easy.precision).toBe(1);
    expect(easy.recall).toBe(1);
    expect(easy.falseMergeRate).toBe(0);

    expect(difficult.precision).toBeGreaterThanOrEqual(0.9);
    expect(difficult.recall).toBeGreaterThanOrEqual(0.8);
    expect(difficult.falseMergeRate).toBe(0);

    expect(ambiguous.groupCount).toBe(0);
    expect(ambiguous.falseMergeRate).toBe(0);
  });

  it('prevents the real-world "Chatgpt Bing" false merge across unrelated AI chats, Bing searches, Gmail, and job portals', () => {
    const screenshotTabs: LiveTab[] = [
      makeTab(1, { title: 'List selected project ideas (2)', url: 'https://chatgpt.com/c/67aa1111-1111' }),
      makeTab(2, { title: 'Update LinkedIn Strategy (2)', url: 'https://chatgpt.com/c/67bb2222-2222' }),
      makeTab(3, { title: 'Your Applications | IBM', url: 'https://careers.ibm.com/applications' }),
      makeTab(4, { title: 'Phase 0 research for Chrome tab', url: 'https://claude.ai/chat/99887766-aaaa' }),
      makeTab(5, { title: 'Gen AI Interview with Berribot', url: 'https://mail.google.com/mail/u/0/#inbox/abc123' }),
      makeTab(6, { title: 'Codex for (almost) everything | OpenAI', url: 'https://openai.com/index/codex/' }),
      makeTab(7, { title: 'spotify - Search', url: 'https://www.bing.com/search?q=spotify' }),
      makeTab(8, { title: 'DeadlineDesk — Intelligent Career', url: 'https://deadlinedesk.example/dashboard' }),
      makeTab(9, { title: 'chatgpt full form - Search', url: 'https://www.bing.com/search?q=chatgpt+full+form' }),
      makeTab(10, { title: 'AI Skills and Projects', url: 'https://chatgpt.com/c/67cc3333-3333' })
    ];

    const res = classifyLiveTabs(screenshotTabs);
    // Must never collapse unrelated searches, ChatGPT threads, Claude, Gmail & IBM into one giant group
    for (const g of res.groups) {
      expect(g.tabs.length).toBeLessThanOrEqual(3);
      const urls = g.tabs.map((t) => t.url);
      expect(urls.includes('https://www.bing.com/search?q=spotify') && urls.includes('https://www.bing.com/search?q=chatgpt+full+form')).toBe(false);
      expect(urls.includes('https://www.bing.com/search?q=spotify') && urls.includes('https://careers.ibm.com/applications')).toBe(false);
    }

    // Even if those 10 unrelated multi-domain tabs were previously placed inside ONE native Chrome group ("Chatgpt Bing"),
    // Context must break apart the oversized mixed native group rather than blindly preserving it.
    const trappedInNative = screenshotTabs.map((t) => ({
      ...t,
      nativeGroupId: 42,
      nativeGroupTitle: 'Chatgpt Bing'
    }));
    const splitRes = classifyLiveTabs(trappedInNative);
    for (const g of splitRes.groups) {
      expect(g.tabs.length).toBeLessThan(6);
      expect(g.name).not.toBe('Chatgpt Bing');
    }
  });

  it('handles special cases: duplicates, pinned tabs, internal/restricted pages, native Chrome Tab Groups, and assignment hysteresis', () => {
    const initialTabs: LiveTab[] = [
      makeTab(1, { pinned: true, title: 'ENG-55 Payment Webhook', url: 'https://github.com/acme/api/pull/55' }),
      makeTab(2, { title: 'ENG-55 Payment Webhook Docs', url: 'https://docs.acme.example/webhooks' }),
      makeTab(3, { title: 'ENG-55 Payment Webhook', url: 'https://github.com/acme/api/pull/55?utm_source=slack' }), // Duplicate URL
      makeTab(4, { nativeGroupId: 9, nativeGroupTitle: 'Infra Ops', title: 'Alerting Panel', url: 'https://grafana.internal/alerts' }),
      makeTab(5, { nativeGroupId: 9, nativeGroupTitle: 'Infra Ops', title: 'Latency Runbook', url: 'https://wiki.internal/latency' }),
      makeTab(6, { title: 'Chrome Flags', url: 'chrome://flags/' }),
      makeTab(7, { title: 'Local Build Log', url: 'file:///tmp/build.log' }),
      makeTab(8, { title: 'New Tab', url: 'about:blank' })
    ];

    const first = classifyLiveTabs(initialTabs);
    expect(first.restrictedTabs.map((t) => t.url)).toEqual(
      expect.arrayContaining(['chrome://flags/', 'file:///tmp/build.log', 'about:blank'])
    );
    const engGroup = first.groups.find((g) => g.name.toLowerCase().includes('eng-55'));
    const infraGroup = first.groups.find((g) => g.name === 'Infra Ops');
    expect(engGroup?.tabs).toHaveLength(3); // includes pinned + canonical duplicate!
    expect(infraGroup?.confidence).toBe('high');

    // Hysteresis: tab 2 temporarily refreshes with incomplete title while keeping chromeTabId=2,
    // plus an unrelated noise tab opens -> engGroup must retain stable ID and membership!
    const refreshedTabs = initialTabs.map((t) =>
      t.chromeTabId === 2 ? { ...t, title: 'Untitled' } : t
    );
    refreshedTabs.push(makeTab(9, { title: 'Weekend Recipes', url: 'https://cooking.example/soup' }));
    const second = classifyLiveTabs(refreshedTabs, [], undefined, first);
    const engGroupAfter = second.groups.find((g) => g.id === engGroup?.id);
    expect(engGroupAfter).toBeDefined();
    expect(engGroupAfter?.tabs.some((t) => t.chromeTabId === 2)).toBe(true);
    expect(second.unsortedTabs.some((t) => t.chromeTabId === 9)).toBe(true);

    // Dismissing a group persists dismissedTabSets even if a 3rd tab slightly changes
    let corrections: GroupCorrections = {
      tabAssignments: {},
      renamedSignatures: {},
      lockedGroups: [],
      excludedTabUrls: [],
      dismissedSignatures: [],
      dismissedTabSets: []
    };
    if (engGroup) {
      corrections = applyDismissGroupSignature(corrections, engGroup.signature, engGroup.tabs);
      const afterDismiss = classifyLiveTabs(initialTabs, [], corrections);
      expect(afterDismiss.groups.some((g) => g.id === engGroup.id)).toBe(false);
    }

    // Lock, rename, reassign to Unsorted stay sticky across refresh
    if (infraGroup) {
      let lockedCorr = applyGroupRename(corrections, infraGroup, 'Production Ops');
      lockedCorr = applyToggleGroupLock(lockedCorr, { ...infraGroup, name: 'Production Ops' });
      lockedCorr = applyReassignTab(lockedCorr, initialTabs[0], UNSORTED_SENTINEL);
      const lockedRes = classifyLiveTabs(initialTabs, [], lockedCorr);
      expect(lockedRes.groups.some((g) => g.name === 'Production Ops' && g.locked)).toBe(true);
      expect(lockedRes.unsortedTabs.some((t) => t.chromeTabId === 1)).toBe(true);
    }
  });

  it('produces meaningful project/activity group names, isolates generic keywords & unrelated repos, and links CI Gmail alerts without Gmail naming', () => {
    const scenarioTabs: LiveTab[] = [
      // Example A + D: Cross-window Context Development + CI notification email (must group & name "Context Development", never "Gmail")
      makeTab(301, { windowId: 1, title: 'acme/context-app: Workspace Recovery', url: 'https://github.com/acme/Context' }),
      makeTab(302, { windowId: 2, title: 'Issues · acme/Context · Grouping Audit', url: 'https://github.com/acme/Context/issues/128' }),
      makeTab(303, { windowId: 2, title: 'Actions run #45 · acme/Context', url: 'https://github.com/acme/Context/actions/runs/45' }),
      makeTab(304, { windowId: 3, title: '[acme/Context] Run failed: Context Production CI - user@gmail.com - Gmail', url: 'https://mail.google.com/mail/u/0/#inbox/msg1' }),
      makeTab(305, { windowId: 3, title: 'Context Docs — Recovery Architecture', url: 'https://acme.github.io/Context/docs/architecture' }),

      // Example B: Different repo on github.com must stay separate from Context
      makeTab(306, { windowId: 1, title: 'vercel/next.js: The React Framework', url: 'https://github.com/vercel/next.js' }),
      makeTab(307, { windowId: 1, title: 'next.js App Router PR · vercel/next.js', url: 'https://github.com/vercel/next.js/pull/701' }),

      // Example C: Generic keywords only ("Context", "Project", "Development") -> MUST remain Unsorted
      makeTab(308, { windowId: 1, title: 'Context Switching in Modern Team Development', url: 'https://blog.management.example/context-switching' }),
      makeTab(309, { windowId: 2, title: 'Software Project Development Plan Checklist', url: 'https://articles.workflow.example/project-plan' }),

      // Unrelated Gmail email -> MUST remain Unsorted & not merge with CI alert
      makeTab(310, { windowId: 3, title: 'Lunch reservation Friday - user@gmail.com - Gmail', url: 'https://mail.google.com/mail/u/0/#inbox/lunch' }),

      // Different LeetCode problem pages -> cleanly grouped as "LeetCode Practice" with calibrated Suggested (medium) confidence
      makeTab(311, { windowId: 2, title: 'Two Sum - LeetCode', url: 'https://leetcode.com/problems/two-sum/description/' }),
      makeTab(312, { windowId: 2, title: 'LRU Cache - LeetCode', url: 'https://leetcode.com/problems/lru-cache/description/' }),

      // Single outlier tab that must NOT bridge-merge Next.js and Context
      makeTab(313, { windowId: 1, title: 'Using Context API cleanly in frontend apps', url: 'https://random-dev.example/context-notes' })
    ];

    const res = classifyLiveTabs(scenarioTabs);

    const contextGroup = res.groups.find((g) => g.tabs.some((t) => t.chromeTabId === 301));
    expect(contextGroup).toBeDefined();
    expect(contextGroup?.name).toBe('Context Development');
    expect(contextGroup?.confidence).toBe('high');
    // All 5 Context project artifacts (including cross-window issues/CI/docs + Gmail CI alert) grouped cleanly
    expect(contextGroup?.tabs.map((t) => t.chromeTabId).sort()).toEqual([301, 302, 303, 304, 305]);
    expect(contextGroup?.name.toLowerCase()).not.toContain('gmail');

    const nextGroup = res.groups.find((g) => g.tabs.some((t) => t.chromeTabId === 306));
    expect(nextGroup).toBeDefined();
    expect(nextGroup?.id).not.toBe(contextGroup?.id);
    expect(nextGroup?.tabs.map((t) => t.chromeTabId).sort()).toEqual([306, 307]);

    const leetcodeGroup = res.groups.find((g) => g.tabs.some((t) => t.chromeTabId === 311));
    expect(leetcodeGroup).toBeDefined();
    expect(leetcodeGroup?.name).toBe('LeetCode Practice');
    expect(leetcodeGroup?.confidence).toBe('medium');

    // Generic-keyword articles (308, 309), unrelated email (310), and outlier bridge tab (313) stay Unsorted
    const unsortedIds = res.unsortedTabs.map((t) => t.chromeTabId);
    expect(unsortedIds).toEqual(expect.arrayContaining([308, 309, 310, 313]));

    // Stability across rediscovery + user rename preservation
    const refreshed = classifyLiveTabs(scenarioTabs, [], undefined, res);
    expect(refreshed.groups.find((g) => g.id === contextGroup?.id)?.name).toBe('Context Development');

    if (leetcodeGroup) {
      const renamedCorr = applyGroupRename(
        { tabAssignments: {}, renamedSignatures: {}, lockedGroups: [] },
        leetcodeGroup,
        'DSA Interview Prep'
      );
      const afterRename = classifyLiveTabs(scenarioTabs, [], renamedCorr, res);
      expect(afterRename.groups.some((g) => g.name === 'DSA Interview Prep' && g.userModified)).toBe(true);
    }
  });
});
