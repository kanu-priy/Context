import {
  ActivityEvent,
  AiDraftCapture,
  AiReentryBrief,
  AiSettings,
  LiveTab,
  Workspace
} from '../app/types';
import { buildDeterministicCaptureDraft } from '../workspace/workspaceService';
import { runStructuredAiPrompt } from './aiProvider';
import { buildCaptureContextPacket, buildReentryContextPacket, ReentryContextPacket } from './contextBuilder';
import { validateAiCaptureResponse, validateAiReentryResponse } from './validation';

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

  const firstPendingTab = packet.sanitizedTabSummaries.find((t) => !t.done);
  const suggestedNextAction = packet.recordedNextStep
    ? packet.recordedNextStep
    : packet.openMatchesCount > 0 && packet.driftedNewTabsCount > 0
      ? `Re-assemble the ${packet.openMatchesCount} open tab(s) cleanly and review the ${packet.driftedNewTabsCount} newly matched tab(s).`
      : firstPendingTab
        ? `Resume and start with "${firstPendingTab.title}".`
        : 'Review your saved tabs or update your Next step note.';

  return {
    workspaceId: packet.workspaceId,
    generatedAt: Date.now(),
    providerUsed: 'deterministic',
    whereYouStopped,
    whatChanged: whatChanged.slice(0, 5),
    whatsStillPending: whatsStillPending.slice(0, 5),
    suggestedNextAction,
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
  const cacheKey = `${workspace.id}:${workspace.updatedAt}:${aiSettings.provider}:${params.liveTabs.length}`;

  if (!forceRefresh) {
    const cached = reentryCache.get(cacheKey);
    if (cached && Date.now() - cached.cachedAt < CACHE_TTL_MS) {
      return cached.brief;
    }
  }

  const packet = buildReentryContextPacket(params);
  const deterministic = buildDeterministicReentryBrief(packet);

  if (aiSettings.provider === 'disabled') {
    return deterministic;
  }

  const systemPrompt = [
    'You are the Context Re-entry Brief assistant.',
    'Respond strictly with valid JSON matching keys: whereYouStopped (string), whatChanged (string[]), whatsStillPending (string[]), suggestedNextAction (string), citedSourceIds (string[]).',
    'NEVER invent webpage contents, user actions, or IDs not present in the packet.',
    'Only cite exact source IDs from the evidence catalog or tab list.'
  ].join(' ');

  const userPrompt = JSON.stringify({
    workspaceName: packet.workspaceName,
    status: packet.status,
    evidenceCatalog: packet.evidenceCatalog,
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
  fallbackName: string;
  aiSettings: AiSettings;
  excludedDomains: string[];
  excludedTabUrls?: string[];
}): Promise<AiDraftCapture> {
  const deterministic = buildDeterministicCaptureDraft(params.tabs, params.fallbackName);
  if (params.aiSettings.provider === 'disabled' || params.tabs.length === 0) {
    return {
      ...deterministic,
      providerUsed: 'deterministic',
      isFallback: true
    };
  }

  const packet = buildCaptureContextPacket(params);
  if (packet.sanitizedTabs.length === 0) {
    return {
      ...deterministic,
      providerUsed: 'deterministic',
      isFallback: true
    };
  }

  const systemPrompt = [
    'You draft concise browser Workspace capture notes from sanitized tab titles and URLs.',
    'Respond strictly with JSON keys: suggestedName (string), whereLeftOff (string), nextStep (string).',
    'Never invent information not implied by the tab titles/URLs.'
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
      providerUsed
    });
    if (validated) return validated;
  } catch {
    // Fall back deterministically cleanly
  }

  return {
    ...deterministic,
    providerUsed: 'deterministic',
    isFallback: true
  };
}
