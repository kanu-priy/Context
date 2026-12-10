import { SavedTab, WorkspaceCheckpoint } from '../app/types';
import { normalizeUrlForComparison } from '../utils/url';

export interface CheckpointDiffResult {
  addedTabs: SavedTab[];
  removedTabs: SavedTab[];
  unchangedCount: number;
  threadChangesCount: number;
  contextNoteChanged: boolean;
  oldContextNote: string;
  newContextNote: string;
  nextStepChanged: boolean;
  oldNextStep: string;
  newNextStep: string;
}

export interface CheckpointComparableState {
  contextNote: string;
  nextStep: string;
  tabs: SavedTab[];
}

/**
 * Computes a deterministic structural & cognitive-note diff between two workspace checkpoints
 * (or a checkpoint vs current workspace state).
 */
export function computeCheckpointDiff(
  older: CheckpointComparableState | WorkspaceCheckpoint,
  newer: CheckpointComparableState | WorkspaceCheckpoint
): CheckpointDiffResult {
  const oldByKey = new Map<string, SavedTab>();
  const newByKey = new Map<string, SavedTab>();

  for (const tab of older.tabs) {
    oldByKey.set(normalizeUrlForComparison(tab.url), tab);
  }
  for (const tab of newer.tabs) {
    newByKey.set(normalizeUrlForComparison(tab.url), tab);
  }

  const addedTabs: SavedTab[] = [];
  const removedTabs: SavedTab[] = [];
  let unchangedCount = 0;
  let threadChangesCount = 0;

  for (const [key, tab] of newByKey.entries()) {
    const prev = oldByKey.get(key);
    if (!prev) {
      addedTabs.push(tab);
    } else {
      unchangedCount += 1;
      if ((prev.threadId ?? '') !== (tab.threadId ?? '')) {
        threadChangesCount += 1;
      }
    }
  }

  for (const [key, tab] of oldByKey.entries()) {
    if (!newByKey.has(key)) {
      removedTabs.push(tab);
    }
  }

  return {
    addedTabs,
    removedTabs,
    unchangedCount,
    threadChangesCount,
    contextNoteChanged: older.contextNote.trim() !== newer.contextNote.trim(),
    oldContextNote: older.contextNote.trim(),
    newContextNote: newer.contextNote.trim(),
    nextStepChanged: older.nextStep.trim() !== newer.nextStep.trim(),
    oldNextStep: older.nextStep.trim(),
    newNextStep: newer.nextStep.trim()
  };
}
