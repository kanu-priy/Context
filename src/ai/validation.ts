import { AiDraftCapture, AiEvidenceItem, AiProviderMode, AiReentryBrief } from '../app/types';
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

/**
 * Strictly validates an AI Re-entry Brief response against authorized evidence IDs.
 * Rejects fabricated source references cleanly.
 */
export function validateAiReentryResponse(params: {
  rawText: string;
  packet: ReentryContextPacket;
  providerUsed: AiProviderMode;
}): AiReentryBrief | null {
  const obj = extractJsonObject(params.rawText);
  if (!obj) return null;

  const whereYouStopped =
    typeof obj.whereYouStopped === 'string' && obj.whereYouStopped.trim()
      ? obj.whereYouStopped.trim().slice(0, 320)
      : params.packet.recordedNote || 'No prior "Where I left off" note was recorded.';

  const whatChanged = cleanStringArray(obj.whatChanged, 5);
  const whatsStillPending = cleanStringArray(obj.whatsStillPending, 5);
  const suggestedNextAction =
    typeof obj.suggestedNextAction === 'string' && obj.suggestedNextAction.trim()
      ? obj.suggestedNextAction.trim().slice(0, 240)
      : params.packet.recordedNextStep || 'Review the open saved tabs and confirm your next milestone.';

  const citedIds = cleanStringArray(obj.citedSourceIds, 10);
  const catalogById = new Map(params.packet.evidenceCatalog.map((e) => [e.id, e]));
  const evidence: AiEvidenceItem[] = [];

  for (const id of citedIds) {
    if (!params.packet.allowedSourceIds.has(id)) {
      continue; // Reject unknown/hallucinated source IDs strictly
    }
    const existing = catalogById.get(id);
    if (existing) {
      evidence.push(existing);
    } else if (id.startsWith('tab:')) {
      const tabMatch = params.packet.sanitizedTabSummaries.find((t) => t.sourceId === id);
      if (tabMatch) {
        evidence.push({
          id,
          sourceType: 'tab',
          label: `Saved tab: ${tabMatch.title}`,
          detail: tabMatch.sanitizedUrl,
          reliability: 'verified'
        });
      }
    }
  }

  // Always include core verified evidence if AI omitted citation array
  if (evidence.length === 0) {
    evidence.push(...params.packet.evidenceCatalog.slice(0, 4));
  }

  return {
    workspaceId: params.packet.workspaceId,
    generatedAt: Date.now(),
    providerUsed: params.providerUsed,
    whereYouStopped,
    whatChanged:
      whatChanged.length > 0
        ? whatChanged
        : params.packet.evidenceCatalog
            .filter((e) => e.sourceType === 'checkpoint_diff' || e.sourceType === 'drift')
            .map((e) => `${e.label}: ${e.detail}`),
    whatsStillPending:
      whatsStillPending.length > 0
        ? whatsStillPending
        : [
            ...(params.packet.recordedNextStep ? [params.packet.recordedNextStep] : []),
            ...(params.packet.pendingChecklistCount > 0
              ? [`${params.packet.pendingChecklistCount} unchecked tab(s) remaining`]
              : [])
          ],
    suggestedNextAction,
    evidence,
    unavailableNotes: params.packet.unavailableFields,
    isFallback: false
  };
}

export function validateAiCaptureResponse(params: {
  rawText: string;
  fallbackName: string;
  providerUsed: AiProviderMode;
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

  return {
    suggestedName,
    whereLeftOff,
    nextStep,
    providerUsed: params.providerUsed,
    isFallback: false
  };
}
