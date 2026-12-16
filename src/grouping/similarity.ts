import {
  AutoGroup,
  GroupConfidence,
  GroupCorrections,
  GroupingResult,
  LiveTab,
  TabGroupSuggestion,
  UnsortedMatchSuggestion,
  Workspace
} from '../app/types';
import { createId } from '../utils/id';
import { normalizeUrlForComparison } from '../utils/url';
import {
  extractTabFeatures,
  isSpecializedSupportingWorkflow,
  TabFeatures
} from './identifiers';

export const UNSORTED_SENTINEL = '__UNSORTED__';
const PAIR_THRESHOLD = 2.65;
const HYSTERESIS_SWITCH_MARGIN = 1.2;

export function getTabSelectionKey(tab: Pick<LiveTab, 'windowId' | 'position' | 'url' | 'chromeTabId'>): string {
  return typeof tab.chromeTabId === 'number'
    ? `tab:${tab.chromeTabId}`
    : `${tab.windowId}:${tab.position}:${tab.url}`;
}

function toTitleCase(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

interface WorkspaceMatchIndex {
  byWorkspaceId: Map<string, { name: string; entities: Set<string>; titleTokens: Set<string> }>;
}

function buildWorkspaceMatchIndex(workspaces: Workspace[]): WorkspaceMatchIndex {
  const byWorkspaceId = new Map<string, { name: string; entities: Set<string>; titleTokens: Set<string> }>();
  for (const ws of workspaces) {
    if (ws.deletedAt || ws.status === 'archived') continue;
    const entities = new Set<string>();
    const titleTokens = new Set<string>();
    for (const w of `${ws.name} ${ws.contextNote}`.toLowerCase().split(/[^a-z0-9]+/)) {
      if (w.length >= 4) titleTokens.add(w);
    }
    for (const st of ws.tabs) {
      const f = extractTabFeatures({
        windowId: 0,
        windowIndex: 0,
        isFocusedWindow: false,
        title: st.title,
        url: st.url,
        domain: '',
        position: st.position,
        pinned: st.pinned,
        active: false,
        isDuplicate: false,
        duplicateOfCount: 1,
        isInternal: false,
        isRestricted: false
      });
      for (const ek of f.identifierKeys) {
        entities.add(ek);
      }
    }
    byWorkspaceId.set(ws.id, { name: ws.name, entities, titleTokens });
  }
  return { byWorkspaceId };
}

function findMatchingWorkspaces(
  features: TabFeatures,
  wsIndex: WorkspaceMatchIndex
): string[] {
  const matches: string[] = [];
  for (const [wsId, info] of wsIndex.byWorkspaceId.entries()) {
    let entityHits = 0;
    for (const ek of features.identifierKeys) {
      if (info.entities.has(ek)) entityHits++;
    }
    let tokenHits = 0;
    for (const tok of features.tokens) {
      if (info.titleTokens.has(tok)) tokenHits++;
    }
    if (entityHits >= 1 || tokenHits >= 2) {
      matches.push(wsId);
    }
  }
  return matches;
}

export interface PairAffinity {
  score: number;
  hasConflict: boolean;
  conflictReason?: string;
  sharedTokens: string[];
  sharedGenericTokens: string[];
  sharedWorkflows: string[];
  sharedIdentifiers: string[];
  sharedRepoDisplayNames: string[];
  sharedTicketDisplayNames: string[];
  sharedStrongIdentifier: boolean;
  sharedScope: boolean;
  sharedDomainFamily: boolean;
  openerLinked: boolean;
  nativeGroupLinked: boolean;
  sharedWorkspaceLink: boolean;
  temporalSupported: boolean;
  adjacencySupported: boolean;
  signalCategories: number;
}

function scoreTabPair(
  a: LiveTab,
  b: LiveTab,
  fa: TabFeatures,
  fb: TabFeatures,
  wsA: string[],
  wsB: string[],
  isCohesiveNativeGroup = true
): PairAffinity {
  const sharedTokens: string[] = [];
  for (const t of fa.tokens) {
    if (fb.tokens.has(t)) sharedTokens.push(t);
  }
  const sharedGenericTokens: string[] = [];
  for (const gt of fa.genericTokens) {
    if (fb.genericTokens.has(gt)) sharedGenericTokens.push(gt);
  }

  const sharedWorkflows = fa.workflows.filter((w) => fb.workflows.includes(w));
  const sharedIdObjects = fa.identifiers.filter((id) => fb.identifierKeys.has(id.key));
  const sharedIdentifiers = sharedIdObjects.map((id) => id.label);
  const sharedRepoDisplayNames = sharedIdObjects
    .filter((id) => id.kind === 'github_repo' && id.displayName)
    .map((id) => id.displayName as string);
  const sharedTicketDisplayNames = sharedIdObjects
    .filter((id) => id.kind === 'ticket' && id.displayName)
    .map((id) => id.displayName as string);

  const sharedTicket = fa.identifiers.some(
    (id) => id.kind === 'ticket' && fb.identifierKeys.has(id.key)
  );
  const sharedGithubItem = fa.identifiers.some(
    (id) => id.kind === 'github_item' && fb.identifierKeys.has(id.key)
  );
  const sharedRepo = fa.identifiers.some(
    (id) => id.kind === 'github_repo' && fb.identifierKeys.has(id.key)
  );
  const sharedDocOrDesign = fa.identifiers.some(
    (id) =>
      (id.kind === 'gdoc' || id.kind === 'figma' || id.kind === 'notion') &&
      fb.identifierKeys.has(id.key)
  );
  const sharedDocProject = fa.identifiers.some(
    (id) => id.kind === 'doc_project' && fb.identifierKeys.has(id.key)
  );
  const sharedLocalhost = fa.identifiers.some(
    (id) => id.kind === 'localhost' && fb.identifierKeys.has(id.key)
  );

  const sameWindow = a.windowId === b.windowId;
  const adjacent = sameWindow && Math.abs(a.position - b.position) <= 2;

  const openerLinked = Boolean(
    (typeof a.chromeTabId === 'number' && b.openerTabId === a.chromeTabId) ||
    (typeof b.chromeTabId === 'number' && a.openerTabId === b.chromeTabId)
  );

  const rawNativeSame = Boolean(
    typeof a.nativeGroupId === 'number' &&
    a.nativeGroupId >= 0 &&
    a.nativeGroupId === b.nativeGroupId &&
    sameWindow
  );
  // Only treat small/focused Chrome Tab Groups as cohesive grouping anchors;
  // oversized mixed Chrome groups (e.g., 10+ multi-domain tabs) act as weak hints only.
  const nativeGroupLinked = rawNativeSame && isCohesiveNativeGroup;

  const sharedScope = Boolean(fa.pathScope && fb.pathScope && fa.pathScope === fb.pathScope);
  const sharedDomainFamily = Boolean(
    !fa.isGenericPortal &&
    !fb.isGenericPortal &&
    fa.registrableDomain &&
    fa.registrableDomain !== 'localhost' &&
    fa.registrableDomain !== '127.0.0.1' &&
    fa.registrableDomain === fb.registrableDomain
  );

  const sharedWorkspaceLink = wsA.some((id) => wsB.includes(id));

  // Conflict detection: separate distinct projects/docs living on the same generic portal
  let hasConflict = false;
  let conflictReason: string | undefined;

  const reposA = fa.identifiers.filter((i) => i.conflictScope === 'repo').map((i) => i.key);
  const reposB = fb.identifiers.filter((i) => i.conflictScope === 'repo').map((i) => i.key);
  if (
    reposA.length > 0 &&
    reposB.length > 0 &&
    !reposA.some((r) => reposB.includes(r)) &&
    !sharedTicket &&
    !openerLinked &&
    !nativeGroupLinked
  ) {
    hasConflict = true;
    conflictReason = 'Different source repositories';
  }

  const scopedDocsA = fa.identifiers.filter(
    (i) =>
      i.conflictScope === 'gdoc' ||
      i.conflictScope === 'figma' ||
      i.conflictScope === 'notion' ||
      i.conflictScope === 'ai_chat'
  );
  const scopedDocsB = fb.identifiers.filter(
    (i) =>
      i.conflictScope === 'gdoc' ||
      i.conflictScope === 'figma' ||
      i.conflictScope === 'notion' ||
      i.conflictScope === 'ai_chat'
  );
  if (
    !hasConflict &&
    scopedDocsA.length > 0 &&
    scopedDocsB.length > 0 &&
    !scopedDocsA.some((da) => scopedDocsB.some((db) => da.key === db.key)) &&
    !sharedTicket &&
    !openerLinked &&
    !nativeGroupLinked &&
    sharedTokens.length < 2
  ) {
    hasConflict = true;
    conflictReason = 'Distinct documents, designs, or conversation threads';
  }

  const docProjA = fa.identifiers.filter((i) => i.kind === 'doc_project').map((i) => i.key);
  const docProjB = fb.identifiers.filter((i) => i.kind === 'doc_project').map((i) => i.key);
  if (
    !hasConflict &&
    docProjA.length > 0 &&
    docProjB.length > 0 &&
    !docProjA.some((d) => docProjB.includes(d)) &&
    !sharedTicket &&
    !openerLinked &&
    sharedTokens.length < 2
  ) {
    hasConflict = true;
    conflictReason = 'Distinct documentation projects';
  }

  if (!hasConflict && fa.isSearchEngine && fb.isSearchEngine && sharedTokens.length < 2) {
    hasConflict = true;
    conflictReason = 'Unrelated web searches';
  }

  if (
    !hasConflict &&
    fa.isMailPage &&
    fb.isMailPage &&
    !sharedTicket &&
    !sharedRepo &&
    sharedTokens.length < 2
  ) {
    hasConflict = true;
    conflictReason = 'Unrelated email threads';
  }

  if (hasConflict) {
    return {
      score: -4.0,
      hasConflict: true,
      conflictReason,
      sharedTokens,
      sharedGenericTokens,
      sharedWorkflows,
      sharedIdentifiers,
      sharedRepoDisplayNames,
      sharedTicketDisplayNames,
      sharedStrongIdentifier: false,
      sharedScope: false,
      sharedDomainFamily: false,
      openerLinked,
      nativeGroupLinked,
      sharedWorkspaceLink,
      temporalSupported: false,
      adjacencySupported: false,
      signalCategories: 0
    };
  }

  // Independent weighted signal summation
  let score = 0;
  let signalCategories = 0;

  const sharedStrongIdentifier = Boolean(
    sharedTicket || sharedGithubItem || sharedRepo || sharedDocOrDesign || sharedDocProject
  );

  if (sharedTicket) {
    score += 5.2;
    signalCategories++;
  } else if (sharedGithubItem) {
    score += 5.0;
    signalCategories++;
  } else if (sharedRepo) {
    score += 4.0;
    signalCategories++;
  } else if (sharedDocOrDesign) {
    score += 4.8;
    signalCategories++;
  } else if (sharedDocProject) {
    score += 3.0;
    signalCategories++;
  } else if (sharedLocalhost) {
    score += sharedTokens.length >= 1 ? 3.5 : 1.6;
    if (sharedTokens.length >= 1) signalCategories++;
  }

  // Cross-domain local dev <-> PR / ticket / Figma / docs link via matching project token
  const aLocalOrPreview = fa.identifiers.some((i) => i.kind === 'localhost' || i.kind === 'preview');
  const bLocalOrPreview = fb.identifiers.some((i) => i.kind === 'localhost' || i.kind === 'preview');
  const aDevArtifact = fa.identifiers.some(
    (i) => i.kind === 'github_repo' || i.kind === 'ticket' || i.kind === 'figma' || i.kind === 'doc_project'
  );
  const bDevArtifact = fb.identifiers.some(
    (i) => i.kind === 'github_repo' || i.kind === 'ticket' || i.kind === 'figma' || i.kind === 'doc_project'
  );
  if (((aLocalOrPreview && bDevArtifact) || (bLocalOrPreview && aDevArtifact)) && sharedTokens.length >= 1) {
    score += 1.8;
    signalCategories++;
  }

  // High-discriminative specific keyword overlap + low-weight generic topic corroboration
  if (sharedTokens.length >= 3) {
    score += 4.6 + Math.min(1.6, (sharedTokens.length - 3) * 0.5);
    signalCategories++;
  } else if (sharedTokens.length === 2) {
    score += 3.5;
    signalCategories++;
  } else if (sharedTokens.length === 1) {
    score += 1.35;
  }

  if (sharedGenericTokens.length > 0) {
    // Never allow generic nouns ("context", "project", "development") to carry grouping alone
    score += Math.min(0.9, sharedGenericTokens.length * 0.35);
  }

  if (sharedScope) {
    score += 2.2;
    signalCategories++;
  } else if (sharedDomainFamily) {
    score += 1.7;
    if (sharedTokens.length >= 1) signalCategories++;
  }

  const hasSemanticSupport =
    sharedStrongIdentifier ||
    sharedTokens.length >= 1 ||
    sharedScope ||
    sharedDomainFamily ||
    nativeGroupLinked ||
    sharedWorkspaceLink;

  if (openerLinked && hasSemanticSupport) {
    score += 1.9;
    signalCategories++;
  }

  if (nativeGroupLinked) {
    score += 4.0;
    signalCategories++;
  } else if (rawNativeSame && hasSemanticSupport) {
    score += 0.8;
  }

  if (sharedWorkspaceLink) {
    score += 1.4;
    signalCategories++;
  }

  // Coding practice sites sharing 'leetcode' / platform practice activity
  const isCodingPracticePair =
    sharedWorkflows.includes('coding practice & DSA') &&
    (sharedTokens.includes('leetcode') || sharedTokens.includes('hackerrank') || sharedTokens.includes('codeforces'));
  if (isCodingPracticePair) {
    score += 1.25;
  } else if (sharedWorkflows.some(isSpecializedSupportingWorkflow) && (sharedTokens.length >= 1 || sharedStrongIdentifier || openerLinked)) {
    score += 0.9;
  } else if (sharedWorkflows.length > 0 && sharedTokens.length >= 1) {
    score += 0.6;
  }

  // Adjacency & Temporal proximity act strictly as weak corroboration
  let adjacencySupported = false;
  if (adjacent && hasSemanticSupport) {
    score += 0.4;
    adjacencySupported = true;
  }

  let temporalSupported = false;
  if (hasSemanticSupport) {
    const openedClose =
      typeof a.firstSeenAt === 'number' &&
      typeof b.firstSeenAt === 'number' &&
      Math.abs(a.firstSeenAt - b.firstSeenAt) <= 180_000;
    const activatedClose =
      typeof a.lastActivatedAt === 'number' &&
      typeof b.lastActivatedAt === 'number' &&
      Math.abs(a.lastActivatedAt - b.lastActivatedAt) <= 120_000;
    if (openedClose || activatedClose) {
      score += 0.5;
      temporalSupported = true;
    }
  }

  return {
    score,
    hasConflict: false,
    sharedTokens,
    sharedGenericTokens,
    sharedWorkflows,
    sharedIdentifiers,
    sharedRepoDisplayNames,
    sharedTicketDisplayNames,
    sharedStrongIdentifier,
    sharedScope,
    sharedDomainFamily,
    openerLinked,
    nativeGroupLinked,
    sharedWorkspaceLink,
    temporalSupported,
    adjacencySupported,
    signalCategories
  };
}

const DISALLOWED_GROUP_NAME_WORDS = new Set([
  'chatgpt', 'bing', 'gmail', 'outlook', 'google', 'window', 'general', 'mixed', 'other', 'untitled', 'tab', 'tabs'
]);

function isLowQualityName(candidate: string): boolean {
  const words = candidate.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  if (words.length === 0) return true;
  return words.every((w) => DISALLOWED_GROUP_NAME_WORDS.has(w) || /^\d+$/.test(w));
}

function formatRepoProjectTitle(rawRepo: string): string {
  // Preserve PascalCase/CamelCase if already capitalized ("Context" -> "Context"), else Title Case hyphen parts
  if (/^[A-Z]/.test(rawRepo)) {
    return rawRepo.replace(/[-_]+/g, ' ');
  }
  return rawRepo
    .split(/[-_]+/)
    .filter(Boolean)
    .map(toTitleCase)
    .join(' ');
}

function buildSuggestedName(
  tabs: LiveTab[],
  topTokens: string[],
  topRepoNames: string[],
  topTicketNames: string[],
  topWorkflow: string | undefined,
  existingWorkspaces: Workspace[],
  hasCohesiveNativeTitle: boolean
): string {
  // 1. Respect cohesive small Chrome native Tab Group names when meaningful
  if (hasCohesiveNativeTitle) {
    const nativeTitle = tabs.find((t) => t.nativeGroupTitle)?.nativeGroupTitle?.trim();
    if (nativeTitle && !isLowQualityName(nativeTitle)) {
      return nativeTitle;
    }
  }

  // 2. Active ticket/issue identity (e.g., "ENG-412 · OAuth Refresh")
  const ticketCode = topTicketNames[0];
  if (ticketCode) {
    const suffix = topTokens
      .filter((tok) => !ticketCode.toLowerCase().includes(tok))
      .slice(0, 2)
      .map(toTitleCase)
      .join(' ');
    return suffix ? `${ticketCode} · ${suffix}` : `${ticketCode} Task`;
  }

  // 3. Repository / software project identity (e.g., "Context Development", "Payments · OAuth")
  const repoDisplay = topRepoNames[0];
  if (repoDisplay) {
    const repoTitle = formatRepoProjectTitle(repoDisplay);
    const repoWordsLower = new Set(repoTitle.toLowerCase().split(/\s+/));
    const subtopicTokens = topTokens.filter((tok) => !repoWordsLower.has(tok) && !DISALLOWED_GROUP_NAME_WORDS.has(tok));
    const hasMixedDevArtifacts = tabs.some((t) => {
      const dom = t.domain.toLowerCase();
      return dom === 'github.com' || dom === 'gitlab.com' || dom.endsWith('.github.io') || dom.includes('mail.google.com') || t.url.includes('/docs');
    });
    if (subtopicTokens.length > 0 && tabs.length <= 3 && !hasMixedDevArtifacts) {
      return `${repoTitle} · ${toTitleCase(subtopicTokens[0])}`;
    }
    return `${repoTitle} Development`;
  }

  // 4. Activity-grounded workflow identities
  if (topWorkflow === 'coding practice & DSA') {
    const leetcodeCount = tabs.filter((t) => t.domain.includes('leetcode')).length;
    return leetcodeCount >= 2 ? 'LeetCode Practice' : 'Coding Practice';
  }

  const workspaceMatch = existingWorkspaces.find((ws) => {
    const wsWords = new Set(ws.name.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3));
    return topTokens.some((tok) => wsWords.has(tok));
  });

  if (topWorkflow === 'career & recruiting') {
    const companyTok = topTokens.find((t) => !DISALLOWED_GROUP_NAME_WORDS.has(t));
    return companyTok ? `${toTitleCase(companyTok)} Job Research` : 'Job Application Research';
  }

  if (topWorkflow === 'travel & trip planning') {
    const destTok = topTokens.find((t) => !DISALLOWED_GROUP_NAME_WORDS.has(t));
    return destTok ? `${toTitleCase(destTok)} Trip Plan` : 'Travel Planning';
  }

  // 5. Frontend / documentation + dev workflow synthesis
  const cleanSpecific = topTokens.filter((t) => !DISALLOWED_GROUP_NAME_WORDS.has(t));
  if (topWorkflow === 'technical docs & debugging' && cleanSpecific.length >= 1) {
    const primary = toTitleCase(cleanSpecific[0]);
    if (cleanSpecific.length >= 2 && cleanSpecific[0] !== 'css') {
      return `${primary} ${toTitleCase(cleanSpecific[1])}`;
    }
    return `${primary} Development`;
  }

  // 6. Specific topic keywords
  if (cleanSpecific.length >= 2) {
    return `${toTitleCase(cleanSpecific[0])} ${toTitleCase(cleanSpecific[1])}`;
  }
  if (cleanSpecific.length === 1) {
    return `${toTitleCase(cleanSpecific[0])} Research`;
  }

  // 7. Existing saved workspace match if topics aligned via saved entity/workspace affinity
  if (workspaceMatch) {
    return workspaceMatch.name;
  }

  if (topWorkflow) {
    return toTitleCase(topWorkflow);
  }

  // Neutral honest fallback — never concatenate site domains or "Browser Session"
  return 'Related Tabs';
}

