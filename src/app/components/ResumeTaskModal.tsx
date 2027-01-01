import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  History,
  Layers,
  Pin,
  Play,
  RotateCcw,
  Search,
  Sparkles,
  Square,
  X
} from 'lucide-react';
import {
  AiReentryBrief,
  DuplicatePolicy,
  LiveTab,
  PreflightTabInspection,
  RestoreGroupingStrategy,
  RestoreLayoutMode,
  RestorePreflightReport,
  RestoreRun,
  SavedTab
} from '../types';
import { useContextApp } from '../hooks/useContextApp';
import { formatAiSourceLabel, generateReentryBrief } from '../../ai/aiService';
import { focusLiveChromeTab } from '../../browser/chromeClient';
import { inspectRestorePreflight } from '../../workspace/restoreService';
import { formatAbsoluteTime } from '../../utils/time';
import { extractDomain } from '../../utils/url';
import { createId } from '../../utils/id';

type ModalPhase = 'preflight' | 'running' | 'summary';

export const ResumeTaskModal: React.FC = () => {
  const { resumePreflightTarget } = useContextApp();

  return (
    <AnimatePresence>
      {resumePreflightTarget && (
        <ResumeTaskModalInner
          key={`${resumePreflightTarget.workspace.id}:${resumePreflightTarget.initialThreadId ?? ''}:${resumePreflightTarget.initialCheckpointId ?? ''}:${resumePreflightTarget.existingInterruptedRun?.id ?? ''}:${Boolean(resumePreflightTarget.onlyRemaining)}`}
          target={resumePreflightTarget}
        />
      )}
    </AnimatePresence>
  );
};

