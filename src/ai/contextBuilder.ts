import {
  ActivityEvent,
  AiEvidenceItem,
  AutoGroup,
  LiveTab,
  Workspace
} from '../app/types';
import { computeCheckpointDiff } from '../workspace/checkpointDiff';
import { computeWorkspaceDrift, extractDevEntityKeys } from '../workspace/driftDetector';
import { normalizeUrlForComparison } from '../utils/url';
import { filterAuthorizedLiveTabs, sanitizeTitleForAi, sanitizeUrlForAi } from './privacyFilter';

export interface ReentryContextPacket {
  workspaceId: string;
  workspaceName: string;
  status: string;
  recordedNote: string;
  recordedNextStep: string;
  latestCheckpointId: string;
  latestCheckpointLabel: string | null;
  driftSignature: string;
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
  openTabSummaries: Array<{
    sourceId: string;
    title: string;
    windowIndex: number;
  }>;
  missingTabSummaries: Array<{
    sourceId: string;
    title: string;
    sanitizedUrl: string;
  }>;
  newRelatedLiveSummaries: Array<{
    sourceId: string;
    title: string;
    sanitizedUrl: string;
    windowIndex: number;
  }>;
  importantNotes: Array<{
    sourceId: string;
    label: string;
    text: string;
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
  groups?: Array<{
    name: string;
    reason: string;
    tabCount: number;
    sampleTitles: string[];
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
  const importantNotes: Array<{ sourceId: string; label: string; text: string }> = [];

  const addEvidence = (item: AiEvidenceItem) => {
    evidenceCatalog.push(item);
    allowedSourceIds.add(item.id);
  };

  if (workspace.contextNote.trim()) {
    const cleanNote = sanitizeTitleForAi(workspace.contextNote);
    addEvidence({
      id: `note:${workspace.id}`,
      sourceType: 'note',
      label: 'Where I left off note',
      detail: cleanNote,
      reliability: 'verified'
    });
    importantNotes.push({
      sourceId: `note:${workspace.id}`,
      label: 'Where I left off',
      text: cleanNote
    });
  } else {
    unavailableFields.push('No "Where I left off" note was recorded.');
  }

  if (workspace.nextStep.trim()) {
    const cleanNext = sanitizeTitleForAi(workspace.nextStep);
    addEvidence({
      id: `next:${workspace.id}`,
      sourceType: 'next_step',
      label: 'Saved Next step',
      detail: cleanNext,
      reliability: 'verified'
    });
    importantNotes.push({
      sourceId: `next:${workspace.id}`,
      label: 'Next step',
      text: cleanNext
    });
  } else {
    unavailableFields.push('No "Next step" action was recorded.');
  }

  // Thread notes & reasons
  for (const th of workspace.threads ?? []) {
    if (th.notes?.whereLeftOff || th.notes?.nextStep) {
      const detail = sanitizeTitleForAi(
        [th.notes.whereLeftOff, th.notes.nextStep].filter(Boolean).join(' -> ')
      );
      addEvidence({
        id: `thread:${th.id}`,
        sourceType: 'note',
        label: `Thread "${th.name}" note`,
        detail,
        reliability: 'verified'
      });
      importantNotes.push({
        sourceId: `thread:${th.id}`,
        label: `Thread: ${th.name}`,
        text: detail
      });
    }
  }

  // Pinned checkpoints highlight key saved decisions
  for (const pinnedCp of (workspace.checkpoints ?? []).filter((c) => c.isPinned).slice(0, 2)) {
    const noteText = sanitizeTitleForAi(
      [pinnedCp.label, pinnedCp.contextNote, pinnedCp.nextStep].filter(Boolean).join(' — ')
    );
    importantNotes.push({
      sourceId: `cp:${pinnedCp.id}`,
      label: `Pinned checkpoint: ${pinnedCp.label}`,
      text: noteText
    });
    allowedSourceIds.add(`cp:${pinnedCp.id}`);
  }

  // Latest checkpoint & diff
  const latestCp = workspace.checkpoints?.[0];
  if (latestCp) {
    const cleanCpLabel = sanitizeTitleForAi(latestCp.label);
    const diff = computeCheckpointDiff(latestCp, workspace);
    const changes: string[] = [];
    if (diff.addedTabs.length > 0) changes.push(`+${diff.addedTabs.length} saved tab(s) added since "${cleanCpLabel}"`);
    if (diff.removedTabs.length > 0) changes.push(`-${diff.removedTabs.length} saved tab(s) removed`);
    if (diff.contextNoteChanged || diff.nextStepChanged) changes.push('task notes updated since checkpoint');
    addEvidence({
      id: `cp:${latestCp.id}`,
      sourceType: 'checkpoint_diff',
      label: `Checkpoint "${cleanCpLabel}"`,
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

  const newRelatedLiveSummaries = drift.newRelatedTabs.slice(0, 8).map((lt, idx) => {
    const srcId = `drift:live:${idx}`;
    allowedSourceIds.add(srcId);
    return {
      sourceId: srcId,
      title: sanitizeTitleForAi(lt.title),
      sanitizedUrl: sanitizeUrlForAi(lt.url),
      windowIndex: lt.windowIndex
    };
  });

  if (drift.newRelatedTabs.length > 0) {
    addEvidence({
      id: `drift:new:${workspace.id}`,
      sourceType: 'drift',
      label: 'New drifted live tabs',
      detail: `${drift.newRelatedTabs.length} newly spawned related tab(s): ${newRelatedLiveSummaries
        .slice(0, 3)
        .map((t) => `"${t.title}"`)
        .join(', ')}.`,
      reliability: 'inferred'
    });
  }

  // Relevant activity events
  const relEvents = activityEvents
    .filter((e) => e.entityId === workspace.id)
    .slice(0, 4);
  for (const evt of relEvents) {
    addEvidence({
      id: `evt:${evt.id}`,
      sourceType: 'activity',
      label: evt.eventType.replace(/_/g, ' '),
      detail: sanitizeTitleForAi(evt.summary),
      reliability: 'verified'
    });
  }

  const openMatchMap = new Map(drift.openMatches.map((m) => [m.savedTab.id, m.liveTab]));
  const sanitizedTabSummaries = workspace.tabs.slice(0, 25).map((tab) => {
    const srcId = `tab:${tab.id}`;
    allowedSourceIds.add(srcId);
    return {
      sourceId: srcId,
      title: sanitizeTitleForAi(tab.title),
      sanitizedUrl: sanitizeUrlForAi(tab.url),
      done: Boolean(tab.done),
      pinned: tab.pinned,
      isOpenNow: openMatchMap.has(tab.id)
    };
  });

  const openTabSummaries = drift.openMatches.slice(0, 15).map((m) => ({
    sourceId: `tab:${m.savedTab.id}`,
    title: sanitizeTitleForAi(m.savedTab.title),
    windowIndex: m.liveTab.windowIndex
  }));

  const missingTabSummaries = workspace.tabs
    .filter((t) => !openMatchMap.has(t.id))
    .slice(0, 15)
    .map((t) => ({
      sourceId: `tab:${t.id}`,
      title: sanitizeTitleForAi(t.title),
      sanitizedUrl: sanitizeUrlForAi(t.url)
    }));

  const pendingChecklistCount = workspace.tabs.filter((t) => !t.done).length;
  const openIdsSig = drift.openMatches
    .map((m) => m.savedTab.id)
    .sort()
    .join(',');
  const newDriftSig = drift.newRelatedTabs
    .map((t) => normalizeUrlForComparison(t.url))
    .sort()
    .join(',');
  const driftSignature = `${openIdsSig}|${newDriftSig}|${pendingChecklistCount}`;

  return {
    workspaceId: workspace.id,
    workspaceName: workspace.name,
    status: workspace.status ?? 'active',
    recordedNote: workspace.contextNote.trim(),
    recordedNextStep: workspace.nextStep.trim(),
    latestCheckpointId: latestCp?.id ?? 'none',
    latestCheckpointLabel: latestCp?.label ?? null,
    driftSignature,
    evidenceCatalog,
    allowedSourceIds,
    unavailableFields,
    sanitizedTabSummaries,
    openTabSummaries,
    missingTabSummaries,
    newRelatedLiveSummaries,
    importantNotes,
    pendingChecklistCount,
    driftedNewTabsCount: drift.newRelatedTabs.length,
    openMatchesCount: drift.openMatches.length
  };
}

export function buildCaptureContextPacket(params: {
  tabs: LiveTab[];
  groups?: AutoGroup[];
  fallbackName: string;
  excludedDomains: string[];
  excludedTabUrls?: string[];
}): CaptureContextPacket {
  const safeTabs = filterAuthorizedLiveTabs(
    params.tabs,
    params.excludedDomains,
    params.excludedTabUrls
  );
  const packetGroups = params.groups
    ?.filter((g) => g.tabs.length > 0)
    .slice(0, 8)
    .map((g) => ({
      name: g.name,
      reason: g.reason,
      tabCount: g.tabs.length,
      sampleTitles: g.tabs.slice(0, 4).map((t) => sanitizeTitleForAi(t.title))
    }));

  return {
    fallbackName: sanitizeTitleForAi(params.fallbackName),
    sanitizedTabs: safeTabs.slice(0, 18).map((tab, index) => ({
      index,
      title: sanitizeTitleForAi(tab.title),
      sanitizedUrl: sanitizeUrlForAi(tab.url),
      active: Boolean(tab.active),
      pinned: Boolean(tab.pinned),
      entities: extractDevEntityKeys(tab.title, tab.url)
    })),
    ...(packetGroups && packetGroups.length > 0 ? { groups: packetGroups } : {})
  };
}
