import {
  AiClaim,
  AiDraftCapture,
  AiEvidenceItem,
  AiProviderMode,
  AiReentryBrief
} from '../app/types';
import { ReentryContextPacket } from './contextBuilder';

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    const parsed = JSON.parse(candidate);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      try {
        const sliced = JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
        return sliced && typeof sliced === 'object' && !Array.isArray(sliced)
          ? (sliced as Record<string, unknown>)
          : null;
      } catch {
        return null;
      }
    }
    return null;
  }
}

function cleanStringArray(val: unknown, maxItems = 5): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .filter((v): v is string => typeof v === 'string' && Boolean(v.trim()))
    .map((v) => v.trim().slice(0, 240))
    .slice(0, maxItems);
}

const UNVERIFIED_COMPLETION_REGEX = /\b(all tabs (?:completed|finished|done)|task (?:is )?(?:completed|finished))\b/i;

function isUnsupportedText(text: string, packet: ReentryContextPacket): boolean {
  if (packet.pendingChecklistCount > 0 && UNVERIFIED_COMPLETION_REGEX.test(text)) {
    return true;
  }
  return false;
}

function parseValidatedClaims(
  raw: unknown,
  packet: ReentryContextPacket,
  requireStrictCitation: boolean
): AiClaim[] {
  if (!Array.isArray(raw)) return [];
  const out: AiClaim[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const text = typeof obj.text === 'string' ? obj.text.trim().slice(0, 240) : '';
    if (!text || isUnsupportedText(text, packet)) continue;
    const rawCited = cleanStringArray(obj.citedSourceIds, 6);
    const validCited = rawCited.filter((id) => packet.allowedSourceIds.has(id));
    if (requireStrictCitation && validCited.length === 0) {
      continue;
    }
    out.push({ text, citedSourceIds: validCited });
  }
  return out.slice(0, 6);
}

/**
 * Strictly validates an AI Re-entry Brief response against authorized evidence IDs.
 * Rejects fabricated source references, unverified completion claims, and malformed outputs cleanly.
 */
export function validateAiReentryResponse(params: {
  rawText: string;
  packet: ReentryContextPacket;
  providerUsed: AiProviderMode;
}): AiReentryBrief | null {
  const obj = extractJsonObject(params.rawText);
  if (!obj) return null;

  const { packet } = params;

  const rawWhere =
    typeof obj.whereYouStopped === 'string' && obj.whereYouStopped.trim()
      ? obj.whereYouStopped.trim().slice(0, 320)
      : '';
  const whereYouStopped =
    rawWhere && !isUnsupportedText(rawWhere, packet)
      ? rawWhere
      : packet.recordedNote || 'No prior "Where I left off" note was recorded.';

  const whatChanged = cleanStringArray(obj.whatChanged, 5).filter(
    (line) => !isUnsupportedText(line, packet)
  );
  const whatsStillPending = cleanStringArray(obj.whatsStillPending, 5).filter(
    (line) => !isUnsupportedText(line, packet)
  );
  const rawSuggested =
    typeof obj.suggestedNextAction === 'string' && obj.suggestedNextAction.trim()
      ? obj.suggestedNextAction.trim().slice(0, 240)
      : '';
  const suggestedNextAction =
    rawSuggested && !isUnsupportedText(rawSuggested, packet)
      ? rawSuggested
      : packet.recordedNextStep || 'Review the open saved tabs and confirm your next milestone.';

  const verifiedFacts = parseValidatedClaims(obj.verifiedFacts, packet, true);
  const interpretations = parseValidatedClaims(obj.interpretations, packet, false);
  const suggestedActions = parseValidatedClaims(obj.suggestedActions, packet, false);

  const allCitedIds = new Set<string>(cleanStringArray(obj.citedSourceIds, 12));
  for (const c of [...verifiedFacts, ...interpretations, ...suggestedActions]) {
    for (const id of c.citedSourceIds) allCitedIds.add(id);
  }

  const catalogById = new Map(packet.evidenceCatalog.map((e) => [e.id, e]));
  const evidence: AiEvidenceItem[] = [];

  for (const id of allCitedIds) {
    if (!packet.allowedSourceIds.has(id)) {
      continue; // Strictly reject unknown/hallucinated source IDs
    }
    const existing = catalogById.get(id);
    if (existing) {
      evidence.push(existing);
    } else if (id.startsWith('tab:')) {
      const tabMatch = packet.sanitizedTabSummaries.find((t) => t.sourceId === id);
      if (tabMatch) {
        evidence.push({
          id,
          sourceType: 'tab',
          label: `Saved tab: ${tabMatch.title}`,
          detail: tabMatch.sanitizedUrl,
          reliability: 'verified'
        });
      }
    } else if (id.startsWith('drift:live:')) {
      const driftMatch = packet.newRelatedLiveSummaries.find((t) => t.sourceId === id);
      if (driftMatch) {
        evidence.push({
          id,
          sourceType: 'drift',
          label: `Live related tab (W${driftMatch.windowIndex})`,
          detail: driftMatch.title,
          reliability: 'inferred'
        });
      }
    }
  }

  if (evidence.length === 0) {
    evidence.push(...packet.evidenceCatalog.slice(0, 5));
  }

  const alreadyOpenTabs =
    packet.openTabSummaries.length > 0
      ? packet.openTabSummaries.map((t) => `${t.title} (Window ${t.windowIndex})`)
      : [];
  const missingSavedTabs =
    packet.missingTabSummaries.length > 0
      ? packet.missingTabSummaries.map((t) => t.title)
      : [];
  const newlyDetectedRelatedTabs =
    packet.newRelatedLiveSummaries.length > 0
      ? packet.newRelatedLiveSummaries.map((t) => `${t.title} (Window ${t.windowIndex})`)
      : [];
  const importantNotesAndDecisions = packet.importantNotes.map((n) => `${n.label}: ${n.text}`);

  return {
    workspaceId: packet.workspaceId,
    generatedAt: Date.now(),
    providerUsed: params.providerUsed,
    whereYouStopped,
    whatChanged:
      whatChanged.length > 0
        ? whatChanged
        : packet.evidenceCatalog
            .filter((e) => e.sourceType === 'checkpoint_diff' || e.sourceType === 'drift')
            .map((e) => `${e.label}: ${e.detail}`),
    whatsStillPending:
      whatsStillPending.length > 0
        ? whatsStillPending
        : [
            ...(packet.recordedNextStep ? [packet.recordedNextStep] : []),
            ...(packet.pendingChecklistCount > 0
              ? [`${packet.pendingChecklistCount} unchecked tab(s) remaining`]
              : [])
          ],
    alreadyOpenTabs,
    missingSavedTabs,
    newlyDetectedRelatedTabs,
    importantNotesAndDecisions,
    suggestedNextAction,
    verifiedFacts:
      verifiedFacts.length > 0
        ? verifiedFacts
        : packet.evidenceCatalog
            .filter((e) => e.reliability === 'verified')
            .slice(0, 4)
            .map((e) => ({ text: `${e.label}: ${e.detail}`, citedSourceIds: [e.id] })),
    interpretations,
    suggestedActions:
      suggestedActions.length > 0
        ? suggestedActions
        : [{ text: suggestedNextAction, citedSourceIds: evidence.slice(0, 2).map((e) => e.id) }],
    evidence,
    unavailableNotes: packet.unavailableFields,
    isFallback: false
  };
}

