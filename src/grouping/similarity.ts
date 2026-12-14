import {
  AutoGroup,
  GroupConfidence,
  GroupCorrections,
  GroupingResult,
  LiveTab,
  TabGroupSuggestion,
  Workspace
} from '../app/types';
import { extractDevEntityKeys } from '../workspace/driftDetector';
import { createId } from '../utils/id';
import { normalizeUrlForComparison } from '../utils/url';

export const UNSORTED_SENTINEL = '__UNSORTED__';

const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'for', 'from', 'how', 'in',
  'is', 'it', 'of', 'on', 'or', 'that', 'the', 'this', 'to', 'was', 'with',
  'you', 'your', 'page', 'home', 'welcome', 'login', 'sign', 'app', 'web',
  'new', 'tab', 'untitled', 'www', 'com', 'org', 'net', 'io', 'co', 'html',
  'http', 'https', 'docs', 'google', 'document', 'pdf', 'example', 'view',
  'index', 'overview', 'dashboard', 'portal', 'default', 'search',
  'watch', 'blob', 'main', 'master', 'tree', 'issues', 'pull', 'status',
  'github', 'youtube', 'reddit', 'linkedin', 'medium', 'notion', 'spotify',
  'articles', 'guide', 'notes', 'summary', 'checklist', 'today', 'local',
  'developer', 'developers', 'blog', 'support', 'help', 'wiki', 'learn', 'reference'
]);

const GENERIC_PORTAL_DOMAINS = new Set([
  'google.com',
  'docs.google.com',
  'drive.google.com',
  'youtube.com',
  'linkedin.com',
  'github.com',
  'notion.so',
  'reddit.com',
  'medium.com',
  'x.com',
  'twitter.com'
]);

interface WorkflowClusterRule {
  label: string;
  patterns: RegExp;
}

const WORKFLOW_RULES: WorkflowClusterRule[] = [
  {
    label: 'technical docs & debugging',
    patterns: /\b(docs|documentation|api|rfc|spec|issue|pull|commit|debug|error|exception|stack|lifecycle|oauth|pkce|token|mv3|worker|css|animations|npm|pypi|vercel|netlify|railway|cloudflare|docker|kubernetes|supabase)\b/i
  },
  {
    label: 'AI assistants & prompting',
    patterns: /\b(chatgpt|claude|gemini|perplexity|poe|openai|anthropic|deepseek|copilot|hugging\s*face|prompt)\b/i
  },
  {
    label: 'coding practice & DSA',
    patterns: /\b(leetcode|hackerrank|codeforces|codechef|atcoder|neetcode|geeksforgeeks|algorithm|problemset)\b/i
  },
  {
    label: 'design & docs authoring',
    patterns: /\b(figma|canva|miro|excalidraw|notion|overleaf|wireframe|mockup|prototype|slides|sheets|docs\.google\.com)\b/i
  },
  {
    label: 'travel & trip planning',
    patterns: /\b(flight|hotel|itinerary|booking|reservation|airbnb|trip|rail|pass|station|locker|luggage|map|kyoto)\b/i
  },
  {
    label: 'academic / research reading',
    patterns: /\b(arxiv|scholar|paper|study|research|journal|abstract|citation|dataset|report)\b/i
  },
  {
    label: 'career & recruiting',
    patterns: /\b(career|careers|intern|internship|job|jobs|apply|application|recruiter|resume|cv|greenhouse|lever|workday|ashby|naukri|internshala|wellfound|hiring|interview|shortlist|assessment)\b/i
  },
  {
    label: 'inbox & correspondence',
    patterns: /(mail\.google\.com|outlook\.live\.com|outlook\.office\.com|proton\.me|\bgmail\b|\binbox\b)/i
  },
  {
    label: 'cloud & deployments',
    patterns: /(vercel\.com|netlify\.com|railway\.app|cloudflare\.com|supabase\.com|console\.aws|console\.cloud\.google)/i
  }
];

const SPECIALIZED_WORKFLOWS = new Set([
  'AI assistants & prompting',
  'coding practice & DSA',
  'design & docs authoring',
  'travel & trip planning',
  'career & recruiting',
  'inbox & correspondence',
  'cloud & deployments'
]);

