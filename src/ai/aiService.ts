import {
  ActivityEvent,
  AiClaim,
  AiDraftCapture,
  AiReentryBrief,
  AiSettings,
  AutoGroup,
  LiveTab,
  Workspace
} from '../app/types';
import { buildDeterministicCaptureDraft } from '../workspace/workspaceService';
import { extractDomain } from '../utils/url';
import { hasChromeLanguageModelApi, runStructuredAiPrompt } from './aiProvider';
import { buildCaptureContextPacket, buildReentryContextPacket, ReentryContextPacket } from './contextBuilder';
import { filterAuthorizedLiveTabs, sanitizeTitleForAi, sanitizeUrlForAi } from './privacyFilter';
import { validateAiCaptureResponse, validateAiReentryResponse } from './validation';

/**
 * Formats an internal AI source enum into calm, plain-English UI attribution.
 */
export function formatAiSourceLabel(
  providerUsed: AiSettings['provider'] | 'deterministic',
  isFallback = false
): string {
  if (isFallback || providerUsed === 'deterministic' || providerUsed === 'disabled') {
    return 'Built-in smart assistance';
  }
  switch (providerUsed) {
    case 'auto':
    case 'chrome_builtin':
      return 'On-device AI';
    case 'local_ollama':
      return 'Local AI (Ollama)';
    case 'byo_openai':
      return 'OpenAI';
    case 'byo_gemini':
      return 'Google Gemini';
    default:
      return 'Built-in smart assistance';
  }
}

function shouldSkipGenerativeCall(aiSettings: AiSettings): boolean {
  if (aiSettings.provider === 'disabled') return true;
  if (aiSettings.provider === 'auto' && !hasChromeLanguageModelApi()) return true;
  return false;
}

const reentryCache = new Map<string, { brief: AiReentryBrief; cachedAt: number }>();
const CACHE_TTL_MS = 5 * 60 * 1000;

export function clearAiCache(): void {
  reentryCache.clear();
}

export function buildDeterministicReentryBrief(packet: ReentryContextPacket): AiReentryBrief {
  const whereYouStopped = packet.recordedNote
    ? packet.recordedNote
    : `Saved "${packet.workspaceName}" (${packet.sanitizedTabSummaries.length} tab(s), status: ${packet.status}).`;

  const whatChanged: string[] = [];
  for (const ev of packet.evidenceCatalog) {
    if (ev.sourceType === 'checkpoint_diff' || ev.sourceType === 'drift' || ev.sourceType === 'activity') {
      whatChanged.push(`${ev.label}: ${ev.detail}`);
    }
  }
  if (whatChanged.length === 0) {
    whatChanged.push('No live drift or checkpoint changes detected since your last save.');
  }

  const whatsStillPending: string[] = [];
  if (packet.recordedNextStep) {
    whatsStillPending.push(`Next step: ${packet.recordedNextStep}`);
  }
  if (packet.pendingChecklistCount > 0) {
    whatsStillPending.push(`${packet.pendingChecklistCount} unreviewed saved tab(s) remaining`);
  }
  if (whatsStillPending.length === 0) {
    whatsStillPending.push('All saved tabs have been marked reviewed.');
  }

  const alreadyOpenTabs = packet.openTabSummaries.map(
    (t) => `${t.title} (Window ${t.windowIndex})`
  );
  const missingSavedTabs = packet.missingTabSummaries.map((t) => t.title);
  const newlyDetectedRelatedTabs = packet.newRelatedLiveSummaries.map(
    (t) => `${t.title} (Window ${t.windowIndex})`
  );
  const importantNotesAndDecisions = packet.importantNotes.map((n) => `${n.label}: ${n.text}`);

  const firstPendingTab = packet.sanitizedTabSummaries.find((t) => !t.done);
  const suggestedNextAction = packet.recordedNextStep
    ? packet.recordedNextStep
    : packet.openMatchesCount > 0 && packet.driftedNewTabsCount > 0
      ? `Re-assemble the ${packet.openMatchesCount} open tab(s) cleanly and review the ${packet.driftedNewTabsCount} newly matched tab(s).`
      : firstPendingTab
        ? `Resume and start with "${firstPendingTab.title}".`
        : 'Review your saved tabs or update your Next step note.';

  const verifiedFacts: AiClaim[] = packet.evidenceCatalog
    .filter((e) => e.reliability === 'verified')
    .slice(0, 5)
    .map((e) => ({
      text: `${e.label}: ${e.detail}`,
      citedSourceIds: [e.id]
    }));

  const interpretations: AiClaim[] = packet.evidenceCatalog
    .filter((e) => e.reliability === 'inferred')
    .slice(0, 3)
    .map((e) => ({
      text: `${e.label}: ${e.detail}`,
      citedSourceIds: [e.id]
    }));

  const suggestedActions: AiClaim[] = [
    {
      text: suggestedNextAction,
      citedSourceIds: packet.evidenceCatalog.slice(0, 2).map((e) => e.id)
    }
  ];

  return {
    workspaceId: packet.workspaceId,
    generatedAt: Date.now(),
    providerUsed: 'deterministic',
    whereYouStopped,
    whatChanged: whatChanged.slice(0, 5),
    whatsStillPending: whatsStillPending.slice(0, 5),
    alreadyOpenTabs,
    missingSavedTabs,
    newlyDetectedRelatedTabs,
    importantNotesAndDecisions,
    suggestedNextAction,
    verifiedFacts,
    interpretations,
    suggestedActions,
    evidence: packet.evidenceCatalog,
    unavailableNotes: packet.unavailableFields,
    isFallback: true
  };
}

