import {
  ActivityEvent,
  AiEvidenceItem,
  LiveTab,
  Workspace
} from '../app/types';
import { computeCheckpointDiff } from '../workspace/checkpointDiff';
import { computeWorkspaceDrift, extractDevEntityKeys } from '../workspace/driftDetector';
import { filterAuthorizedLiveTabs, sanitizeUrlForAi } from './privacyFilter';

export interface ReentryContextPacket {
  workspaceId: string;
  workspaceName: string;
  status: string;
  recordedNote: string;
  recordedNextStep: string;
  evidenceCatalog: AiEvidenceItem[];
  allowedSourceIds: Set<string>;
  unavailableFields: string[];
  sanitizedTabSummaries: Array<{
    sourceId: string;
    title: string;
    sanitizedUrl: string;
    done: boolean;
    pinned: boolean;
    isOpenNow: boolean;
  }>;
  pendingChecklistCount: number;
  driftedNewTabsCount: number;
  openMatchesCount: number;
}

export interface CaptureContextPacket {
  sanitizedTabs: Array<{
    index: number;
    title: string;
    sanitizedUrl: string;
    active: boolean;
    pinned: boolean;
    entities: string[];
  }>;
  fallbackName: string;
}

export function buildReentryContextPacket(params: {
  workspace: Workspace;
  liveTabs: LiveTab[];
  activityEvents: ActivityEvent[];
  excludedDomains: string[];
  excludedTabUrls?: string[];
}): ReentryContextPacket {
  const { workspace, activityEvents, excludedDomains, excludedTabUrls = [] } = params;
  const safeLiveTabs = filterAuthorizedLiveTabs(params.liveTabs, excludedDomains, excludedTabUrls);
  const drift = computeWorkspaceDrift(workspace, safeLiveTabs);

  const evidenceCatalog: AiEvidenceItem[] = [];
  const allowedSourceIds = new Set<string>();
  const unavailableFields: string[] = [];

  const addEvidence = (item: AiEvidenceItem) => {
    evidenceCatalog.push(item);
    allowedSourceIds.add(item.id);
  };

  if (workspace.contextNote.trim()) {
    addEvidence({
      id: `note:${workspace.id}`,
      sourceType: 'note',
      label: 'Where I left off note',
      detail: workspace.contextNote.trim(),
      reliability: 'verified'
    });
  } else {
    unavailableFields.push('No "Where I left off" note was recorded.');
  }

  if (workspace.nextStep.trim()) {
    addEvidence({
      id: `next:${workspace.id}`,
      sourceType: 'next_step',
      label: 'Saved Next step',
      detail: workspace.nextStep.trim(),
      reliability: 'verified'
    });
  } else {
    unavailableFields.push('No "Next step" action was recorded.');
  }

  // Thread notes & reasons
  for (const th of workspace.threads ?? []) {
    if (th.notes?.whereLeftOff || th.notes?.nextStep) {
      addEvidence({
        id: `thread:${th.id}`,
        sourceType: 'note',
        label: `Thread "${th.name}" note`,
        detail: [th.notes.whereLeftOff, th.notes.nextStep].filter(Boolean).join(' → '),
        reliability: 'verified'
      });
    }
  }

  // Latest checkpoint & diff
  const latestCp = workspace.checkpoints?.[0];
  if (latestCp) {
    const diff = computeCheckpointDiff(latestCp, workspace);
    const changes: string[] = [];
    if (diff.addedTabs.length > 0) changes.push(`+${diff.addedTabs.length} saved tab(s) added since "${latestCp.label}"`);
    if (diff.removedTabs.length > 0) changes.push(`-${diff.removedTabs.length} saved tab(s) removed`);
    if (diff.contextNoteChanged || diff.nextStepChanged) changes.push('task notes updated since checkpoint');
    addEvidence({
      id: `cp:${latestCp.id}`,
      sourceType: 'checkpoint_diff',
      label: `Checkpoint "${latestCp.label}"`,
      detail: changes.length > 0 ? changes.join('; ') : 'Matches current saved snapshot cleanly.',
      reliability: 'verified'
    });
  } else {
    unavailableFields.push('No prior checkpoint history recorded yet.');
  }

  // Drift against open Chrome windows
  if (drift.openMatches.length > 0) {
    addEvidence({
      id: `drift:open:${workspace.id}`,
      sourceType: 'drift',
      label: 'Already open tabs',
      detail: `${drift.openMatches.length} saved tab(s) currently open across Window(s) ${drift.windowIndices.join(', ')}.`,
      reliability: 'verified'
    });
  }
  if (drift.newRelatedTabs.length > 0) {
    addEvidence({
      id: `drift:new:${workspace.id}`,
      sourceType: 'drift',
      label: 'New drifted live tabs',
      detail: `${drift.newRelatedTabs.length} newly spawned related tab(s): ${drift.newRelatedTabs
        .slice(0, 3)
        .map((t) => `"${t.title}"`)
        .join(', ')}.`,
      reliability: 'inferred'
    });
  }

  // Relevant activity events
  const relEvents = activityEvents
    .filter((e) => e.entityId === workspace.id)
    .slice(0, 3);
  for (const evt of relEvents) {
    addEvidence({
      id: `evt:${evt.id}`,
      sourceType: 'activity',
      label: evt.eventType.replace(/_/g, ' '),
      detail: evt.summary,
      reliability: 'verified'
    });
  }

  const openUrls = new Set(drift.openMatches.map((m) => m.savedTab.id));
  const sanitizedTabSummaries = workspace.tabs.slice(0, 20).map((tab) => {
    const srcId = `tab:${tab.id}`;
    allowedSourceIds.add(srcId);
    return {
      sourceId: srcId,
      title: tab.title,
      sanitizedUrl: sanitizeUrlForAi(tab.url),
      done: Boolean(tab.done),
      pinned: tab.pinned,
      isOpenNow: openUrls.has(tab.id)
    };
  });

  const pendingChecklistCount = workspace.tabs.filter((t) => !t.done).length;

  return {
    workspaceId: workspace.id,
    workspaceName: workspace.name,
    status: workspace.status ?? 'active',
    recordedNote: workspace.contextNote.trim(),
    recordedNextStep: workspace.nextStep.trim(),
    evidenceCatalog,
    allowedSourceIds,
    unavailableFields,
    sanitizedTabSummaries,
    pendingChecklistCount,
    driftedNewTabsCount: drift.newRelatedTabs.length,
    openMatchesCount: drift.openMatches.length
  };
}

export function buildCaptureContextPacket(params: {
  tabs: LiveTab[];
  fallbackName: string;
  excludedDomains: string[];
  excludedTabUrls?: string[];
}): CaptureContextPacket {
  const safeTabs = filterAuthorizedLiveTabs(
    params.tabs,
    params.excludedDomains,
    params.excludedTabUrls
  );
  return {
    fallbackName: params.fallbackName.trim(),
    sanitizedTabs: safeTabs.slice(0, 18).map((tab, index) => ({
      index,
      title: tab.title,
      sanitizedUrl: sanitizeUrlForAi(tab.url),
      active: Boolean(tab.active),
      pinned: Boolean(tab.pinned),
      entities: extractDevEntityKeys(tab.title, tab.url)
    }))
  };
}