export function validateAiCaptureResponse(params: {
  rawText: string;
  fallbackName: string;
  providerUsed: AiProviderMode;
  allowedGroupNames?: string[];
}): AiDraftCapture | null {
  const obj = extractJsonObject(params.rawText);
  if (!obj) return null;

  const suggestedName =
    typeof obj.suggestedName === 'string' && obj.suggestedName.trim()
      ? obj.suggestedName.trim().slice(0, 72)
      : params.fallbackName || 'Saved Workspace';
  const whereLeftOff =
    typeof obj.whereLeftOff === 'string' ? obj.whereLeftOff.trim().slice(0, 260) : '';
  const nextStep =
    typeof obj.nextStep === 'string' ? obj.nextStep.trim().slice(0, 200) : '';

  if (!whereLeftOff && !nextStep) return null;

  let suggestedThreadDescriptions: Array<{ groupName: string; description: string }> | undefined;
  if (Array.isArray(obj.suggestedThreadDescriptions) && params.allowedGroupNames?.length) {
    const allowedSet = new Set(params.allowedGroupNames.map((n) => n.toLowerCase()));
    const parsedDesc: Array<{ groupName: string; description: string }> = [];
    for (const item of obj.suggestedThreadDescriptions) {
      if (!item || typeof item !== 'object') continue;
      const entry = item as Record<string, unknown>;
      const gName = typeof entry.groupName === 'string' ? entry.groupName.trim() : '';
      const desc = typeof entry.description === 'string' ? entry.description.trim().slice(0, 140) : '';
      if (gName && desc && allowedSet.has(gName.toLowerCase())) {
        parsedDesc.push({ groupName: gName, description: desc });
      }
    }
    if (parsedDesc.length > 0) {
      suggestedThreadDescriptions = parsedDesc;
    }
  }

  return {
    suggestedName,
    whereLeftOff,
    nextStep,
    ...(suggestedThreadDescriptions ? { suggestedThreadDescriptions } : {}),
    providerUsed: params.providerUsed,
    isFallback: false
  };
}