export async function generateReentryBrief(params: {
  workspace: Workspace;
  liveTabs: LiveTab[];
  activityEvents: ActivityEvent[];
  aiSettings: AiSettings;
  excludedDomains: string[];
  excludedTabUrls?: string[];
  forceRefresh?: boolean;
}): Promise<AiReentryBrief> {
  const { workspace, aiSettings, forceRefresh = false } = params;
  const packet = buildReentryContextPacket(params);
  const modelKey = aiSettings.customModel?.trim() || aiSettings.ollamaModel?.trim() || 'default';
  const cacheKey = `${workspace.id}:${workspace.updatedAt}:${packet.latestCheckpointId}:${packet.driftSignature}:${aiSettings.provider}:${modelKey}`;

  if (!forceRefresh) {
    const cached = reentryCache.get(cacheKey);
    if (cached && Date.now() - cached.cachedAt < CACHE_TTL_MS) {
      return cached.brief;
    }
  }

  const deterministic = buildDeterministicReentryBrief(packet);

  if (shouldSkipGenerativeCall(aiSettings)) {
    return deterministic;
  }

  const systemPrompt = [
    'You are the Context Re-entry Brief assistant.',
    'Respond strictly with valid JSON matching keys: whereYouStopped (string), whatChanged (string[]), whatsStillPending (string[]), suggestedNextAction (string), verifiedFacts ({text, citedSourceIds}[]), interpretations ({text, citedSourceIds}[]), suggestedActions ({text, citedSourceIds}[]), citedSourceIds (string[]).',
    'NEVER claim to have read webpage body contents, NEVER invent workspace activity or completion, and NEVER invent source IDs not listed in the packet.',
    'Every item in verifiedFacts MUST cite exact allowedSourceIds from evidenceCatalog, tabs, or live drift summaries.'
  ].join(' ');

  const userPrompt = JSON.stringify({
    workspaceName: sanitizeTitleForAi(packet.workspaceName),
    status: packet.status,
    latestCheckpointLabel: packet.latestCheckpointLabel
      ? sanitizeTitleForAi(packet.latestCheckpointLabel)
      : null,
    evidenceCatalog: packet.evidenceCatalog,
    openTabsNow: packet.openTabSummaries,
    missingSavedTabs: packet.missingTabSummaries,
    newlyDetectedRelatedTabs: packet.newRelatedLiveSummaries,
    importantNotes: packet.importantNotes,
    tabs: packet.sanitizedTabSummaries,
    unavailableFields: packet.unavailableFields
  });

  try {
    const { rawText, providerUsed } = await runStructuredAiPrompt({
      aiSettings,
      systemPrompt,
      userPrompt
    });
    const validated = validateAiReentryResponse({ rawText, packet, providerUsed });
    if (validated) {
      reentryCache.set(cacheKey, { brief: validated, cachedAt: Date.now() });
      return validated;
    }
    return deterministic;
  } catch {
    return deterministic;
  }
}

