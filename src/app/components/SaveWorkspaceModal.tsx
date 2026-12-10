import React, { useState } from 'react';
import { ArrowRight, Bookmark, Flag, Layers, X } from 'lucide-react';
import { AutoGroup, LiveTab } from '../types';
import { validateSafeUrl } from '../../utils/url';
import { TabRow } from './TabRow';

interface SaveWorkspaceModalProps {
  open: boolean;
  initialName?: string;
  tabs: LiveTab[];
  groupsToSave?: AutoGroup[];
  saving: boolean;
  onClose: () => void;
  onSave: (payload: {
    name: string;
    contextNote: string;
    nextStep: string;
    tabs: LiveTab[];
    groupsToSave?: AutoGroup[];
    parkAndClose?: boolean;
  }) => Promise<void>;
}

const SaveWorkspaceModalForm: React.FC<Omit<SaveWorkspaceModalProps, 'open'>> = ({
  initialName = '',
  tabs,
  groupsToSave,
  saving,
  onClose,
  onSave
}) => {
  const isMultiThread = Boolean(groupsToSave && groupsToSave.length > 0);
  const [name, setName] = useState(initialName);
  const [contextNote, setContextNote] = useState('');
  const [nextStep, setNextStep] = useState('');
  const [parkAndClose, setParkAndClose] = useState(false);
  const [includedTabs, setIncludedTabs] = useState<LiveTab[]>(tabs);
  const [includedGroups, setIncludedGroups] = useState<AutoGroup[]>(groupsToSave ?? []);
  const [error, setError] = useState<string | null>(null);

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Give this workspace a short, recognizable name.');
      return;
    }
    if (isMultiThread ? includedGroups.length === 0 : includedTabs.length === 0) {
      setError('Keep at least one tab or thread to save a workspace.');
      return;
    }
    setError(null);
    await onSave({
      name: name.trim(),
      contextNote: contextNote.trim(),
      nextStep: nextStep.trim(),
      tabs: includedTabs,
      groupsToSave: isMultiThread ? includedGroups : undefined,
      parkAndClose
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
                onChange={(e) => setName(e.target.value)}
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
                onChange={(e) => setContextNote(e.target.value)}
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
                onChange={(e) => setNextStep(e.target.value)}
              />
              <label
                style={{
                  marginTop: 10,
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
            </div>

            {isMultiThread ? (
              <div className="field-group">
                <span className="field-label">
                  Included threads ({includedGroups.length} threads · {totalTabCount} tabs)
                </span>
                <div className="tab-list" style={{ maxHeight: 190, overflowY: 'auto' }}>
                  {includedGroups.map((g) => (
                    <div key={g.id} className="tab-row">
                      <span className="tab-favicon-fallback" aria-hidden="true">
                        <Layers size={11} />
                      </span>
                      <div className="tab-meta">
                        <div className="tab-title">{g.name}</div>
                        <div className="tab-domain">{g.tabs.length} tabs · {g.reason}</div>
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
                  ))}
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
