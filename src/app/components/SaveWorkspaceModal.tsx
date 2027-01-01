import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Bookmark, Flag, Layers, Sparkles, X } from 'lucide-react';
import { AiSettings, AutoGroup, LiveTab, Workspace } from '../types';
import { formatAiSourceLabel, generateAiCaptureDraft } from '../../ai/aiService';
import { buildDeterministicCaptureDraft } from '../../workspace/workspaceService';
import { validateSafeUrl } from '../../utils/url';
import { TabRow } from './TabRow';

interface SaveWorkspaceModalProps {
  open: boolean;
  initialName?: string;
  tabs: LiveTab[];
  groupsToSave?: AutoGroup[];
  existingWorkspaces?: Workspace[];
  aiSettings?: AiSettings;
  excludedDomains?: string[];
  saving: boolean;
  onClose: () => void;
  onSave: (payload: {
    name: string;
    contextNote: string;
    nextStep: string;
    tabs: LiveTab[];
    groupsToSave?: AutoGroup[];
    parkAndClose?: boolean;
    existingWorkspaceId?: string;
  }) => Promise<void>;
}

const SaveWorkspaceModalForm: React.FC<Omit<SaveWorkspaceModalProps, 'open'>> = ({
  initialName = '',
  tabs,
  groupsToSave,
  existingWorkspaces = [],
  aiSettings,
  excludedDomains = [],
  saving,
  onClose,
  onSave
}) => {
  const isMultiThread = Boolean(groupsToSave && groupsToSave.length > 0);
  const initialDraft = useMemo(
    () =>
      buildDeterministicCaptureDraft(
        isMultiThread ? (groupsToSave ?? []).flatMap((g) => g.tabs) : tabs,
        initialName
      ),
    [groupsToSave, initialName, isMultiThread, tabs]
  );

  const [targetMode, setTargetMode] = useState<'new' | 'existing'>('new');
  const [selectedExistingId, setSelectedExistingId] = useState<string>(existingWorkspaces[0]?.id ?? '');
  const [name, setName] = useState(() => initialName || initialDraft.suggestedName);
  const [contextNote, setContextNote] = useState(() => initialDraft.whereLeftOff);
  const [nextStep, setNextStep] = useState(() => initialDraft.nextStep);
  const nameTouchedRef = useRef(Boolean(initialName.trim()));
  const noteTouchedRef = useRef(false);
  const nextTouchedRef = useRef(false);
  const [parkAndClose, setParkAndClose] = useState(false);
  const [draftingAi, setDraftingAi] = useState(false);
  const [draftHint, setDraftHint] = useState<string | null>(() =>
    initialDraft.whereLeftOff ? 'Auto-prefilled from open tabs — edit anything anytime.' : null
  );
  const [threadDescriptions, setThreadDescriptions] = useState<Array<{ groupName: string; description: string }>>([]);
  const [includedTabs, setIncludedTabs] = useState<LiveTab[]>(tabs);
  const [includedGroups, setIncludedGroups] = useState<AutoGroup[]>(groupsToSave ?? []);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, saving]);

  // Automatically enhance unmodified capture draft when an AI provider is enabled in Settings
  useEffect(() => {
    if (!aiSettings || aiSettings.provider === 'disabled') return;
    const sourceTabs = isMultiThread ? (groupsToSave ?? []).flatMap((g) => g.tabs) : tabs;
    if (sourceTabs.length === 0) return;

    let cancelled = false;
    void generateAiCaptureDraft({
      tabs: sourceTabs,
      groups: isMultiThread ? groupsToSave : undefined,
      fallbackName: initialName || initialDraft.suggestedName,
      aiSettings,
      excludedDomains
    }).then((res) => {
      if (cancelled || res.isFallback) return;
      if (!nameTouchedRef.current && res.suggestedName) setName(res.suggestedName);
      if (!noteTouchedRef.current && res.whereLeftOff) setContextNote(res.whereLeftOff);
      if (!nextTouchedRef.current && res.nextStep) setNextStep(res.nextStep);
      if (res.suggestedThreadDescriptions?.length) {
        setThreadDescriptions(res.suggestedThreadDescriptions);
      }
      setDraftHint(`Auto-drafted with ${formatAiSourceLabel(res.providerUsed)} — edit anything anytime.`);
    });

    return () => {
      cancelled = true;
    };
  }, [aiSettings, excludedDomains, groupsToSave, initialDraft.suggestedName, initialName, isMultiThread, tabs]);

  const totalTabCount = isMultiThread
    ? includedGroups.reduce((acc, g) => acc + g.tabs.length, 0)
    : includedTabs.length;

  const invalidCount = isMultiThread
    ? 0
    : includedTabs.filter((t) => !validateSafeUrl(t.url).valid).length;

  const handleRemoveTab = (indexToRemove: number) => {
    setIncludedTabs((prev) => prev.filter((_, idx) => idx !== indexToRemove));
  };

  const handleRemoveGroup = (groupId: string) => {
    setIncludedGroups((prev) => prev.filter((g) => g.id !== groupId));
  };

  const handleDraftWithAi = async () => {
    const sourceTabs = isMultiThread
      ? includedGroups.flatMap((g) => g.tabs)
      : includedTabs;
    if (sourceTabs.length === 0) return;

    setDraftingAi(true);
    setDraftHint(null);
    try {
      if (aiSettings && aiSettings.provider !== 'disabled') {
        const res = await generateAiCaptureDraft({
          tabs: sourceTabs,
          groups: isMultiThread ? includedGroups : undefined,
          fallbackName: name || initialName,
          aiSettings,
          excludedDomains
        });
        if (!nameTouchedRef.current || !name.trim()) setName(res.suggestedName);
        if (!noteTouchedRef.current || !contextNote.trim()) setContextNote(res.whereLeftOff);
        if (!nextTouchedRef.current || !nextStep.trim()) setNextStep(res.nextStep);
        if (res.suggestedThreadDescriptions?.length) {
          setThreadDescriptions(res.suggestedThreadDescriptions);
        }
        setDraftHint(
          res.isFallback
            ? "Using Context's built-in assistance — your edits are preserved."
            : `Drafted with ${formatAiSourceLabel(res.providerUsed)} from cleaned tab info.`
        );
      } else {
        const det = await generateAiCaptureDraft({
          tabs: sourceTabs,
          groups: isMultiThread ? includedGroups : undefined,
          fallbackName: name || initialName,
          aiSettings: { provider: 'disabled', externalConsentGranted: false },
          excludedDomains
        });
        if (!nameTouchedRef.current || !name.trim()) setName(det.suggestedName);
        if (!noteTouchedRef.current || !contextNote.trim()) setContextNote(det.whereLeftOff);
        if (!nextTouchedRef.current || !nextStep.trim()) setNextStep(det.nextStep);
        if (det.suggestedThreadDescriptions?.length) {
          setThreadDescriptions(det.suggestedThreadDescriptions);
        }
        setDraftHint("Prefilled using Context's built-in smart assistance.");
      }
    } finally {
      setDraftingAi(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (targetMode === 'new' && !name.trim()) {
      setError('Give this workspace a short, recognizable name.');
      return;
    }
    if (targetMode === 'existing' && !selectedExistingId) {
      setError('Choose an existing workspace to append these tabs to.');
      return;
    }
    if (isMultiThread ? includedGroups.length === 0 : includedTabs.length === 0) {
      setError('Keep at least one tab or thread to save a workspace.');
      return;
    }
    setError(null);
    await onSave({
      name: name.trim() || 'Updated Workspace',
      contextNote: contextNote.trim(),
      nextStep: nextStep.trim(),
      tabs: includedTabs,
      groupsToSave: isMultiThread ? includedGroups : undefined,
      parkAndClose,
      ...(targetMode === 'existing' ? { existingWorkspaceId: selectedExistingId } : {})
    });
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="save-modal-title">
      <div className="modal">
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="brief-icon-dot" aria-hidden="true">
              <Bookmark size={14} />
            </span>
            <h2 id="save-modal-title" className="modal-title">
              {isMultiThread ? 'Save groups as workspace' : 'Save workspace'}
            </h2>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onClose}
            aria-label="Close save dialog"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          <div className="modal-body">
            {error && (
              <div className="banner banner-danger" style={{ marginBottom: 0 }}>
                {error}
              </div>
            )}

            {invalidCount > 0 && (
              <div className="banner banner-warning" style={{ marginBottom: 0 }}>
                {invalidCount} selected tab{invalidCount === 1 ? ' uses' : 's use'} a browser-internal or non-web URL and may not restore directly.
              </div>
            )}

            {existingWorkspaces.length > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <div className="segmented-tabs" role="group" aria-label="Save target">
                  <button
                    type="button"
                    className={`seg-tab ${targetMode === 'new' ? 'active' : ''}`}
                    style={{ padding: '4px 10px', fontSize: 12 }}
                    onClick={() => setTargetMode('new')}
                  >
                    New workspace
                  </button>
                  <button
                    type="button"
                    className={`seg-tab ${targetMode === 'existing' ? 'active' : ''}`}
                    style={{ padding: '4px 10px', fontSize: 12 }}
                    onClick={() => setTargetMode('existing')}
                  >
                    Add to existing ({existingWorkspaces.length})
                  </button>
                </div>

                {targetMode === 'new' && (
                  <button
                    type="button"
                    className="btn btn-xs"
                    disabled={draftingAi || totalTabCount === 0}
                    onClick={() => void handleDraftWithAi()}
                    title="Suggest editable name and notes without overwriting existing text"
                  >
                    <Sparkles size={12} />
                    {draftingAi ? 'Drafting...' : 'Draft with AI'}
                  </button>
                )}
              </div>
            )}

            {existingWorkspaces.length === 0 && (
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn btn-xs"
                  disabled={draftingAi || totalTabCount === 0}
                  onClick={() => void handleDraftWithAi()}
                  title="Suggest editable name and notes without overwriting existing text"
                >
                  <Sparkles size={12} />
                  {draftingAi ? 'Drafting...' : 'Draft with AI'}
                </button>
              </div>
            )}

            {draftHint && (
              <div style={{ fontSize: 12, color: 'var(--accent)', background: 'var(--accent-tint)', padding: '6px 10px', borderRadius: 8 }}>
                {draftHint}
              </div>
            )}

            {targetMode === 'existing' ? (
              <div className="field-group">
                <label htmlFor="existing-ws-select" className="field-label">
                  Add references to existing workspace
                </label>
                <select
                  id="existing-ws-select"
                  className="select"
                  value={selectedExistingId}
                  onChange={(e) => setSelectedExistingId(e.target.value)}
                >
                  {existingWorkspaces.map((ws) => (
                    <option key={ws.id} value={ws.id}>
                      {ws.name} ({ws.tabs.length} saved tabs)
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <>
                <div className="field-group">
                  <label htmlFor="ws-name" className="field-label">
                    Workspace name
                  </label>
                  <input
                    id="ws-name"
                    type="text"
                    className="input"
                    placeholder="e.g., Auth Flow Debugging or Kyoto Trip Plan"
                    value={name}
                    onChange={(e) => {
                      nameTouchedRef.current = true;
                      setName(e.target.value);
                    }}
                    autoFocus
                  />
                </div>

                <div className="brief-field-card">
                  <div className="brief-field-header">
                    <span className="brief-icon-dot" aria-hidden="true">
                      <Flag size={12} />
                    </span>
                    <label htmlFor="ws-context-note" className="field-label">
                      Where I left off
                    </label>
                  </div>
                  <textarea
                    id="ws-context-note"
                    className="textarea"
                    placeholder="What did you finish or figure out? (e.g., Compared PKCE specs and reproduced the timeout bug.)"
                    value={contextNote}
                    onChange={(e) => {
                      noteTouchedRef.current = true;
                      setContextNote(e.target.value);
                    }}
                  />
                </div>

                <div className="brief-field-card">
                  <div className="brief-field-header">
                    <span className="brief-icon-dot" aria-hidden="true">
                      <ArrowRight size={12} />
                    </span>
                    <label htmlFor="ws-next-step" className="field-label">
                      Next step
                    </label>
                  </div>
                  <input
                    id="ws-next-step"
                    type="text"
                    className="input"
                    placeholder="e.g., Patch the retry logic and re-run staging tests."
                    value={nextStep}
                    onChange={(e) => {
                      nextTouchedRef.current = true;
                      setNextStep(e.target.value);
                    }}
                  />
                </div>
              </>
            )}

            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 12.5,
                color: 'var(--text-secondary)',
                cursor: 'pointer'
              }}
            >
              <input
                type="checkbox"
                checked={parkAndClose}
                onChange={(e) => setParkAndClose(e.target.checked)}
              />
              <span>
                Park task: close only these {totalTabCount} saved tab{totalTabCount === 1 ? '' : 's'} after saving (unrelated windows stay open)
              </span>
            </label>

            {isMultiThread ? (
              <div className="field-group">
                <span className="field-label">
                  Included threads ({includedGroups.length} thread{includedGroups.length === 1 ? '' : 's'} · {totalTabCount} tab{totalTabCount === 1 ? '' : 's'})
                </span>
                <div className="tab-list" style={{ maxHeight: 190, overflowY: 'auto' }}>
                  {includedGroups.map((g) => {
                    const aiThreadDesc = threadDescriptions.find(
                      (td) => td.groupName.toLowerCase() === g.name.toLowerCase()
                    )?.description;
                    return (
                      <div key={g.id} className="tab-row">
                        <span className="tab-favicon-fallback" aria-hidden="true">
                          <Layers size={11} />
                        </span>
                        <div className="tab-meta">
                          <div className="tab-title">{g.name}</div>
                          <div className="tab-domain">{g.tabs.length} tabs · {aiThreadDesc || g.reason}</div>
                        </div>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => handleRemoveGroup(g.id)}
                          aria-label={`Remove thread ${g.name}`}
                        >
                          <X size={13} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="field-group">
                <span className="field-label">
                  Selected tabs ({includedTabs.length})
                </span>
                <div className="tab-list" style={{ maxHeight: 190, overflowY: 'auto' }}>
                  {includedTabs.map((tab, idx) => (
                    <TabRow
                      key={`${tab.windowId}-${tab.position}-${tab.url}-${idx}`}
                      title={tab.title}
                      url={tab.url}
                      faviconUrl={tab.faviconUrl}
                      pinned={tab.pinned}
                      isInternal={tab.isInternal}
                      actionSlot={
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => handleRemoveTab(idx)}
                          aria-label={`Remove ${tab.title}`}
                          title="Exclude tab"
                        >
                          <X size={13} />
                        </button>
                      }
                    />
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="modal-footer">
            <button type="button" className="btn" onClick={onClose} disabled={saving}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : 'Save workspace'}
              <ArrowRight size={14} className="btn-arrow" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export const SaveWorkspaceModal: React.FC<SaveWorkspaceModalProps> = ({ open, ...rest }) => {
  if (!open) return null;
  return <SaveWorkspaceModalForm {...rest} />;
};