const ResumeTaskModalInner: React.FC<{
  target: NonNullable<ReturnType<typeof useContextApp>['resumePreflightTarget']>;
}> = ({ target: resumePreflightTarget }) => {
  const {
    store,
    liveTabs,
    closeResumePreflight,
    runJournaledRestore,
    stopActiveRestoreRun,
    activeRestoreRun,
    openSavedTab,
    addTabsToWorkspace,
    setActiveNav,
    setActiveWorkspaceId,
    setActiveWorkspaceDetailTab,
    showToast
  } = useContextApp();

  const workspace = resumePreflightTarget.workspace;

  const [phase, setPhase] = useState<ModalPhase>('preflight');
  const [selectedCheckpointId, setSelectedCheckpointId] = useState<string>(() => {
    if (resumePreflightTarget.existingInterruptedRun) {
      return resumePreflightTarget.existingInterruptedRun.checkpointId;
    }
    const latestCp = workspace.checkpoints?.[0];
    return resumePreflightTarget.initialCheckpointId ?? (latestCp ? latestCp.id : 'current');
  });
  const [preflightState, setPreflightState] = useState<{
    checkpointId: string;
    report: RestorePreflightReport;
  } | null>(null);

  const [reentryBrief, setReentryBrief] = useState<AiReentryBrief | null>(null);
  const [loadingBrief, setLoadingBrief] = useState(false);
  const [briefDismissed, setBriefDismissed] = useState(false);
  const [selectedTabIds, setSelectedTabIds] = useState<Set<string>>(() => new Set());
  const [includedNewLiveUrls, setIncludedNewLiveUrls] = useState<Set<string>>(() => new Set());
  const [duplicatePolicy, setDuplicatePolicy] = useState<DuplicatePolicy>(
    () => resumePreflightTarget.existingInterruptedRun?.duplicatePolicy ?? 'separate_copies'
  );
  const [perTabDupOverride, setPerTabDupOverride] = useState<Record<string, 'open_copy' | 'skip'>>({});
  const [groupingStrategy, setGroupingStrategy] = useState<RestoreGroupingStrategy>(() => {
    const ir = resumePreflightTarget.existingInterruptedRun;
    if (ir?.groupingStrategy) return ir.groupingStrategy;
    if (ir?.layoutMode === 'original_windows') return 'original_windows';
    if (ir && !ir.applyChromeTabGroups) return 'plain_tabs';
    return 'preserve_grouping';
  });
  const layoutMode: RestoreLayoutMode =
    groupingStrategy === 'original_windows' ? 'original_windows' : 'single_new_window';
  const applyChromeGroups = groupingStrategy !== 'plain_tabs';
  const [showNewRelated, setShowNewRelated] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [collapsedThreads, setCollapsedThreads] = useState<Set<string>>(() => new Set());
  const [forceSeparateCopyWhenAllOpen, setForceSeparateCopyWhenAllOpen] = useState(false);
  const [completedRun, setCompletedRun] = useState<RestoreRun | null>(null);

  const preflight = preflightState?.report ?? null;
  const loadingPreflight = !preflightState || preflightState.checkpointId !== selectedCheckpointId;

  // Run conservative preflight inspection when workspace or chosen checkpoint changes
  useEffect(() => {
    let cancelled = false;
    void inspectRestorePreflight({
      workspace,
      checkpointId: selectedCheckpointId,
      liveTabs
    }).then((report) => {
      if (cancelled) return;
      setPreflightState({ checkpointId: selectedCheckpointId, report });

      // Initialize default tab selections
      const initSelected = new Set<string>();
      for (const item of report.inspectedTabs) {
        if (resumePreflightTarget.initialThreadId) {
          if (item.threadId === resumePreflightTarget.initialThreadId) {
            initSelected.add(item.tab.id);
          }
        } else if (resumePreflightTarget.onlyRemaining) {
          if (!item.tab.done) initSelected.add(item.tab.id);
        } else {
          initSelected.add(item.tab.id);
        }
      }
      setSelectedTabIds(initSelected);
    });
    return () => {
      cancelled = true;
    };
  }, [liveTabs, resumePreflightTarget.initialThreadId, resumePreflightTarget.onlyRemaining, selectedCheckpointId, workspace]);

  // Generate compact evidence-backed Re-entry Brief without mutating user-written notes
  useEffect(() => {
    let cancelled = false;
    void generateReentryBrief({
      workspace,
      liveTabs,
      activityEvents: store.activityEvents,
      aiSettings: store.settings.aiSettings,
      excludedDomains: store.settings.excludedDomains,
      excludedTabUrls: store.groupCorrections.excludedTabUrls
    }).then((brief) => {
      if (!cancelled) setReentryBrief(brief);
    });
    return () => {
      cancelled = true;
    };
  }, [
    liveTabs,
    store.activityEvents,
    store.groupCorrections.excludedTabUrls,
    store.settings.aiSettings,
    store.settings.excludedDomains,
    workspace
  ]);

  const handleRegenerateBrief = async () => {
    setLoadingBrief(true);
    try {
      const brief = await generateReentryBrief({
        workspace,
        liveTabs,
        activityEvents: store.activityEvents,
        aiSettings: store.settings.aiSettings,
        excludedDomains: store.settings.excludedDomains,
        excludedTabUrls: store.groupCorrections.excludedTabUrls,
        forceRefresh: true
      });
      setReentryBrief(brief);
    } finally {
      setLoadingBrief(false);
    }
  };

  // Escape closes unstarted preflight safely, never silently cancels an active restoration!
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && phase !== 'running') {
        e.preventDefault();
        closeResumePreflight();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [closeResumePreflight, phase]);

  const filteredInspected = useMemo(() => {
    if (!preflight) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return preflight.inspectedTabs;
    return preflight.inspectedTabs.filter(
      (item) =>
        item.tab.title.toLowerCase().includes(q) ||
        item.tab.url.toLowerCase().includes(q) ||
        item.threadName.toLowerCase().includes(q)
    );
  }, [preflight, searchQuery]);

  const groupedByThread = useMemo(() => {
    const map = new Map<string, { threadId?: string; threadName: string; items: PreflightTabInspection[] }>();
    for (const item of filteredInspected) {
      const key = item.threadId || item.threadName || 'General';
      let bucket = map.get(key);
      if (!bucket) {
        bucket = { threadId: item.threadId, threadName: item.threadName, items: [] };
        map.set(key, bucket);
      }
      bucket.items.push(item);
    }
    return [...map.values()];
  }, [filteredInspected]);

  const selectedSavedTabs = useMemo(() => {
    if (!preflight) return [];
    const list = preflight.inspectedTabs
      .filter((i) => selectedTabIds.has(i.tab.id))
      .map((i) => i.tab);

    // Optional new unsaved related live tabs explicitly checked by user
    if (includedNewLiveUrls.size > 0) {
      preflight.newRelatedLiveTabs.forEach((lt, idx) => {
        if (includedNewLiveUrls.has(lt.url)) {
          list.push({
            id: `live-extra-${createId()}`,
            url: lt.url,
            title: lt.title,
            faviconUrl: lt.faviconUrl,
            position: list.length + idx,
            pinned: lt.pinned
          });
        }
      });
    }
    return list;
  }, [includedNewLiveUrls, preflight, selectedTabIds]);

  const selectedExactDupCount = useMemo(() => {
    if (!preflight) return 0;
    return preflight.inspectedTabs.filter(
      (i) => selectedTabIds.has(i.tab.id) && Boolean(i.exactMatch)
    ).length;
  }, [preflight, selectedTabIds]);

  const selectedAllOpen = useMemo(() => {
    if (!preflight || selectedTabIds.size === 0) return false;
    const chosenValid = preflight.inspectedTabs.filter(
      (i) => selectedTabIds.has(i.tab.id) && i.validUrl
    );
    return chosenValid.length > 0 && chosenValid.every((i) => Boolean(i.exactMatch));
  }, [preflight, selectedTabIds]);

  const liveRun: RestoreRun | null =
    phase === 'running'
      ? activeRestoreRun?.taskId === workspace.id
        ? activeRestoreRun
        : completedRun
      : completedRun;

  const toggleTab = (id: string) => {
    setSelectedTabIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleThreadSelection = (items: PreflightTabInspection[]) => {
    const allChecked = items.every((i) => selectedTabIds.has(i.tab.id));
    setSelectedTabIds((prev) => {
      const next = new Set(prev);
      for (const i of items) {
        if (allChecked) next.delete(i.tab.id);
        else next.add(i.tab.id);
      }
      return next;
    });
  };

  const handleStartRestore = async () => {
    if (selectedSavedTabs.length === 0) return;

    // If user included new related live tabs, persist them cleanly if requested without mutating historical checkpoints
    if (includedNewLiveUrls.size > 0 && preflight) {
      const extras: LiveTab[] = preflight.newRelatedLiveTabs.filter((t) =>
        includedNewLiveUrls.has(t.url)
      );
      if (extras.length > 0) {
        await addTabsToWorkspace(workspace.id, extras);
      }
    }

    setPhase('running');
    const resultRun = await runJournaledRestore({
      workspace,
      checkpointId: selectedCheckpointId,
      selectedTabs: selectedSavedTabs,
      duplicatePolicy,
      perTabDuplicateOverride: perTabDupOverride,
      layoutMode,
      applyChromeTabGroups: applyChromeGroups,
      groupingStrategy,
      existingInterruptedRun: resumePreflightTarget.existingInterruptedRun
    });
    setCompletedRun(resultRun);
    setPhase('summary');
  };

  const handleRetryFailed = async () => {
    if (!completedRun || completedRun.failedTabs.length === 0) return;
    const failedIds = new Set(completedRun.failedTabs.map((f) => f.savedTabId));
    const retryTabs: SavedTab[] = (preflight?.inspectedTabs ?? [])
      .map((i) => i.tab)
      .filter((t) => failedIds.has(t.id));
    if (retryTabs.length === 0) return;

    setPhase('running');
    const retryRun = await runJournaledRestore({
      workspace,
      checkpointId: completedRun.checkpointId,
      selectedTabs: retryTabs,
      duplicatePolicy: 'separate_copies',
      layoutMode,
      applyChromeTabGroups: applyChromeGroups
    });
    setCompletedRun(retryRun);
    setPhase('summary');
  };

  const handleFocusExistingTabs = async () => {
    if (!preflight) return;
    const firstMatch = preflight.inspectedTabs.find((i) => i.exactMatch)?.exactMatch;
    if (firstMatch?.chromeTabId !== undefined) {
      await focusLiveChromeTab(firstMatch.chromeTabId, firstMatch.windowId);
      showToast('Focused existing open tab window');
      closeResumePreflight();
    } else {
      showToast('Existing tabs are already open in your browser.');
    }
  };

  const primaryCtaLabel = resumePreflightTarget.existingInterruptedRun
    ? `Resume remaining · ${Math.max(
        1,
        resumePreflightTarget.existingInterruptedRun.plannedTabIds.length -
          resumePreflightTarget.existingInterruptedRun.createdTabIds.length
      )} tabs`
    : resumePreflightTarget.initialThreadId
      ? `Resume selected thread · ${selectedSavedTabs.length} tabs`
      : duplicatePolicy === 'separate_copies' && selectedExactDupCount > 0
        ? `Open separate copy · ${selectedSavedTabs.length} tabs`
        : `Resume task · ${selectedSavedTabs.length} tabs`;

  return (
    <motion.div
      className="modal-backdrop"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={() => {
        if (phase !== 'running') closeResumePreflight();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="resume-modal-title"
    >
        <motion.div
          className="modal-card"
          style={{ maxWidth: 680, width: '96vw', maxHeight: '88vh', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
          initial={{ opacity: 0, y: 12, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 8, scale: 0.98 }}
          transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* ======================== STAGE 2–4: PREFLIGHT ======================== */}
          {phase === 'preflight' && (
            <>
              <div className="modal-header" style={{ flexShrink: 0 }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, fontWeight: 600, color: 'var(--accent)', marginBottom: 4 }}>
                    <Sparkles size={13} />
                    <span>{workspace.name}</span>
                  </div>
                  <h2 id="resume-modal-title" className="modal-title" style={{ margin: 0 }}>
                    Ready to pick up where you left off?
                  </h2>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={closeResumePreflight}
                  aria-label="Close restore preview"
                >
                  <X size={15} />
                </button>
              </div>

              <div className="modal-body" style={{ overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 14 }}>
                {/* Compact Evidence-Backed Re-Entry Brief */}
                {!briefDismissed && reentryBrief && (
                  <section className="reentry-card" aria-label="Re-entry Brief">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700 }}>
                        <Sparkles size={13} color="var(--accent)" />
                        <span>Re-entry Brief</span>
                        <span className="evidence-badge verified">
                          {reentryBrief.isFallback ? 'Built-in smart summary' : formatAiSourceLabel(reentryBrief.providerUsed)}
                        </span>
                      </div>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          type="button"
                          className="btn btn-xs"
                          disabled={loadingBrief}
                          onClick={() => void handleRegenerateBrief()}
                        >
                          <RotateCcw size={11} />
                          {loadingBrief ? 'Refreshing...' : 'Regenerate'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-xs"
                          onClick={() => setBriefDismissed(true)}
                          aria-label="Hide Re-entry Brief"
                        >
                          Dismiss
                        </button>
                      </div>
                    </div>

                    <div className="reentry-grid" style={{ fontSize: 12 }}>
                      <div>
                        <div style={{ fontWeight: 600, color: 'var(--text-muted)', marginBottom: 2 }}>Where you left off</div>
                        <div>{reentryBrief.whereYouStopped}</div>
                      </div>
                      <div>
                        <div style={{ fontWeight: 600, color: 'var(--accent)', marginBottom: 2 }}>Suggested next action</div>
                        <div>{reentryBrief.suggestedNextAction}</div>
                      </div>
                      <div>
                        <div style={{ fontWeight: 600, color: 'var(--text-muted)', marginBottom: 2 }}>What changed since checkpoint</div>
                        <ul style={{ margin: 0, paddingLeft: 16 }}>
                          {reentryBrief.whatChanged.map((c, idx) => (
                            <li key={idx}>{c}</li>
                          ))}
                        </ul>
                      </div>
                      <div>
                        <div style={{ fontWeight: 600, color: 'var(--text-muted)', marginBottom: 2 }}>Still pending &amp; tab availability</div>
                        <ul style={{ margin: 0, paddingLeft: 16 }}>
                          {reentryBrief.whatsStillPending.map((p, idx) => (
                            <li key={idx}>{p}</li>
                          ))}
                          {reentryBrief.alreadyOpenTabs && reentryBrief.alreadyOpenTabs.length > 0 && (
                            <li>Already open ({reentryBrief.alreadyOpenTabs.length}): {reentryBrief.alreadyOpenTabs.slice(0, 2).join(', ')}</li>
                          )}
                          {reentryBrief.missingSavedTabs && reentryBrief.missingSavedTabs.length > 0 && (
                            <li>Missing ({reentryBrief.missingSavedTabs.length}): {reentryBrief.missingSavedTabs.slice(0, 2).join(', ')}</li>
                          )}
                          {reentryBrief.newlyDetectedRelatedTabs && reentryBrief.newlyDetectedRelatedTabs.length > 0 && (
                            <li>New related tabs ({reentryBrief.newlyDetectedRelatedTabs.length}): {reentryBrief.newlyDetectedRelatedTabs.slice(0, 2).join(', ')}</li>
                          )}
                        </ul>
                      </div>
                    </div>

                    {reentryBrief.interpretations && reentryBrief.interpretations.length > 0 && (
                      <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                        <strong style={{ color: 'var(--amber)' }}>Suggested context: </strong>
                        {reentryBrief.interpretations.map((i) => i.text).join(' · ')}
                      </div>
                    )}

                    {reentryBrief.evidence.length > 0 && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, fontSize: 11 }}>
                        {reentryBrief.evidence.slice(0, 5).map((ev) => (
                          <span
                            key={ev.id}
                            className={`evidence-badge ${ev.reliability === 'inferred' ? 'inferred' : 'verified'}`}
                            title={ev.detail}
                          >
                            {ev.reliability === 'inferred' ? 'Inferred' : 'Verified'}: {ev.label}
                          </span>
                        ))}
                      </div>
                    )}
                  </section>
                )}

                {/* Grouping & Window Restoration Strategy (3 explicit choices) */}
                <div className="surface-card" style={{ padding: 10, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                  <span style={{ fontSize: 12.5, fontWeight: 600 }}>Group &amp; Window Restoration:</span>
                  <select
                    className="select"
                    style={{ fontSize: 12, padding: '5px 10px' }}
                    value={groupingStrategy}
                    onChange={(e) => setGroupingStrategy(e.target.value as RestoreGroupingStrategy)}
                    aria-label="Restoration grouping strategy"
                  >
                    <option value="preserve_grouping">Preserve saved grouping (Chrome Tab Groups · Default)</option>
                    <option value="plain_tabs">Restore as plain ungrouped tabs</option>
                    <option value="original_windows">Recreate original window arrangement</option>
                  </select>
                </div>

                {/* Interrupted Run Notice */}
                {resumePreflightTarget.existingInterruptedRun && (
                  <div className="banner banner-warning" style={{ marginBottom: 0 }}>
                    <AlertTriangle size={15} />
                    <span>
                      <strong>Resuming interrupted operation:</strong>{' '}
                      {resumePreflightTarget.existingInterruptedRun.createdTabIds.length} of{' '}
                      {resumePreflightTarget.existingInterruptedRun.plannedTabIds.length} tabs were already created earlier. Remaining tabs will open safely without duplicating existing ones.
                    </span>
                  </div>
                )}

                {/* Checkpoint Selector & Stats Row */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 600 }}>
                    <History size={13} color="var(--accent)" />
                    <span>Checkpoint:</span>
                    <select
                      className="select"
                      style={{ fontSize: 12, padding: '4px 8px' }}
                      value={selectedCheckpointId}
                      onChange={(e) => setSelectedCheckpointId(e.target.value)}
                      aria-label="Select checkpoint to restore"
                    >
                      <option value="current">
                        Current saved state ({workspace.tabs.length} tabs)
                      </option>
                      {(workspace.checkpoints ?? []).map((cp, idx) => (
                        <option key={cp.id} value={cp.id}>
                          {idx === 0 ? 'Latest: ' : ''}
                          {cp.label} · {formatAbsoluteTime(cp.createdAt)} ({cp.tabs.length} tabs)
                        </option>
                      ))}
                    </select>
                  </label>

                  {preflight && (
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', fontSize: 11.5 }}>
                      <span className="pill">{preflight.inspectedTabs.length} tabs</span>
                      {preflight.exactDuplicateCount > 0 && (
                        <span className="pill-status status-paused">
                          {preflight.exactDuplicateCount} open elsewhere
                        </span>
                      )}
                      {preflight.invalidCount > 0 && (
                        <span className="pill-status" style={{ borderColor: 'var(--danger-border)', color: 'var(--danger-text)' }}>
                          {preflight.invalidCount} unsupported URL
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* All-Already-Open Guard */}
                {selectedAllOpen && !forceSeparateCopyWhenAllOpen && !resumePreflightTarget.existingInterruptedRun && (
                  <div className="banner banner-info" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8, marginBottom: 0 }}>
                    <div>
                      <strong>Your task is already open.</strong>
                      <div style={{ fontSize: 12.5, marginTop: 2 }}>
                        All {selectedSavedTabs.length} selected tabs are currently open
                        {preflight && preflight.openWindowSpreadCount > 1
                          ? ` across ${preflight.openWindowSpreadCount} browser windows`
                          : ''}.
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={() => void handleFocusExistingTabs()}
                      >
                        Focus existing task tabs
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => setForceSeparateCopyWhenAllOpen(true)}
                      >
                        Open a separate copy anyway
                      </button>
                    </div>
                  </div>
                )}

                {/* Duplicate Policy Choice Cards (Shown clearly whenever duplicates detected) */}
                {preflight && (preflight.exactDuplicateCount > 0 || preflight.possibleDuplicateCount > 0) && (
                  <div className="surface-card" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ fontSize: 12.5, fontWeight: 600 }}>
                      {preflight.exactDuplicateCount > 0
                        ? `${preflight.exactDuplicateCount} matching tab${preflight.exactDuplicateCount === 1 ? ' is' : 's are'} already open in Chrome.`
                        : `${preflight.possibleDuplicateCount} possible match(es) detected (different query or section).`}
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 8 }}>
                      <button
                        type="button"
                        className={`theme-swatch-card ${duplicatePolicy === 'separate_copies' ? 'active' : ''}`}
                        style={{ padding: 10, gap: 3 }}
                        onClick={() => setDuplicatePolicy('separate_copies')}
                      >
                        <div style={{ fontWeight: 600, fontSize: 12.5 }}>
                          Option A: Open separate copies
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                          Recommended — Keeps this task window complete &amp; independent. Existing tabs stay untouched.
                        </div>
                      </button>

                      <button
                        type="button"
                        className={`theme-swatch-card ${duplicatePolicy === 'skip_existing' ? 'active' : ''}`}
                        style={{ padding: 10, gap: 3 }}
                        onClick={() => setDuplicatePolicy('skip_existing')}
                      >
                        <div style={{ fontWeight: 600, fontSize: 12.5 }}>
                          Option B: Skip already-open tabs
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                          Opens only the {Math.max(0, selectedSavedTabs.length - selectedExactDupCount)} missing tabs. Existing tabs stay in their windows.
                        </div>
                      </button>

                      {preflight.exactDuplicateCount > 0 && (
                        <button
                          type="button"
                          className={`theme-swatch-card ${duplicatePolicy === 'reassemble_window' ? 'active' : ''}`}
                          style={{ padding: 10, gap: 3 }}
                          onClick={() => setDuplicatePolicy('reassemble_window')}
                        >
                          <div style={{ fontWeight: 600, fontSize: 12.5 }}>
                            Option C: Re-assemble window
                          </div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                            Explicitly gathers {selectedExactDupCount} open matching tab(s) + opens missing tabs into one clean window.
                          </div>
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* Search & Select All / Deselect All Bar */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                  <div style={{ position: 'relative', flex: 1, minWidth: 180 }}>
                    <Search size={13} style={{ position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                    <input
                      type="search"
                      className="input"
                      style={{ paddingLeft: 28, paddingTop: 5, paddingBottom: 5, fontSize: 12.5 }}
                      placeholder="Filter saved tabs or threads..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      aria-label="Filter saved tabs in restore preview"
                    />
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-xs"
                      onClick={() =>
                        setSelectedTabIds(new Set(preflight?.inspectedTabs.map((i) => i.tab.id) ?? []))
                      }
                    >
                      Select all
                    </button>
                    <button type="button" className="btn btn-xs" onClick={() => setSelectedTabIds(new Set())}>
                      Deselect all
                    </button>
                  </div>
                </div>

                {/* Thread-Grouped Tab Inspection List */}
                {loadingPreflight ? (
                  <div style={{ padding: 20, fontSize: 12.5, color: 'var(--text-secondary)' }}>
                    Inspecting open browser windows and URLs...
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {groupedByThread.map((grp) => {
                      const collapsed = collapsedThreads.has(grp.threadName);
                      const checkedInGroup = grp.items.filter((i) => selectedTabIds.has(i.tab.id)).length;

                      return (
                        <div key={grp.threadName} className="surface-card" style={{ padding: 10 }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <input
                                type="checkbox"
                                checked={grp.items.length > 0 && checkedInGroup === grp.items.length}
                                onChange={() => toggleThreadSelection(grp.items)}
                                aria-label={`Select thread ${grp.threadName}`}
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  setCollapsedThreads((prev) => {
                                    const next = new Set(prev);
                                    if (next.has(grp.threadName)) next.delete(grp.threadName);
                                    else next.add(grp.threadName);
                                    return next;
                                  })
                                }
                                style={{ border: 'none', background: 'transparent', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 600, fontSize: 13 }}
                              >
                                {collapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                                <Layers size={13} color="var(--accent)" />
                                <span>{grp.threadName}</span>
                              </button>
                              <span className="pill">{checkedInGroup}/{grp.items.length}</span>
                            </div>
                          </div>

                          {!collapsed && (
                            <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 5 }}>
                              {grp.items.map((item) => {
                                const override = perTabDupOverride[item.tab.id];
                                const effectiveSkip =
                                  override === 'skip' ||
                                  (override !== 'open_copy' &&
                                    duplicatePolicy === 'skip_existing' &&
                                    Boolean(item.exactMatch));

                                return (
                                  <div
                                    key={item.tab.id}
                                    style={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'space-between',
                                      gap: 8,
                                      padding: '6px 8px',
                                      borderRadius: 6,
                                      background: !item.validUrl ? 'var(--danger-bg)' : 'var(--bg-hover)'
                                    }}
                                  >
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: 1 }}>
                                      <input
                                        type="checkbox"
                                        checked={selectedTabIds.has(item.tab.id)}
                                        onChange={() => toggleTab(item.tab.id)}
                                        aria-label={`Select ${item.tab.title}`}
                                      />
                                      <div style={{ minWidth: 0, flex: 1 }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                                          {item.tab.pinned && <Pin size={11} color="var(--accent)" />}
                                          <span style={{ fontSize: 12.5, fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                            {item.tab.title}
                                          </span>
                                          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                                            #{item.tab.position + 1} · {extractDomain(item.tab.url)}
                                          </span>
                                        </div>

                                        {!item.validUrl && (
                                          <div style={{ fontSize: 11, color: 'var(--danger-text)', marginTop: 2 }}>
                                            Unsupported: {item.invalidReason}
                                          </div>
                                        )}

                                        {item.exactMatch && (
                                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: 'var(--warning-text)', marginTop: 2, flexWrap: 'wrap' }}>
                                            <span>
                                              Open in Window {item.exactMatch.windowIndex}
                                            </span>
                                            {item.exactMatch.chromeTabId !== undefined && (
                                              <button
                                                type="button"
                                                className="btn btn-xs"
                                                style={{ padding: '1px 6px', fontSize: 10.5 }}
                                                onClick={() =>
                                                  void focusLiveChromeTab(
                                                    item.exactMatch!.chromeTabId!,
                                                    item.exactMatch!.windowId
                                                  )
                                                }
                                              >
                                                Show existing tab
                                              </button>
                                            )}
                                            <button
                                              type="button"
                                              className="btn btn-xs"
                                              style={{ padding: '1px 6px', fontSize: 10.5 }}
                                              onClick={() =>
                                                setPerTabDupOverride((prev) => ({
                                                  ...prev,
                                                  [item.tab.id]: effectiveSkip ? 'open_copy' : 'skip'
                                                }))
                                              }
                                            >
                                              {effectiveSkip ? 'Skip (click to open copy)' : 'Open copy (click to skip)'}
                                            </button>
                                          </div>
                                        )}

                                        {item.possibleMatch && (
                                          <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2 }}>
                                            Possible match open in Window {item.possibleMatch.windowIndex} (different params/section)
                                          </div>
                                        )}
                                      </div>
                                    </div>

                                    {item.validUrl && (
                                      <button
                                        type="button"
                                        className="btn btn-ghost btn-xs"
                                        onClick={() => void openSavedTab(item.tab)}
                                        title="Open this tab individually"
                                      >
                                        <ExternalLink size={12} />
                                      </button>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* New Related Unsaved Live Tabs (Off by Default) */}
                {preflight && preflight.newRelatedLiveTabs.length > 0 && (
                  <div className="surface-card" style={{ padding: 10, borderStyle: 'dashed' }}>
                    <button
                      type="button"
                      onClick={() => setShowNewRelated((v) => !v)}
                      style={{ border: 'none', background: 'transparent', width: '100%', textAlign: 'left', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontWeight: 600, fontSize: 12.5 }}
                    >
                      <span>New related tabs detected ({preflight.newRelatedLiveTabs.length}) · Off by default</span>
                      <span>{showNewRelated ? 'Hide' : 'Review'}</span>
                    </button>
                    {showNewRelated && (
                      <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
                        {preflight.newRelatedLiveTabs.map((lt) => (
                          <label key={lt.url} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, cursor: 'pointer' }}>
                            <input
                              type="checkbox"
                              checked={includedNewLiveUrls.has(lt.url)}
                              onChange={(e) => {
                                setIncludedNewLiveUrls((prev) => {
                                  const next = new Set(prev);
                                  if (e.target.checked) next.add(lt.url);
                                  else next.delete(lt.url);
                                  return next;
                                });
                              }}
                            />
                            <span>{lt.title}</span>
                            <span style={{ color: 'var(--text-muted)' }}>({extractDomain(lt.url)})</span>
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Summary Status Banner */}
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  Strategy: <strong>{groupingStrategy === 'preserve_grouping' ? 'New window + Native Tab Groups' : groupingStrategy === 'plain_tabs' ? 'New window + Plain tabs' : 'Recreate original windows'}</strong>
                </div>
              </div>

              <div className="modal-footer" style={{ flexShrink: 0, justifyContent: 'space-between' }}>
                <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                  Unrelated windows stay untouched · Safe checkpoint preserved
                </span>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={closeResumePreflight}>
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={selectedSavedTabs.length === 0 || (selectedAllOpen && !forceSeparateCopyWhenAllOpen && !resumePreflightTarget.existingInterruptedRun)}
                    onClick={() => void handleStartRestore()}
                  >
                    <Play size={14} />
                    {primaryCtaLabel}
                  </button>
                </div>
              </div>
            </>
          )}

          {/* ======================== STAGE 6: PROGRESS SCREEN ======================== */}
          {phase === 'running' && (
            <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div>
                <h2 id="resume-modal-title" className="modal-title" style={{ margin: '0 0 6px' }}>
                  Restoring {workspace.name}
                </h2>
                <div style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>
                  {liveRun
                    ? `${liveRun.createdTabIds.length} of ${liveRun.plannedTabIds.length} tabs opened.`
                    : `Preparing restoration (${selectedSavedTabs.length} tabs)...`}
                </div>
              </div>

              {/* Animated Progress Bar */}
              <div className="progress-track" style={{ height: 8, width: '100%' }}>
                <div
                  className="progress-fill"
                  style={{
                    width: `${
                      liveRun && liveRun.plannedTabIds.length > 0
                        ? Math.round(
                            ((liveRun.createdTabIds.length + liveRun.failedTabs.length + liveRun.skippedTabIds.length) /
                              liveRun.plannedTabIds.length) *
                              100
                          )
                        : 10
                    }%`
                  }}
                />
              </div>

              {liveRun?.currentTabTitle && (
                <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                  Current operation: <strong>Opening {liveRun.currentTabTitle}</strong>
                </div>
              )}

              {/* Per-Thread Progress */}
              {groupedByThread.length > 0 && (
                <div className="surface-card" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {groupedByThread.map((grp) => {
                    const createdSet = new Set(liveRun?.createdTabIds.map((c) => c.savedTabId) ?? []);
                    const chosenInGrp = grp.items.filter((i) => selectedTabIds.has(i.tab.id));
                    if (chosenInGrp.length === 0) return null;
                    const doneInGrp = chosenInGrp.filter((i) => createdSet.has(i.tab.id)).length;
                    return (
                      <div key={grp.threadName} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
                        <span>{grp.threadName}</span>
                        <span className="mono">{doneInGrp}/{chosenInGrp.length}</span>
                      </div>
                    );
                  })}
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => {
                    if (liveRun?.id) stopActiveRestoreRun(liveRun.id);
                  }}
                >
                  <Square size={13} />
                  Stop opening remaining tabs
                </button>
              </div>
            </div>
          )}

          {/* ======================== STAGE 7: COMPLETION / PARTIAL / FAILED ======================== */}
          {phase === 'summary' && completedRun && (
            <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 14, overflowY: 'auto' }}>
              {completedRun.status === 'completed' && (
                <div className="banner banner-success" style={{ marginBottom: 0, flexDirection: 'column', alignItems: 'flex-start', gap: 6 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <CheckCircle2 size={18} color="var(--accent)" />
                    <strong style={{ fontSize: 16 }}>You&rsquo;re back in your workspace.</strong>
                  </div>
                  <div style={{ fontSize: 13 }}>
                    {completedRun.createdTabIds.length} of {completedRun.plannedTabIds.length} tabs were created successfully
                    {completedRun.skippedTabIds.length > 0
                      ? ` (${completedRun.skippedTabIds.length} existing open tab(s) skipped)`
                      : ''}.
                  </div>
                </div>
              )}

              {completedRun.status === 'partial' && (
                <div className="banner banner-warning" style={{ marginBottom: 0, flexDirection: 'column', alignItems: 'flex-start', gap: 6 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <AlertTriangle size={18} />
                    <strong style={{ fontSize: 16 }}>Your workspace is almost ready.</strong>
                  </div>
                  <div style={{ fontSize: 13 }}>
                    {completedRun.createdTabIds.length} of {completedRun.plannedTabIds.length} tabs were created. {completedRun.failedTabs.length} failed:
                  </div>
                </div>
              )}

              {(completedRun.status === 'failed' || completedRun.status === 'interrupted') && (
                <div className="banner banner-danger" style={{ marginBottom: 0, flexDirection: 'column', alignItems: 'flex-start', gap: 6 }}>
                  <strong style={{ fontSize: 16 }}>We couldn&rsquo;t restore this task.</strong>
                  <div style={{ fontSize: 13 }}>
                    Your original checkpoint and notes remain completely intact.
                  </div>
                </div>
              )}

              {completedRun.status === 'cancelled' && (
                <div className="banner banner-info" style={{ marginBottom: 0, flexDirection: 'column', alignItems: 'flex-start', gap: 6 }}>
                  <strong style={{ fontSize: 15 }}>Restoration stopped safely.</strong>
                  <div style={{ fontSize: 13 }}>
                    {completedRun.createdTabIds.length} tabs have already opened. They will remain open; Context will not automatically close them.
                  </div>
                </div>
              )}

              {completedRun.chromeGroupsUnavailableReason && (
                <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                  Note: {completedRun.chromeGroupsUnavailableReason}
                </div>
              )}

              {completedRun.failedTabs.length > 0 && (
                <div className="surface-card" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <strong style={{ fontSize: 12.5 }}>Tabs needing attention:</strong>
                  {completedRun.failedTabs.map((ft) => (
                    <div key={`${ft.savedTabId}-${ft.url}`} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, fontSize: 12 }}>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontWeight: 600 }}>{ft.title}</div>
                        <div style={{ color: 'var(--danger-text)', fontSize: 11.5 }}>{ft.message}</div>
                      </div>
                      {ft.url && (
                        <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                          <a
                            href={ft.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn btn-xs btn-primary"
                            style={{ textDecoration: 'none' }}
                          >
                            <ExternalLink size={11} />
                            Open tab
                          </a>
                          <button
                            type="button"
                            className="btn btn-xs"
                            onClick={() => {
                              void navigator.clipboard?.writeText(ft.url);
                              showToast('Copied URL to clipboard');
                            }}
                          >
                            <Copy size={11} />
                            Copy URL
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {completedRun.threadVerificationReport && completedRun.threadVerificationReport.length > 0 && (
                <div className="surface-card" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <strong style={{ fontSize: 12.5 }}>Thread &amp; Tab Group Verification Report</strong>
                  <div className="verification-list">
                    {completedRun.threadVerificationReport.map((tr) => (
                      <div key={tr.threadId} className="verification-row">
                        <div style={{ minWidth: 0 }}>
                          <strong>{tr.threadName}</strong>
                          {tr.color && (
                            <span className="badge" style={{ marginLeft: 6, fontSize: 10.5 }}>
                              {tr.color}
                            </span>
                          )}
                          <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                            {tr.note}
                          </div>
                        </div>
                        <span
                          className={`pill-status ${tr.status === 'verified' ? 'status-active' : tr.status === 'partial' ? 'status-paused' : ''}`}
                        >
                          {tr.status === 'verified'
                            ? 'Group verified'
                            : tr.status === 'plain_tabs'
                              ? 'Plain tabs'
                              : tr.status === 'unavailable'
                                ? 'Metadata preserved'
                                : 'Partial'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="surface-card" style={{ padding: 12, fontSize: 12.5, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                <div>Opened: <strong>{completedRun.createdTabIds.length}</strong></div>
                <div>Skipped: <strong>{completedRun.skippedTabIds.length}</strong></div>
                <div>Policy: <strong>{completedRun.duplicatePolicy === 'skip_existing' ? 'Skip duplicates' : 'Separate copies'}</strong></div>
                <div>Window(s): <strong>{completedRun.targetWindowIds.length}</strong></div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' }}>
                {completedRun.failedTabs.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void handleRetryFailed()}
                  >
                    <RotateCcw size={13} />
                    {completedRun.status === 'failed' ? 'Try again' : 'Retry failed tabs'}
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    closeResumePreflight();
                    setActiveNav('workspaces');
                    setActiveWorkspaceId(workspace.id);
                    setActiveWorkspaceDetailTab('overview');
                  }}
                >
                  View task context
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={closeResumePreflight}
                >
                  Continue working
                  <ArrowRight size={13} />
                </button>
              </div>
            </div>
          )}
        </motion.div>
      </motion.div>
  );
};