function computeSignature(tabs: LiveTab[], topTokens: string[], topIdentifiers: string[]): string {
  const sortedIds = [...topIdentifiers].sort();
  if (sortedIds.length > 0) {
    return `ent:${sortedIds[0].toLowerCase().replace(/[^a-z0-9#/-]+/g, '_')}`;
  }
  if (topTokens.length > 0) {
    return `tok:${[...topTokens].sort().join('|')}`;
  }
  const domains = Array.from(new Set(tabs.map((t) => t.domain))).sort();
  return `dom:${domains.join('|')}`;
}

function overlapFraction(urlsA: string[], urlsB: string[]): number {
  const setA = new Set(urlsA);
  const setB = new Set(urlsB);
  if (setA.size === 0 || setB.size === 0) return 0;
  let inter = 0;
  for (const u of setA) {
    if (setB.has(u)) inter++;
  }
  const unionSize = setA.size + setB.size - inter;
  return unionSize > 0 ? inter / unionSize : 0;
}

/**
 * Full confidence-aware, relationship-aware classification of live browser tabs into:
 * - User-locked / user-assigned / automatically clustered topic groups (`AutoGroup[]`)
 * - Ambiguous, auth, incomplete-metadata, or standalone tabs (`unsortedTabs`) + helpful possible matches (`suggestedMatches`)
 * - Restricted internal pages (`restrictedTabs`)
 * - User-excluded tabs/domains (`excludedTabs`)
 *
 * Guarantees that a failed classification never drops any tab and respects hysteresis over incremental updates.
 */