export async function generateAiCaptureDraft(params: {
  tabs: LiveTab[];
  groups?: AutoGroup[];
  fallbackName: string;
  aiSettings: AiSettings;
  excludedDomains: string[];
  excludedTabUrls?: string[];
}): Promise<AiDraftCapture> {
  const deterministicBase = buildDeterministicCaptureDraft(params.tabs, params.fallbackName);
  const deterministicGroupDescriptions = params.groups
    ?.filter((g) => g.tabs.length > 0)
    .map((g) => ({
      groupName: g.name,
      description: g.reason || `${g.tabs.length} related tabs`
    }));
  const deterministic: AiDraftCapture = {
    ...deterministicBase,
    ...(deterministicGroupDescriptions && deterministicGroupDescriptions.length > 0
      ? { suggestedThreadDescriptions: deterministicGroupDescriptions }
      : {}),
    providerUsed: 'deterministic',
    isFallback: true
  };

  if (shouldSkipGenerativeCall(params.aiSettings) || params.tabs.length === 0) {
    return deterministic;
  }

  const packet = buildCaptureContextPacket(params);
  if (packet.sanitizedTabs.length === 0) {
    return deterministic;
  }

  const systemPrompt = [
    'You draft concise browser Workspace capture notes from sanitized tab titles and URLs.',
    'Respond strictly with JSON keys: suggestedName (string), whereLeftOff (string), nextStep (string), optional suggestedThreadDescriptions ({ groupName: string, description: string }[]).',
    'Never invent information not implied by the tab titles/URLs or group names.'
  ].join(' ');

  try {
    const { rawText, providerUsed } = await runStructuredAiPrompt({
      aiSettings: params.aiSettings,
      systemPrompt,
      userPrompt: JSON.stringify(packet)
    });
    const validated = validateAiCaptureResponse({
      rawText,
      fallbackName: deterministic.suggestedName,
      providerUsed,
      allowedGroupNames: params.groups?.map((g) => g.name)
    });
    if (validated) return validated;
  } catch {
    // Fall back deterministically cleanly
  }

  return deterministic;
}

export interface UnsortedClusterSuggestion {
  id: string;
  name: string;
  reason: string;
  tabs: LiveTab[];
  providerUsed: AiSettings['provider'] | 'deterministic';
  isFallback: boolean;
}

const KNOWN_APP_TOPICS: Array<{ match: RegExp; name: string; reason: string }> = [
  {
    match: /(mail\.google\.com|outlook\.|proton\.me|gmail)/i,
    name: 'Inbox & Messages',
    reason: 'Email and correspondence tabs grouped together'
  },
  {
    match: /(chatgpt\.com|claude\.ai|gemini\.google\.com|perplexity\.ai|poe\.com)/i,
    name: 'AI Research Threads',
    reason: 'AI assistant & research prompt sessions'
  },
  {
    match: /(leetcode\.com|hackerrank\.com|codeforces\.com|geeksforgeeks\.org|neetcode\.io)/i,
    name: 'Coding Practice',
    reason: 'Algorithm problems and coding prep pages'
  },
  {
    match: /(linkedin\.com|naukri\.com|internshala\.com|wellfound\.com|greenhouse\.io|lever\.co|workday)/i,
    name: 'Career & Applications',
    reason: 'Job boards, profiles, and application tabs'
  },
  {
    match: /(docs\.google\.com|drive\.google\.com|notion\.so|figma\.com|canva\.com)/i,
    name: 'Docs & Design Tools',
    reason: 'Collaborative workspace documents and designs'
  },
  {
    match: /(github\.com|gitlab\.com|stackoverflow\.com|npmjs\.com|localhost|127\.0\.0\.1)/i,
    name: 'Dev & Code Links',
    reason: 'Repositories, developer Q&A, and local dev tabs'
  }
];

const GENERIC_PORTAL_HOSTS = new Set([
  'youtube.com',
  'google.com',
  'reddit.com',
  'medium.com',
  'msn.com',
  'bing.com',
  'x.com',
  'twitter.com',
  'wikipedia.org'
]);

export function buildDeterministicUnsortedClusters(tabs: LiveTab[]): UnsortedClusterSuggestion[] {
  const buckets = new Map<string, { reason: string; tabs: LiveTab[] }>();
  const leftoverByDomain = new Map<string, LiveTab[]>();

  for (const tab of tabs) {
    const haystack = `${extractDomain(tab.url)} ${tab.domain} ${tab.title}`;
    const appRule = KNOWN_APP_TOPICS.find((r) => r.match.test(haystack));
    if (appRule) {
      const entry = buckets.get(appRule.name) ?? { reason: appRule.reason, tabs: [] };
      entry.tabs.push(tab);
      buckets.set(appRule.name, entry);
    } else {
      const dom = extractDomain(tab.url).replace(/^www\./, '').toLowerCase();
      if (dom && !GENERIC_PORTAL_HOSTS.has(dom)) {
        const list = leftoverByDomain.get(dom) ?? [];
        list.push(tab);
        leftoverByDomain.set(dom, list);
      }
    }
  }

  for (const [dom, domTabs] of leftoverByDomain.entries()) {
    if (domTabs.length >= 2) {
      const cleanName = `${dom.split('.')[0]?.replace(/^./, (c) => c.toUpperCase()) || dom} Tabs`;
      const entry = buckets.get(cleanName) ?? {
        reason: `${domTabs.length} related pages from ${dom}`,
        tabs: []
      };
      entry.tabs.push(...domTabs);
      buckets.set(cleanName, entry);
    }
  }

  const out: UnsortedClusterSuggestion[] = [];
  let idx = 0;
  for (const [name, data] of buckets.entries()) {
    if (data.tabs.length < 2) continue;
    out.push({
      id: `unsorted-det-${++idx}`,
      name,
      reason: data.reason,
      tabs: data.tabs,
      providerUsed: 'deterministic',
      isFallback: true
    });
  }
  return out;
}