export function getTabSelectionKey(tab: Pick<LiveTab, 'windowId' | 'position' | 'url' | 'chromeTabId'>): string {
  return typeof tab.chromeTabId === 'number'
    ? `tab:${tab.chromeTabId}`
    : `${tab.windowId}:${tab.position}:${tab.url}`;
}

function tokenizeTabSubject(tab: LiveTab): Set<string> {
  let pathText: string;
  let hostTokens = '';
  try {
    const parsed = new URL(tab.url);
    const domain = parsed.hostname.replace(/^www\./i, '').toLowerCase();
    pathText = decodeURIComponent(parsed.pathname);
    if (!GENERIC_PORTAL_DOMAINS.has(domain)) {
      hostTokens = domain
        .split('.')
        .slice(0, -1)
        .join(' ');
    }
  } catch {
    pathText = tab.url;
  }

  const combined = `${tab.title} ${pathText} ${hostTokens}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ');

  const tokens = new Set<string>();
  for (const word of combined.split(/\s+/)) {
    if (word.length < 3) continue;
    if (/^\d+$/.test(word)) continue;
    if (STOP_WORDS.has(word)) continue;
    tokens.add(word);
  }
  return tokens;
}

function extractDomainScopeKey(url: string): string | null {
  try {
    const parsed = new URL(url);
    const domain = parsed.hostname.replace(/^www\./i, '').toLowerCase();
    const segs = parsed.pathname.split('/').filter(Boolean);
    if (GENERIC_PORTAL_DOMAINS.has(domain)) {
      if (segs.length >= 2) {
        return `${domain}/${segs[0].toLowerCase()}/${segs[1].toLowerCase()}`;
      }
      return null;
    }
    if (segs.length >= 1) {
      return `${domain}/${segs[0].toLowerCase()}`;
    }
    return domain;
  } catch {
    return null;
  }
}

function detectWorkflowLabels(tab: LiveTab): string[] {
  const haystack = `${tab.title} ${tab.url}`;
  return WORKFLOW_RULES.filter((r) => r.patterns.test(haystack)).map((r) => r.label);
}

interface PairAffinity {
  score: number;
  sharedTokens: string[];
  sharedWorkflows: string[];
  sharedDevEntities: string[];
  sharedScope: boolean;
  openerLinked: boolean;
  nativeGroupLinked: boolean;
}

function scoreTabPair(
  a: LiveTab,
  b: LiveTab,
  tokensA: Set<string>,
  tokensB: Set<string>,
  workflowsA: string[],
  workflowsB: string[],
  entitiesA: string[],
  entitiesB: string[],
  scopeA: string | null,
  scopeB: string | null
): PairAffinity {
  const sharedTokens: string[] = [];
  for (const t of tokensA) {
    if (tokensB.has(t)) sharedTokens.push(t);
  }

  const sharedWorkflows = workflowsA.filter((w) => workflowsB.includes(w));
  const sharedDevEntities = entitiesA.filter((e) => entitiesB.includes(e));
  const sharedScope = Boolean(scopeA && scopeB && scopeA === scopeB);
  const sameWindow = a.windowId === b.windowId;
  const adjacent = sameWindow && Math.abs(a.position - b.position) <= 2;

  const openerLinked = Boolean(
    (typeof a.chromeTabId === 'number' && b.openerTabId === a.chromeTabId) ||
    (typeof b.chromeTabId === 'number' && a.openerTabId === b.chromeTabId)
  );

  const nativeGroupLinked = Boolean(
    typeof a.nativeGroupId === 'number' &&
    a.nativeGroupId >= 0 &&
    a.nativeGroupId === b.nativeGroupId &&
    sameWindow
  );

  let score = 0;

  if (sharedDevEntities.length > 0) {
    score += 3.4;
  }

  if (sharedTokens.length >= 2) {
    score += 3.5 + Math.min(2.5, (sharedTokens.length - 2) * 0.8);
  } else if (sharedTokens.length === 1) {
    score += 1.5;
  }

  if (sharedScope) {
    score += 2.2;
  }

  if (sharedWorkflows.some((w) => SPECIALIZED_WORKFLOWS.has(w))) {
    score += 2.7;
  } else if (
    sharedWorkflows.length > 0 &&
    (sharedTokens.length >= 1 || sharedScope || openerLinked || sharedDevEntities.length > 0)
  ) {
    score += 1.5;
  }

  if (openerLinked && (sharedTokens.length >= 1 || sharedScope || sharedWorkflows.length > 0 || sharedDevEntities.length > 0)) {
    score += 1.6;
  }

  if (nativeGroupLinked) {
    score += 2.8;
  }

  if (adjacent && (sharedTokens.length >= 1 || sharedScope || openerLinked || sharedDevEntities.length > 0)) {
    score += 0.6;
  }

  return {
    score,
    sharedTokens,
    sharedWorkflows,
    sharedDevEntities,
    sharedScope,
    openerLinked,
    nativeGroupLinked
  };
}

function toTitleCase(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

function buildSuggestedName(
  tabs: LiveTab[],
  topTokens: string[],
  topWorkflow: string | undefined,
  existingWorkspaces: Workspace[]
): string {
  const nativeTitle = tabs.find((t) => t.nativeGroupTitle)?.nativeGroupTitle?.trim();
  if (nativeTitle) return nativeTitle;

  const workspaceMatch = existingWorkspaces.find((ws) => {
    const wsWords = new Set(ws.name.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3));
    return topTokens.some((tok) => wsWords.has(tok));
  });

  if (topTokens.length >= 2) {
    const primary = toTitleCase(topTokens[0]);
    const secondary = toTitleCase(topTokens[1]);
    if (topWorkflow === 'career & recruiting') {
      return `${primary} Role Research`;
    }
    return `${primary} ${secondary}`;
  }
  if (topTokens.length === 1) {
    const primary = toTitleCase(topTokens[0]);
    if (topWorkflow === 'travel & trip planning') {
      return `${primary} Trip Plan`;
    }
    if (topWorkflow === 'career & recruiting') {
      return `${primary} Application`;
    }
    return `${primary} Research`;
  }
  if (workspaceMatch) {
    return workspaceMatch.name;
  }
  if (topWorkflow) {
    return toTitleCase(topWorkflow);
  }
  const domains = Array.from(new Set(tabs.map((t) => t.domain)));
  return domains.length === 1 ? `${domains[0]} Session` : 'Related Tabs Group';
}

function computeSignature(tabs: LiveTab[], topTokens: string[]): string {
  if (topTokens.length > 0) {
    return `tok:${[...topTokens].sort().join('|')}`;
  }
  const domains = Array.from(new Set(tabs.map((t) => t.domain))).sort();
  return `dom:${domains.join('|')}`;
}

/**
 * Full confidence-aware classification of live browser tabs into:
 * - Automatic / User-corrected / Locked topic groups (`AutoGroup[]`)
 * - Ambiguous or single unrelated tabs (`unsortedTabs`)
 * - Restricted internal pages (`restrictedTabs`)
 * - User-excluded domains (`excludedTabs`)
 *
 * Guarantees that a failed classification never drops any tab.
 */
export function classifyLiveTabs(
  allTabs: LiveTab[],
  existingWorkspaces: Workspace[] = [],
  corrections: GroupCorrections = {
    tabAssignments: {},
    renamedSignatures: {},
    lockedGroups: [],
    excludedTabUrls: [],
    dismissedSignatures: []
  }
): GroupingResult {
  const excludedUrlSet = new Set(
    (corrections.excludedTabUrls ?? []).map(normalizeUrlForComparison)
  );
  const dismissedSigSet = new Set(corrections.dismissedSignatures ?? []);

  const restrictedTabs = allTabs.filter((t) => t.isRestricted || t.isInternal);
  const excludedTabs = allTabs.filter(
    (t) =>
      !t.isRestricted &&
      !t.isInternal &&
      (t.isExcluded || excludedUrlSet.has(normalizeUrlForComparison(t.url)))
  );
  const activeTabs = allTabs.filter(
    (t) =>
      !t.isRestricted &&
      !t.isInternal &&
      !t.isExcluded &&
      !excludedUrlSet.has(normalizeUrlForComparison(t.url))
  );

  try {
    const groups: AutoGroup[] = [];
    const remainingForAuto: LiveTab[] = [];
    const unsortedForced: LiveTab[] = [];
    const claimedTabKeys = new Set<string>();

    // 1. Apply Locked Groups first (never rearranged by incremental updates)
    for (const lockedSnap of corrections.lockedGroups) {
      const lockedUrlSet = new Set(lockedSnap.tabUrls.map(normalizeUrlForComparison));
      const matchedTabs = activeTabs.filter((tab) => {
        const key = getTabSelectionKey(tab);
        if (claimedTabKeys.has(key)) return false;
        const norm = normalizeUrlForComparison(tab.url);
        return (
          lockedUrlSet.has(norm) ||
          corrections.tabAssignments[norm] === lockedSnap.name
        );
      });

      if (matchedTabs.length > 0) {
        for (const mt of matchedTabs) claimedTabKeys.add(getTabSelectionKey(mt));
        groups.push({
          id: lockedSnap.id,
          signature: `locked:${lockedSnap.id}`,
          name: lockedSnap.name,
          reason: `Locked by you — preserved across live updates and browser restarts.`,
          signals: ['Locked group', `${matchedTabs.length} active tab(s)`],
          confidence: 'high',
          locked: true,
          userModified: true,
          tabKeys: matchedTabs.map(getTabSelectionKey),
          tabs: matchedTabs,
          score: 10
        });
      }
    }

    // 2. Apply Manual Tab Assignments (and forced Unsorted entries)
    const manualBuckets = new Map<string, LiveTab[]>();
    for (const tab of activeTabs) {
      const key = getTabSelectionKey(tab);
      if (claimedTabKeys.has(key)) continue;

      const norm = normalizeUrlForComparison(tab.url);
      const assignedName = corrections.tabAssignments[norm];
      if (assignedName === UNSORTED_SENTINEL) {
        claimedTabKeys.add(key);
        unsortedForced.push(tab);
      } else if (assignedName) {
        claimedTabKeys.add(key);
        const list = manualBuckets.get(assignedName) ?? [];
        list.push(tab);
        manualBuckets.set(assignedName, list);
      } else {
        remainingForAuto.push(tab);
      }
    }

    for (const [groupName, assignedTabs] of manualBuckets.entries()) {
      groups.push({
        id: `manual:${groupName}`,
        signature: `manual:${groupName.toLowerCase()}`,
        name: groupName,
        reason: `Grouped from your manual assignment and preserved across restarts.`,
        signals: ['User-assigned group'],
        confidence: 'high',
        locked: false,
        userModified: true,
        tabKeys: assignedTabs.map(getTabSelectionKey),
        tabs: assignedTabs,
        score: 9
      });
    }

    // 3. Deduplicate exact normalized URLs only during similarity clustering
    // (duplicate instances stay attached to whichever group their canonical URL joins)
    const canonicalToTabs = new Map<string, LiveTab[]>();
    const eligibleReps: LiveTab[] = [];
    for (const tab of remainingForAuto) {
      const norm = normalizeUrlForComparison(tab.url);
      const list = canonicalToTabs.get(norm);
      if (list) {
        list.push(tab);
      } else {
        canonicalToTabs.set(norm, [tab]);
        eligibleReps.push(tab);
      }
    }

    const tokenCache = eligibleReps.map((t) => tokenizeTabSubject(t));
    const workflowCache = eligibleReps.map((t) => detectWorkflowLabels(t));
    const entityCache = eligibleReps.map((t) => extractDevEntityKeys(t.title, t.url));
    const scopeCache = eligibleReps.map((t) => extractDomainScopeKey(t.url));

    // Build inverted index so even 300+ tabs evaluate in milliseconds without blind O(n^2) scoring
    const candidatePairs = new Set<string>();
    const byToken = new Map<string, number[]>();
    const byScope = new Map<string, number[]>();
    const byDevEntity = new Map<string, number[]>();
    const byNativeGroup = new Map<string, number[]>();
    const byWorkflow = new Map<string, number[]>();
    const idxByChromeTabId = new Map<number, number>();

    eligibleReps.forEach((tab, idx) => {
      if (typeof tab.chromeTabId === 'number') {
        idxByChromeTabId.set(tab.chromeTabId, idx);
      }
      for (const tok of tokenCache[idx]) {
        const list = byToken.get(tok) ?? [];
        list.push(idx);
        byToken.set(tok, list);
      }
      for (const ent of entityCache[idx]) {
        const list = byDevEntity.get(ent) ?? [];
        list.push(idx);
        byDevEntity.set(ent, list);
      }
      const scope = scopeCache[idx];
      if (scope) {
        const list = byScope.get(scope) ?? [];
        list.push(idx);
        byScope.set(scope, list);
      }
      if (typeof tab.nativeGroupId === 'number' && tab.nativeGroupId >= 0) {
        const key = `${tab.windowId}:${tab.nativeGroupId}`;
        const list = byNativeGroup.get(key) ?? [];
        list.push(idx);
        byNativeGroup.set(key, list);
      }
      for (const wf of workflowCache[idx]) {
        if (SPECIALIZED_WORKFLOWS.has(wf)) {
          const list = byWorkflow.get(wf) ?? [];
          list.push(idx);
          byWorkflow.set(wf, list);
        }
      }
    });

    const addBucketPairs = (indices: number[]) => {
      if (indices.length > 30) return; // Skip overly generic ultra-high-frequency tokens
      for (let a = 0; a < indices.length; a++) {
        for (let b = a + 1; b < indices.length; b++) {
          const lo = Math.min(indices[a], indices[b]);
          const hi = Math.max(indices[a], indices[b]);
          candidatePairs.add(`${lo}-${hi}`);
        }
      }
    };

    for (const bucket of byToken.values()) addBucketPairs(bucket);
    for (const bucket of byDevEntity.values()) addBucketPairs(bucket);
    for (const bucket of byScope.values()) addBucketPairs(bucket);
    for (const bucket of byNativeGroup.values()) addBucketPairs(bucket);
    // Connect specialized cross-window workflow buckets cleanly in linear O(N) time
    for (const bucket of byWorkflow.values()) {
      for (let k = 0; k < bucket.length - 1; k++) {
        const lo = Math.min(bucket[k], bucket[k + 1]);
        const hi = Math.max(bucket[k], bucket[k + 1]);
        candidatePairs.add(`${lo}-${hi}`);
      }
    }

    // Also include opener parent-child pairs
    eligibleReps.forEach((tab, idx) => {
      if (typeof tab.openerTabId === 'number') {
        const parentIdx = idxByChromeTabId.get(tab.openerTabId);
        if (parentIdx !== undefined && parentIdx !== idx) {
          const lo = Math.min(idx, parentIdx);
          const hi = Math.max(idx, parentIdx);
          candidatePairs.add(`${lo}-${hi}`);
        }
      }
    });

    const parent = eligibleReps.map((_, idx) => idx);
    const find = (x: number): number => {
      while (parent[x] !== x) {
        parent[x] = parent[parent[x]];
        x = parent[x];
      }
      return x;
    };
    const union = (a: number, b: number) => {
      const ra = find(a);
      const rb = find(b);
      if (ra !== rb) parent[rb] = ra;
    };

    const edgeReasons = new Map<string, PairAffinity>();
    const PAIR_THRESHOLD = 2.6;

    for (const pairKey of candidatePairs) {
      const [iStr, jStr] = pairKey.split('-');
      const i = Number(iStr);
      const j = Number(jStr);
      const affinity = scoreTabPair(
        eligibleReps[i],
        eligibleReps[j],
        tokenCache[i],
        tokenCache[j],
        workflowCache[i],
        workflowCache[j],
        entityCache[i],
        entityCache[j],
        scopeCache[i],
        scopeCache[j]
      );
      if (affinity.score >= PAIR_THRESHOLD) {
        union(i, j);
        edgeReasons.set(pairKey, affinity);
      }
    }

    const components = new Map<number, number[]>();
    for (let i = 0; i < eligibleReps.length; i++) {
      const root = find(i);
      const list = components.get(root) ?? [];
      list.push(i);
      components.set(root, list);
    }

    const unsortedAuto: LiveTab[] = [];

    for (const indices of components.values()) {
      const expandedTabs: LiveTab[] = [];
      for (const idx of indices) {
        const norm = normalizeUrlForComparison(eligibleReps[idx].url);
        expandedTabs.push(...(canonicalToTabs.get(norm) ?? [eligibleReps[idx]]));
      }

      if (indices.length < 2) {
        unsortedAuto.push(...expandedTabs);
        continue;
      }

      const tokenFreq = new Map<string, number>();
      const workflowFreq = new Map<string, number>();
      const entityFreq = new Map<string, number>();
      let edgeCount = 0;
      let totalScore = 0;
      let hasSharedScope = false;
      let hasOpenerLink = false;
      let hasNativeGroup = false;

      const uniqueDomains = new Set(expandedTabs.map((t) => t.domain));

      for (let a = 0; a < indices.length; a++) {
        for (let b = a + 1; b < indices.length; b++) {
          const lo = Math.min(indices[a], indices[b]);
          const hi = Math.max(indices[a], indices[b]);
          const edge = edgeReasons.get(`${lo}-${hi}`);
          if (!edge) continue;
          edgeCount += 1;
          totalScore += edge.score;
          if (edge.sharedScope) hasSharedScope = true;
          if (edge.openerLinked) hasOpenerLink = true;
          if (edge.nativeGroupLinked) hasNativeGroup = true;
          for (const tok of edge.sharedTokens) {
            tokenFreq.set(tok, (tokenFreq.get(tok) ?? 0) + 1);
          }
          for (const wf of edge.sharedWorkflows) {
            workflowFreq.set(wf, (workflowFreq.get(wf) ?? 0) + 1);
          }
          for (const ent of edge.sharedDevEntities) {
            entityFreq.set(ent, (entityFreq.get(ent) ?? 0) + 1);
          }
        }
      }

      const avgEdgeScore = edgeCount > 0 ? totalScore / edgeCount : 0;
      const confidence: GroupConfidence =
        avgEdgeScore >= 3.2 || expandedTabs.length >= 3 || hasNativeGroup || entityFreq.size > 0 ? 'high' : 'medium';

      const topTokens = [...tokenFreq.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([tok]) => tok)
        .slice(0, 3);

      const topWorkflow = [...workflowFreq.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([wf]) => wf)[0];

      const topEntity = [...entityFreq.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([ent]) => ent)[0];

      const signals: string[] = [];
      if (topEntity) {
        signals.push(`Shared entity (${topEntity})`);
      }
      if (topTokens.length > 0) {
        signals.push(`Shared keywords: ${topTokens.map((t) => `"${t}"`).join(', ')}`);
      }
      if (topWorkflow) {
        signals.push(`Topic: ${topWorkflow}`);
      }
      if (hasOpenerLink) {
        signals.push('Opened from related parent tab');
      }
      if (hasNativeGroup) {
        signals.push('Chrome Tab Group');
      }
      if (hasSharedScope) {
        signals.push('Same project URL path');
      }
      if (uniqueDomains.size > 1) {
        signals.push(`Spans ${uniqueDomains.size} domains`);
      }

      const windowSet = new Set(expandedTabs.map((t) => t.windowIndex));
      const windowNote =
        windowSet.size === 1 ? `in Window ${[...windowSet][0]}` : `across ${windowSet.size} windows`;

      const reasonParts: string[] = [];
      if (topTokens.length > 0) {
        reasonParts.push(
          `titles and URLs share ${topTokens
            .slice(0, 2)
            .map((t) => `"${toTitleCase(t)}"`)
            .join(' and ')}`
        );
      }
      if (hasOpenerLink) {
        reasonParts.push('tabs were opened directly from one another');
      }
      if (topWorkflow) {
        reasonParts.push(`they relate to ${topWorkflow}`);
      } else if (hasSharedScope) {
        reasonParts.push('they share the same project path');
      }

      const reason =
        reasonParts.length > 0
          ? `These ${expandedTabs.length} tabs ${windowNote} belong together because ${reasonParts.join(', and ')}.`
          : `These ${expandedTabs.length} tabs ${windowNote} share strong URL and title similarity.`;

      const signature = computeSignature(expandedTabs, topTokens);
      const renamedTitle = corrections.renamedSignatures[signature];
      if (dismissedSigSet.has(signature) && !renamedTitle) {
        unsortedAuto.push(...expandedTabs);
        continue;
      }

      const name =
        renamedTitle || buildSuggestedName(expandedTabs, topTokens, topWorkflow, existingWorkspaces);

      groups.push({
        id: signature,
        signature,
        name,
        reason,
        signals,
        confidence,
        locked: false,
        userModified: Boolean(renamedTitle),
        tabKeys: expandedTabs.map(getTabSelectionKey),
        tabs: expandedTabs,
        score: totalScore
      });
    }

    groups.sort((a, b) => {
      if (a.locked !== b.locked) return a.locked ? -1 : 1;
      if (a.confidence !== b.confidence) return a.confidence === 'high' ? -1 : 1;
      return b.tabs.length - a.tabs.length || b.score - a.score;
    });

    return {
      groups,
      unsortedTabs: [...unsortedForced, ...unsortedAuto],
      restrictedTabs,
      excludedTabs
    };
  } catch {
    // Fail-safe: never drop a tab if classification encounters unexpected input
    return {
      groups: [],
      unsortedTabs: activeTabs,
      restrictedTabs,
      excludedTabs
    };
  }
}

/**
 * Legacy-compatible helper returning AutoGroups mapped to TabGroupSuggestion for quick popup previews.
 */
export function suggestTabGroups(
  allTabs: LiveTab[],
  existingWorkspaces: Workspace[] = [],
  corrections?: GroupCorrections
): TabGroupSuggestion[] {
  const { groups } = classifyLiveTabs(allTabs, existingWorkspaces, corrections);
  return groups.map((g) => ({
    id: g.id,
    suggestedName: g.name,
    reason: g.reason,
    signals: g.signals,
    tabKeys: g.tabKeys,
    tabs: g.tabs,
    score: g.score
  }));
}

// =====================================================================
// Pure Correction Mutators (Persisted in chrome.storage.local)
// =====================================================================

export function applyGroupRename(
  corrections: GroupCorrections,
  group: AutoGroup,
  newName: string
): GroupCorrections {
  const clean = newName.trim();
  if (!clean) return corrections;

  const nextAssignments = { ...corrections.tabAssignments };
  for (const tab of group.tabs) {
    nextAssignments[normalizeUrlForComparison(tab.url)] = clean;
  }

  return {
    ...corrections,
    tabAssignments: nextAssignments,
    renamedSignatures: {
      ...corrections.renamedSignatures,
      [group.signature]: clean
    },
    lockedGroups: corrections.lockedGroups.map((lg) =>
      lg.id === group.id ? { ...lg, name: clean } : lg
    )
  };
}

export function applyToggleGroupLock(
  corrections: GroupCorrections,
  group: AutoGroup
): GroupCorrections {
  if (group.locked) {
    return {
      ...corrections,
      lockedGroups: corrections.lockedGroups.filter((lg) => lg.id !== group.id)
    };
  }

  const snapshotUrls = Array.from(
    new Set(group.tabs.map((t) => normalizeUrlForComparison(t.url)))
  );
  return {
    ...corrections,
    lockedGroups: [
      ...corrections.lockedGroups,
      {
        id: createId(),
        name: group.name,
        tabUrls: snapshotUrls,
        lockedAt: Date.now()
      }
    ]
  };
}

export function applyReassignTab(
  corrections: GroupCorrections,
  tab: LiveTab,
  targetGroupName: string
): GroupCorrections {
  const norm = normalizeUrlForComparison(tab.url);
  const nextAssignments = {
    ...corrections.tabAssignments,
    [norm]: targetGroupName
  };

  // If moving out of a locked group, prune from locked URLs
  const nextLocked = corrections.lockedGroups
    .map((lg) => {
      if (lg.name === targetGroupName) {
        return {
          ...lg,
          tabUrls: Array.from(new Set([...lg.tabUrls, norm]))
        };
      }
      return {
        ...lg,
        tabUrls: lg.tabUrls.filter((u) => u !== norm)
      };
    })
    .filter((lg) => lg.tabUrls.length > 0);

  return {
    ...corrections,
    tabAssignments: nextAssignments,
    lockedGroups: nextLocked
  };
}

export function applyMergeGroups(
  corrections: GroupCorrections,
  sourceGroup: AutoGroup,
  targetGroup: AutoGroup
): GroupCorrections {
  const nextAssignments = { ...corrections.tabAssignments };
  const mergedUrls: string[] = [];

  for (const tab of [...targetGroup.tabs, ...sourceGroup.tabs]) {
    const norm = normalizeUrlForComparison(tab.url);
    nextAssignments[norm] = targetGroup.name;
    mergedUrls.push(norm);
  }

  const remainingLocked = corrections.lockedGroups.filter(
    (lg) => lg.id !== sourceGroup.id && lg.id !== targetGroup.id
  );

  // Lock merged group if either source or target was locked, or keep as explicit assignment
  const nextLocked =
    sourceGroup.locked || targetGroup.locked
      ? [
          ...remainingLocked,
          {
            id: targetGroup.locked ? targetGroup.id : createId(),
            name: targetGroup.name,
            tabUrls: Array.from(new Set(mergedUrls)),
            lockedAt: Date.now()
          }
        ]
      : remainingLocked;

  return {
    ...corrections,
    tabAssignments: nextAssignments,
    lockedGroups: nextLocked
  };
}

export function applySplitGroupToUnsorted(
  corrections: GroupCorrections,
  group: AutoGroup
): GroupCorrections {
  const nextAssignments = { ...corrections.tabAssignments };
  for (const tab of group.tabs) {
    nextAssignments[normalizeUrlForComparison(tab.url)] = UNSORTED_SENTINEL;
  }

  return {
    ...corrections,
    tabAssignments: nextAssignments,
    lockedGroups: corrections.lockedGroups.filter((lg) => lg.id !== group.id)
  };
}

export function applyExcludeTabUrl(
  corrections: GroupCorrections,
  url: string
): GroupCorrections {
  const norm = normalizeUrlForComparison(url);
  return {
    ...corrections,
    excludedTabUrls: Array.from(new Set([...(corrections.excludedTabUrls ?? []), norm]))
  };
}

export function applyRestoreExcludedTabUrl(
  corrections: GroupCorrections,
  url: string
): GroupCorrections {
  const norm = normalizeUrlForComparison(url);
  return {
    ...corrections,
    excludedTabUrls: (corrections.excludedTabUrls ?? []).filter((u) => u !== norm)
  };
}

export function applyDismissGroupSignature(
  corrections: GroupCorrections,
  signature: string
): GroupCorrections {
  return {
    ...corrections,
    dismissedSignatures: Array.from(new Set([...(corrections.dismissedSignatures ?? []), signature]))
  };
}

export function applyRestoreDismissedSignature(
  corrections: GroupCorrections,
  signature: string
): GroupCorrections {
  return {
    ...corrections,
    dismissedSignatures: (corrections.dismissedSignatures ?? []).filter((s) => s !== signature)
  };
}

export function applyBatchAssignTabs(
  corrections: GroupCorrections,
  assignments: Array<{ tab: LiveTab; groupName: string }>
): GroupCorrections {
  const nextAssignments = { ...corrections.tabAssignments };
  for (const item of assignments) {
    const clean = item.groupName.trim();
    if (!clean) continue;
    nextAssignments[normalizeUrlForComparison(item.tab.url)] = clean;
  }
  return {
    ...corrections,
    tabAssignments: nextAssignments
  };
}