export function classifyLiveTabs(
  allTabs: LiveTab[],
  existingWorkspaces: Workspace[] = [],
  corrections: GroupCorrections = {
    tabAssignments: {},
    renamedSignatures: {},
    lockedGroups: [],
    excludedTabUrls: [],
    dismissedSignatures: [],
    dismissedTabSets: []
  },
  previousResult?: GroupingResult
): GroupingResult {
  const excludedUrlSet = new Set(
    (corrections.excludedTabUrls ?? []).map(normalizeUrlForComparison)
  );
  const dismissedSigSet = new Set(corrections.dismissedSignatures ?? []);
  const dismissedSets = corrections.dismissedTabSets ?? [];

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

    // Map previous auto group assignment per tabKey/url for assignment hysteresis
    const prevGroupByTabKey = new Map<string, AutoGroup>();
    const prevGroupByUrl = new Map<string, AutoGroup>();
    if (previousResult) {
      for (const pg of previousResult.groups) {
        for (const pt of pg.tabs) {
          prevGroupByTabKey.set(getTabSelectionKey(pt), pg);
          prevGroupByUrl.set(normalizeUrlForComparison(pt.url), pg);
        }
      }
    }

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
          signals: ['Locked by you', `${matchedTabs.length} active tab(s)`],
          confidence: 'high',
          cohesion: 1,
          locked: true,
          userModified: true,
          isConfirmed: true,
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
        reason: `Confirmed by your manual assignment and preserved across restarts.`,
        signals: ['Confirmed manually'],
        confidence: 'high',
        cohesion: 1,
        locked: false,
        userModified: true,
        isConfirmed: true,
        tabKeys: assignedTabs.map(getTabSelectionKey),
        tabs: assignedTabs,
        score: 9
      });
    }

    // 3. Deduplicate canonical URLs for clustering while isolating auth/incomplete-meta tabs
    const canonicalToTabs = new Map<string, LiveTab[]>();
    const eligibleReps: LiveTab[] = [];
    const unsortedAuto: LiveTab[] = [];
    const heldIncompleteByPrevGroup = new Map<string, LiveTab[]>();

    for (const tab of remainingForAuto) {
      const feat = extractTabFeatures(tab);
      const prevGroup =
        prevGroupByTabKey.get(getTabSelectionKey(tab)) ??
        prevGroupByUrl.get(feat.canonicalUrl);

      if (feat.isIncompleteMeta) {
        // Keep a momentarily loading tab in its prior auto-group if not navigated away to a blank page permanently
        if (prevGroup && !prevGroup.locked && tab.url !== 'about:blank') {
          const list = heldIncompleteByPrevGroup.get(prevGroup.id) ?? [];
          list.push(tab);
          heldIncompleteByPrevGroup.set(prevGroup.id, list);
        } else {
          unsortedAuto.push(tab);
        }
        continue;
      }

      if (feat.isAuthPage) {
        unsortedAuto.push(tab);
        continue;
      }

      const list = canonicalToTabs.get(feat.canonicalUrl);
      if (list) {
        list.push(tab);
      } else {
        canonicalToTabs.set(feat.canonicalUrl, [tab]);
        eligibleReps.push(tab);
      }
    }

    // 4. Cached Feature Extraction & Inverted Index Candidate Generation
    const featCache = eligibleReps.map((t) => extractTabFeatures(t));
    const wsIndex = buildWorkspaceMatchIndex(existingWorkspaces);
    const wsCache = featCache.map((f) => findMatchingWorkspaces(f, wsIndex));

    const candidatePairs = new Set<string>();
    const byToken = new Map<string, number[]>();
    const byEntity = new Map<string, number[]>();
    const byRegDomain = new Map<string, number[]>();
    const byScope = new Map<string, number[]>();
    const byNativeGroup = new Map<string, number[]>();
    const byWorkspace = new Map<string, number[]>();
    const idxByChromeTabId = new Map<number, number>();

    eligibleReps.forEach((tab, idx) => {
      const feat = featCache[idx];
      if (typeof tab.chromeTabId === 'number') {
        idxByChromeTabId.set(tab.chromeTabId, idx);
      }
      for (const tok of feat.tokens) {
        const list = byToken.get(tok) ?? [];
        list.push(idx);
        byToken.set(tok, list);
      }
      for (const ek of feat.identifierKeys) {
        const list = byEntity.get(ek) ?? [];
        list.push(idx);
        byEntity.set(ek, list);
      }
      if (!feat.isGenericPortal && feat.registrableDomain && feat.registrableDomain !== 'localhost') {
        const list = byRegDomain.get(feat.registrableDomain) ?? [];
        list.push(idx);
        byRegDomain.set(feat.registrableDomain, list);
      }
      if (feat.pathScope) {
        const list = byScope.get(feat.pathScope) ?? [];
        list.push(idx);
        byScope.set(feat.pathScope, list);
      }
      if (typeof tab.nativeGroupId === 'number' && tab.nativeGroupId >= 0) {
        const key = `${tab.windowId}:${tab.nativeGroupId}`;
        const list = byNativeGroup.get(key) ?? [];
        list.push(idx);
        byNativeGroup.set(key, list);
      }
      for (const wsId of wsCache[idx]) {
        const list = byWorkspace.get(wsId) ?? [];
        list.push(idx);
        byWorkspace.set(wsId, list);
      }
    });

    const addBucketPairs = (indices: number[]) => {
      if (indices.length > 35) return;
      for (let a = 0; a < indices.length; a++) {
        for (let b = a + 1; b < indices.length; b++) {
          const lo = Math.min(indices[a], indices[b]);
          const hi = Math.max(indices[a], indices[b]);
          candidatePairs.add(`${lo}-${hi}`);
        }
      }
    };

    for (const bucket of byToken.values()) addBucketPairs(bucket);
    for (const bucket of byEntity.values()) addBucketPairs(bucket);
    for (const bucket of byRegDomain.values()) addBucketPairs(bucket);
    for (const bucket of byScope.values()) addBucketPairs(bucket);
    for (const bucket of byNativeGroup.values()) addBucketPairs(bucket);
    for (const bucket of byWorkspace.values()) addBucketPairs(bucket);

    // Include opener parent-child links directly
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

    // Identify cohesive vs oversized/mixed Chrome native Tab Groups before candidate generation
    const cohesiveNativeKeys = new Set<string>();
    for (const [nativeKey, indices] of byNativeGroup.entries()) {
      const domainCount = new Set(indices.map((idx) => featCache[idx].registrableDomain)).size;
      if (indices.length <= 5 && domainCount <= 3) {
        cohesiveNativeKeys.add(nativeKey);
      }
    }

    // 5. Pairwise Affinity Scoring (Positive Edges & Conflict Map)
    const pairKeyOf = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);
    const edgeScores = new Map<string, PairAffinity>();
    const positiveEdges: Array<{ i: number; j: number; affinity: PairAffinity }> = [];

    for (const pairKey of candidatePairs) {
      const [iStr, jStr] = pairKey.split('-');
      const i = Number(iStr);
      const j = Number(jStr);
      const ta = eligibleReps[i];
      const tb = eligibleReps[j];
      const isCohesive =
        typeof ta.nativeGroupId === 'number' &&
        ta.nativeGroupId >= 0 &&
        ta.nativeGroupId === tb.nativeGroupId &&
        ta.windowId === tb.windowId
          ? cohesiveNativeKeys.has(`${ta.windowId}:${ta.nativeGroupId}`)
          : false;
      const affinity = scoreTabPair(
        ta,
        tb,
        featCache[i],
        featCache[j],
        wsCache[i],
        wsCache[j],
        isCohesive
      );
      edgeScores.set(pairKey, affinity);
      if (!affinity.hasConflict && affinity.score >= PAIR_THRESHOLD) {
        positiveEdges.push({ i, j, affinity });
      }
    }

    // Sort strongest relationships first for deterministic relationship-aware clustering
    positiveEdges.sort(
      (a, b) =>
        b.affinity.score - a.affinity.score ||
        Number(b.affinity.sharedStrongIdentifier) - Number(a.affinity.sharedStrongIdentifier)
    );

    // 6. Relationship-Aware Bounded Clustering (Prevents Naive Transitive Bridges)
    const clusterOf = new Array<number>(eligibleReps.length).fill(-1);
    const clusters = new Map<number, number[]>();
    let nextClusterId = 0;

    const getEdge = (u: number, v: number): PairAffinity | undefined =>
      edgeScores.get(pairKeyOf(u, v));

    const hasClusterConflict = (membersA: number[], membersB: number[]): boolean => {
      for (const a of membersA) {
        for (const b of membersB) {
          const edge = getEdge(a, b);
          if (edge?.hasConflict) return true;
        }
      }
      return false;
    };

    const canNodeJoinCluster = (nodeIdx: number, members: number[], edgeScore: number): boolean => {
      if (hasClusterConflict([nodeIdx], members)) return false;

      let connected = 0;
      let sharedStrongWithCluster = false;
      for (const m of members) {
        const edge = getEdge(nodeIdx, m);
        if (edge && !edge.hasConflict && edge.score >= 2.2) {
          connected++;
          if (edge.sharedStrongIdentifier || edge.nativeGroupLinked) {
            sharedStrongWithCluster = true;
          }
        }
      }

      if (members.length === 1) return true;
      if (sharedStrongWithCluster) return true;
      if (connected >= Math.ceil(members.length * 0.5)) return true;
      // Only allow single-link growth when score is overwhelmingly strong (e.g., ticket or PR series)
      return edgeScore >= 4.2 && connected >= 1;
    };

    const canMergeClusters = (membersA: number[], membersB: number[]): boolean => {
      if (hasClusterConflict(membersA, membersB)) return false;
      let strongCross = false;
      let validCrossCount = 0;
      const maxCross = membersA.length * membersB.length;
      for (const a of membersA) {
        for (const b of membersB) {
          const edge = getEdge(a, b);
          if (edge && !edge.hasConflict && edge.score >= 2.2) {
            validCrossCount++;
            if (edge.sharedStrongIdentifier || edge.nativeGroupLinked) {
              strongCross = true;
            }
          }
        }
      }
      if (strongCross && validCrossCount >= 1) return true;
      return maxCross > 0 && validCrossCount / maxCross >= 0.5;
    };

    for (const { i, j, affinity } of positiveEdges) {
      const ci = clusterOf[i];
      const cj = clusterOf[j];

      if (ci === -1 && cj === -1) {
        const cid = nextClusterId++;
        clusterOf[i] = cid;
        clusterOf[j] = cid;
        clusters.set(cid, [i, j]);
      } else if (ci !== -1 && cj === -1) {
        const members = clusters.get(ci)!;
        if (canNodeJoinCluster(j, members, affinity.score)) {
          clusterOf[j] = ci;
          members.push(j);
        }
      } else if (ci === -1 && cj !== -1) {
        const members = clusters.get(cj)!;
        if (canNodeJoinCluster(i, members, affinity.score)) {
          clusterOf[i] = cj;
          members.push(i);
        }
      } else if (ci !== cj) {
        const membersA = clusters.get(ci)!;
        const membersB = clusters.get(cj)!;
        if (canMergeClusters(membersA, membersB)) {
          for (const node of membersB) {
            clusterOf[node] = ci;
            membersA.push(node);
          }
          clusters.delete(cj);
        }
      }
    }

    // 7. Assignment Hysteresis vs. Previous Classification Snapshot
    if (previousResult && clusters.size > 0) {
      const prevGroupsEligible = previousResult.groups.filter((g) => !g.locked && !g.userModified);
      // Match current clusters to previous groups to keep existing cluster affinities measurable
      const clusterByPrevId = new Map<string, number>();
      for (const [cid, members] of clusters.entries()) {
        const memberUrls = members.map((m) => featCache[m].canonicalUrl);
        let bestPrev: AutoGroup | null = null;
        let bestOverlap = 0;
        for (const pg of prevGroupsEligible) {
          const prevUrls = pg.tabs.map((t) => normalizeUrlForComparison(t.url));
          const jac = overlapFraction(memberUrls, prevUrls);
          if (jac >= 0.5 && jac > bestOverlap) {
            bestOverlap = jac;
            bestPrev = pg;
          }
        }
        if (bestPrev && !clusterByPrevId.has(bestPrev.id)) {
          clusterByPrevId.set(bestPrev.id, cid);
        }
      }

      for (let idx = 0; idx < eligibleReps.length; idx++) {
        const curCid = clusterOf[idx];
        if (curCid === -1) continue;
        const prevPg =
          prevGroupByTabKey.get(getTabSelectionKey(eligibleReps[idx])) ??
          prevGroupByUrl.get(featCache[idx].canonicalUrl);
        if (!prevPg || prevPg.locked || prevPg.userModified) continue;
        const retainedCid = clusterByPrevId.get(prevPg.id);
        if (retainedCid === undefined || retainedCid === curCid) continue;

        const curMembers = clusters.get(curCid);
        const retainedMembers = clusters.get(retainedCid);
        if (!curMembers || !retainedMembers) continue;
        if (hasClusterConflict([idx], retainedMembers)) continue;

        const avgTo = (members: number[]) => {
          let sum = 0;
          let cnt = 0;
          for (const m of members) {
            if (m === idx) continue;
            const e = getEdge(idx, m);
            if (e && !e.hasConflict && e.score > 0) {
              sum += e.score;
              cnt++;
            }
          }
          return cnt > 0 ? sum / cnt : 0;
        };

        const curAffinity = avgTo(curMembers);
        const prevAffinity = avgTo(retainedMembers);
        if (prevAffinity >= 2.2 && curAffinity - prevAffinity < HYSTERESIS_SWITCH_MARGIN) {
          clusterOf[idx] = retainedCid;
          clusters.set(
            curCid,
            curMembers.filter((m) => m !== idx)
          );
          retainedMembers.push(idx);
        }
      }
    }

    // Track claimed reps (all clustered reps)
    const usedIds = new Set<string>(groups.map((g) => g.id));
    const singleIndices: number[] = [];
    for (let i = 0; i < eligibleReps.length; i++) {
      if (clusterOf[i] === -1) {
        singleIndices.push(i);
      }
    }

    const builtAutoGroups: AutoGroup[] = [];

    for (const members of clusters.values()) {
      if (members.length < 2) {
        for (const idx of members) singleIndices.push(idx);
        continue;
      }

      const expandedTabs: LiveTab[] = [];
      for (const idx of members) {
        expandedTabs.push(...(canonicalToTabs.get(featCache[idx].canonicalUrl) ?? [eligibleReps[idx]]));
      }

      const tokenFreq = new Map<string, number>();
      const workflowFreq = new Map<string, number>();
      const identifierFreq = new Map<string, number>();
      const repoNameFreq = new Map<string, number>();
      const ticketNameFreq = new Map<string, number>();
      let positiveEdgeCount = 0;
      let totalScore = 0;
      let maxSignalCategories = 0;
      let hasStrongIdentifier = false;
      let hasSharedScope = false;
      let hasSharedDomainFamily = false;
      let hasOpenerLink = false;
      let hasNativeGroup = false;
      let hasWorkspaceLink = false;
      let hasTemporal = false;
      let hasAdjacency = false;

      const maxPossibleEdges = (members.length * (members.length - 1)) / 2;

      for (let a = 0; a < members.length; a++) {
        for (let b = a + 1; b < members.length; b++) {
          const edge = getEdge(members[a], members[b]);
          if (!edge || edge.hasConflict || edge.score < 2.2) continue;
          positiveEdgeCount++;
          totalScore += edge.score;
          maxSignalCategories = Math.max(maxSignalCategories, edge.signalCategories);
          if (edge.sharedStrongIdentifier) hasStrongIdentifier = true;
          if (edge.sharedScope) hasSharedScope = true;
          if (edge.sharedDomainFamily) hasSharedDomainFamily = true;
          if (edge.openerLinked) hasOpenerLink = true;
          if (edge.nativeGroupLinked) hasNativeGroup = true;
          if (edge.sharedWorkspaceLink) hasWorkspaceLink = true;
          if (edge.temporalSupported) hasTemporal = true;
          if (edge.adjacencySupported) hasAdjacency = true;

          for (const tok of edge.sharedTokens) {
            tokenFreq.set(tok, (tokenFreq.get(tok) ?? 0) + 1);
          }
          for (const wf of edge.sharedWorkflows) {
            workflowFreq.set(wf, (workflowFreq.get(wf) ?? 0) + 1);
          }
          for (const idLabel of edge.sharedIdentifiers) {
            identifierFreq.set(idLabel, (identifierFreq.get(idLabel) ?? 0) + 1);
          }
          for (const rName of edge.sharedRepoDisplayNames) {
            repoNameFreq.set(rName, (repoNameFreq.get(rName) ?? 0) + 1);
          }
          for (const tName of edge.sharedTicketDisplayNames) {
            ticketNameFreq.set(tName, (ticketNameFreq.get(tName) ?? 0) + 1);
          }
        }
      }

      const cohesion = maxPossibleEdges > 0 ? positiveEdgeCount / maxPossibleEdges : 0;
      const avgEdgeScore = positiveEdgeCount > 0 ? totalScore / positiveEdgeCount : 0;

      // Calibrated confidence heuristic (never claims High on weak multi-tab chains)
      const confidence: GroupConfidence =
        (hasStrongIdentifier || hasNativeGroup || maxSignalCategories >= 2) &&
        avgEdgeScore >= 3.3 &&
        cohesion >= 0.5
          ? 'high'
          : 'medium';

      const topTokens = [...tokenFreq.entries()]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .map(([tok]) => tok)
        .slice(0, 3);

      const topIdentifiers = [...identifierFreq.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([label]) => label);

      const topRepoNames = [...repoNameFreq.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([r]) => r);

      const topTicketNames = [...ticketNameFreq.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([t]) => t);

      const topWorkflow = [...workflowFreq.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([wf]) => wf)[0];

      const memberUrls = expandedTabs.map((t) => normalizeUrlForComparison(t.url));
      const signature = computeSignature(expandedTabs, topTokens, topIdentifiers);

      // Preserve stable ID across slight membership updates via previousResult overlap
      let stableId = signature;
      if (previousResult) {
        const matchedPrev = previousResult.groups.find(
          (pg) =>
            !pg.locked &&
            !pg.userModified &&
            !usedIds.has(pg.id) &&
            overlapFraction(
              memberUrls,
              pg.tabs.map((t) => normalizeUrlForComparison(t.url))
            ) >= 0.5
        );
        if (matchedPrev) {
          stableId = matchedPrev.id;
        }
      }
      if (usedIds.has(stableId)) {
        stableId = `${signature}:${groups.length + builtAutoGroups.length + 1}`;
      }
      usedIds.add(stableId);

      // Attach any transiently incomplete-metadata tabs previously anchored here
      const heldExtras = heldIncompleteByPrevGroup.get(stableId) ?? [];
      if (heldExtras.length > 0) {
        expandedTabs.push(...heldExtras);
        heldIncompleteByPrevGroup.delete(stableId);
      }

      const renamedTitle = corrections.renamedSignatures[signature];
      const matchesDismissedSet = dismissedSets.some((dSet) => overlapFraction(memberUrls, dSet) >= 0.7);
      if ((dismissedSigSet.has(signature) || matchesDismissedSet) && !renamedTitle) {
        unsortedAuto.push(...expandedTabs);
        continue;
      }

      const uniqueDomains = new Set(expandedTabs.map((t) => t.domain));
      const signals: string[] = [];
      for (const idLabel of topIdentifiers.slice(0, 2)) {
        signals.push(idLabel);
      }
      if (topTokens.length > 0) {
        signals.push(`Keywords: ${topTokens.map((t) => `"${t}"`).join(', ')}`);
      }
      if (hasNativeGroup) signals.push('Chrome Tab Group');
      if (hasOpenerLink) signals.push('Opened from related parent tab');
      if (hasSharedScope || hasSharedDomainFamily) signals.push('Related project URL path');
      if (hasWorkspaceLink) signals.push('Matches saved workspace');
      if (topWorkflow) signals.push(`Topic: ${topWorkflow}`);
      if (hasTemporal) signals.push('Co-active window timing');
      if (hasAdjacency) signals.push('Adjacent tabs');
      if (uniqueDomains.size > 1) signals.push(`Spans ${uniqueDomains.size} domains`);

      const windowSet = new Set(expandedTabs.map((t) => t.windowIndex));
      const windowNote =
        windowSet.size === 1 ? `in Window ${[...windowSet][0]}` : `across ${windowSet.size} windows`;

      const reasonParts: string[] = [];
      if (topIdentifiers.length > 0) {
        reasonParts.push(`they share ${topIdentifiers[0].toLowerCase()}`);
      }
      if (topTokens.length > 0) {
        reasonParts.push(
          `titles and paths share ${topTokens
            .slice(0, 2)
            .map((t) => `"${toTitleCase(t)}"`)
            .join(' and ')}`
        );
      }
      if (hasOpenerLink) reasonParts.push('tabs were opened directly from one another');
      if (hasWorkspaceLink) reasonParts.push('context matches an active saved workspace');
      if (hasSharedScope) reasonParts.push('they share the same project path');

      const reason =
        reasonParts.length > 0
          ? `These ${expandedTabs.length} tabs ${windowNote} belong together because ${reasonParts.slice(0, 3).join(', and ')}.`
          : `These ${expandedTabs.length} tabs ${windowNote} share strong metadata and browsing context similarity.`;

      const name =
        renamedTitle ||
        buildSuggestedName(
          expandedTabs,
          topTokens,
          topRepoNames,
          topTicketNames,
          topWorkflow,
          existingWorkspaces,
          hasNativeGroup
        );

      builtAutoGroups.push({
        id: stableId,
        signature,
        name,
        reason,
        signals,
        confidence,
        cohesion: Number(cohesion.toFixed(2)),
        locked: false,
        userModified: Boolean(renamedTitle),
        isConfirmed: Boolean(renamedTitle),
        tabKeys: expandedTabs.map(getTabSelectionKey),
        tabs: expandedTabs,
        score: Number(totalScore.toFixed(2))
      });
    }

    // Reconstruct a prior group cleanly if one of its 2 members transiently entered incomplete metadata during navigation
    const remainingSingleIndices: number[] = [];
    const claimedByHeldRebuild = new Set<number>();

    if (previousResult && heldIncompleteByPrevGroup.size > 0) {
      const prevById = new Map(previousResult.groups.map((g) => [g.id, g]));
      for (const [prevId, extras] of [...heldIncompleteByPrevGroup.entries()]) {
        const prevPg = prevById.get(prevId);
        if (!prevPg || usedIds.has(prevId)) continue;

        const matchingSingles = singleIndices.filter((idx) => {
          if (claimedByHeldRebuild.has(idx)) return false;
          const pg =
            prevGroupByTabKey.get(getTabSelectionKey(eligibleReps[idx])) ??
            prevGroupByUrl.get(featCache[idx].canonicalUrl);
          return pg?.id === prevId;
        });

        if (matchingSingles.length > 0) {
          const rebuiltTabs: LiveTab[] = [];
          for (const idx of matchingSingles) {
            claimedByHeldRebuild.add(idx);
            rebuiltTabs.push(...(canonicalToTabs.get(featCache[idx].canonicalUrl) ?? [eligibleReps[idx]]));
          }
          rebuiltTabs.push(...extras);
          usedIds.add(prevId);
          heldIncompleteByPrevGroup.delete(prevId);

          builtAutoGroups.push({
            ...prevPg,
            confidence: prevPg.confidence === 'high' ? 'medium' : prevPg.confidence,
            reason: `${prevPg.reason} Preserved while a tab is reloading metadata.`,
            tabKeys: rebuiltTabs.map(getTabSelectionKey),
            tabs: rebuiltTabs
          });
        }
      }
    }

    for (const idx of singleIndices) {
      if (!claimedByHeldRebuild.has(idx)) {
        remainingSingleIndices.push(idx);
      }
    }

    // Any leftover held incomplete tabs not claimed return cleanly to Unsorted
    for (const extras of heldIncompleteByPrevGroup.values()) {
      unsortedAuto.push(...extras);
    }

    // Remaining singletons go to Unsorted, and emit gentle "Possible match" hints if adjacent/moderate score exists
    const allGroups = [...groups, ...builtAutoGroups];
    const repByKey = new Map<string, number>();
    eligibleReps.forEach((rep, idx) => repByKey.set(getTabSelectionKey(rep), idx));

    const suggestedMatches: UnsortedMatchSuggestion[] = [];
    for (const idx of remainingSingleIndices) {
      const repTab = eligibleReps[idx];
      const expanded = canonicalToTabs.get(featCache[idx].canonicalUrl) ?? [repTab];
      unsortedAuto.push(...expanded);

      let bestTarget: AutoGroup | null = null;
      let bestScore = 0;
      let bestReason = '';

      for (const ag of builtAutoGroups) {
        const memberIndices = ag.tabs
          .map((t) => repByKey.get(getTabSelectionKey(t)))
          .filter((v): v is number => v !== undefined);
        if (memberIndices.length === 0) continue;
        if (hasClusterConflict([idx], memberIndices)) continue;

        let maxS = 0;
        let topEdge: PairAffinity | undefined;
        for (const m of memberIndices) {
          const e = getEdge(idx, m);
          if (e && !e.hasConflict && e.score > maxS) {
            maxS = e.score;
            topEdge = e;
          }
        }
        if (maxS >= 1.9 && maxS > bestScore && topEdge) {
          bestScore = maxS;
          bestTarget = ag;
          bestReason =
            topEdge.sharedIdentifiers[0] ||
            (topEdge.sharedTokens.length > 0
              ? `Shares keyword "${topEdge.sharedTokens[0]}"`
              : topEdge.openerLinked
                ? 'Opened from related tab'
                : 'Related browsing context');
        }
      }

      if (bestTarget) {
        suggestedMatches.push({
          tabKey: getTabSelectionKey(repTab),
          tabUrl: repTab.url,
          tabTitle: repTab.title,
          targetGroupId: bestTarget.id,
          targetGroupName: bestTarget.name,
          reason: bestReason,
          score: Number(bestScore.toFixed(2))
        });
      }
    }

    allGroups.sort((a, b) => {
      if (a.locked !== b.locked) return a.locked ? -1 : 1;
      if (a.confidence !== b.confidence) return a.confidence === 'high' ? -1 : 1;
      return b.tabs.length - a.tabs.length || b.score - a.score;
    });

    return {
      groups: allGroups,
      unsortedTabs: [...unsortedForced, ...unsortedAuto],
      restrictedTabs,
      excludedTabs,
      suggestedMatches
    };
  } catch {
    return {
      groups: [],
      unsortedTabs: activeTabs,
      restrictedTabs,
      excludedTabs,
      suggestedMatches: []
    };
  }
}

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
  signature: string,
  tabs: LiveTab[] = []
): GroupCorrections {
  const urlFingerprint = Array.from(new Set(tabs.map((t) => normalizeUrlForComparison(t.url))));
  const existingSets = corrections.dismissedTabSets ?? [];
  return {
    ...corrections,
    dismissedSignatures: Array.from(new Set([...(corrections.dismissedSignatures ?? []), signature])),
    dismissedTabSets: urlFingerprint.length > 0 ? [...existingSets, urlFingerprint] : existingSets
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