/**
 * Organizes ambiguous Unsorted tabs into reviewable multi-tab clusters on demand.
 * Uses the user's configured AI provider when ready, strictly validates tab indices,
 * and seamlessly falls back to local topic/app detection when AI is off or unavailable.
 */
export async function suggestUnsortedClusters(params: {
  unsortedTabs: LiveTab[];
  aiSettings: AiSettings;
  excludedDomains: string[];
  excludedTabUrls?: string[];
}): Promise<UnsortedClusterSuggestion[]> {
  const authorized = filterAuthorizedLiveTabs(
    params.unsortedTabs,
    params.excludedDomains,
    params.excludedTabUrls
  );
  if (authorized.length < 2) return [];

  const deterministic = buildDeterministicUnsortedClusters(authorized);
  if (shouldSkipGenerativeCall(params.aiSettings)) {
    return deterministic;
  }

  const indexedPayload = authorized.slice(0, 45).map((tab, index) => ({
    index,
    ...(typeof tab.chromeTabId === 'number' ? { tabId: tab.chromeTabId } : {}),
    title: sanitizeTitleForAi(tab.title),
    url: sanitizeUrlForAi(tab.url)
  }));

  const tabByChromeId = new Map<number, { index: number; tab: LiveTab }>();
  authorized.slice(0, 45).forEach((t, idx) => {
    if (typeof t.chromeTabId === 'number') {
      tabByChromeId.set(t.chromeTabId, { index: idx, tab: t });
    }
  });

  const systemPrompt = [
    'Organize the user\'s unsorted browser tabs into 2 to 6 meaningful project/intent groups.',
    'Respond strictly with valid JSON: { "clusters": [{ "name": string, "reason": string, "tabIndices": number[], "tabIds"?: number[] }] }.',
    'Only include clear multi-tab groups (>=2 tabs per cluster). Leave genuinely unrelated one-offs out.',
    'NEVER invent tabIndices or tabIds outside the input list or assign the same tab twice.'
  ].join(' ');

  try {
    const { rawText, providerUsed } = await runStructuredAiPrompt({
      aiSettings: params.aiSettings,
      systemPrompt,
      userPrompt: JSON.stringify({ tabs: indexedPayload }),
      timeoutMs: 9000
    });

    const trimmed = rawText.trim();
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const jsonText = fenced ? fenced[1].trim() : trimmed;
    const parsed = JSON.parse(jsonText) as {
      clusters?: Array<{ name?: unknown; reason?: unknown; tabIndices?: unknown; tabIds?: unknown }>;
    };

    if (!Array.isArray(parsed?.clusters)) return deterministic;

    const usedIndices = new Set<number>();
    const validated: UnsortedClusterSuggestion[] = [];
    for (let i = 0; i < parsed.clusters.length; i++) {
      const c = parsed.clusters[i];
      if (typeof c?.name !== 'string' || !c.name.trim()) continue;
      const clusterTabs: LiveTab[] = [];

      if (Array.isArray(c.tabIds) && c.tabIds.length > 0) {
        for (const rawTabId of c.tabIds) {
          if (typeof rawTabId === 'number' && Number.isInteger(rawTabId)) {
            const matched = tabByChromeId.get(rawTabId);
            if (matched && !usedIndices.has(matched.index)) {
              usedIndices.add(matched.index);
              clusterTabs.push(matched.tab);
            }
          }
        }
      } else if (Array.isArray(c.tabIndices)) {
        for (const rawIdx of c.tabIndices) {
          if (
            typeof rawIdx === 'number' &&
            Number.isInteger(rawIdx) &&
            rawIdx >= 0 &&
            rawIdx < authorized.length &&
            !usedIndices.has(rawIdx)
          ) {
            usedIndices.add(rawIdx);
            clusterTabs.push(authorized[rawIdx]);
          }
        }
      } else {
        continue;
      }

      if (clusterTabs.length < 2) continue;
      validated.push({
        id: `unsorted-ai-${i}`,
        name: c.name.trim().slice(0, 48),
        reason:
          typeof c.reason === 'string' && c.reason.trim()
            ? c.reason.trim().slice(0, 140)
            : `Suggested by ${providerUsed.replace(/_/g, ' ')}`,
        tabs: clusterTabs,
        providerUsed,
        isFallback: false
      });
    }

    return validated.length > 0 ? validated : deterministic;
  } catch {
    return deterministic;
  }
}
