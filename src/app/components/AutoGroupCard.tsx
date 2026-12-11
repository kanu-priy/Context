import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  Check,
  Chrome,
  EyeOff,
  FolderPlus,
  Info,
  Lock,
  Merge,
  Pencil,
  Scissors,
  Unlock,
  X
} from 'lucide-react';
import { AutoGroup, LiveTab } from '../types';
import { getTabSelectionKey } from '../../grouping/similarity';
import { TabRow } from './TabRow';

interface AutoGroupCardProps {
  group: AutoGroup;
  otherGroups: AutoGroup[];
  selectedTabKeys: Set<string>;
  isInspected?: boolean;
  onInspect?: (group: AutoGroup) => void;
  onToggleSelectTab: (key: string) => void;
  onSelectGroupTabs: (group: AutoGroup) => void;
  onSaveGroup: (group: AutoGroup) => void;
  onRenameGroup: (group: AutoGroup, newName: string) => Promise<void>;
  onToggleLock: (group: AutoGroup) => Promise<void>;
  onSplitGroup: (group: AutoGroup) => Promise<void>;
  onDismissGroup?: (group: AutoGroup) => Promise<void>;
  onMergeInto: (source: AutoGroup, target: AutoGroup) => Promise<void>;
  onReassignTab: (tab: LiveTab, targetGroupName: string) => Promise<void>;
  onExcludeTab?: (tab: LiveTab) => Promise<void>;
  onExcludeDomain: (domain: string) => Promise<void>;
  onApplyToChrome: (group: AutoGroup) => Promise<void>;
}

export const AutoGroupCard: React.FC<AutoGroupCardProps> = ({
  group,
  otherGroups,
  selectedTabKeys,
  isInspected = false,
  onInspect,
  onToggleSelectTab,
  onSelectGroupTabs,
  onSaveGroup,
  onRenameGroup,
  onToggleLock,
  onSplitGroup,
  onDismissGroup,
  onMergeInto,
  onReassignTab,
  onExcludeTab,
  onExcludeDomain,
  onApplyToChrome
}) => {
  const [renaming, setRenaming] = useState(false);
  const [nameDraft, setNameDraft] = useState(group.name);
  const [mergeTargetId, setMergeTargetId] = useState('');

  const handleSaveRename = async () => {
    if (!nameDraft.trim()) return;
    await onRenameGroup(group, nameDraft.trim());
    setRenaming(false);
  };

  return (
    <motion.section
      layout="position"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
      className={`auto-group-card ${group.locked ? 'is-locked' : ''} ${isInspected ? 'inspected' : ''}`}
      aria-label={`Group: ${group.name}`}
    >
      <div className="auto-group-header">
        <div className="auto-group-top-bar">
          <div style={{ flex: '1 1 240px', minWidth: 0 }}>
            {renaming ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, maxWidth: 420 }}>
                <input
                  type="text"
                  className="input"
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  aria-label={`Rename ${group.name}`}
                  autoFocus
                />
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => void handleSaveRename()}
                >
                  <Check size={13} />
                  Save
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    setNameDraft(group.name);
                    setRenaming(false);
                  }}
                  aria-label="Cancel rename"
                >
                  <X size={13} />
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <h3 className="suggestion-title" style={{ margin: 0 }}>{group.name}</h3>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ padding: '2px 5px' }}
                  onClick={() => {
                    setNameDraft(group.name);
                    setRenaming(true);
                  }}
                  aria-label={`Rename group ${group.name}`}
                  title="Rename group"
                >
                  <Pencil size={12} />
                </button>

                <span className="badge">{group.tabs.length} tabs</span>
                <span className={`badge ${group.confidence === 'high' ? 'badge-done' : ''}`}>
                  {group.confidence === 'high' ? 'High confidence' : 'Suggested'}
                </span>
                {group.locked && (
                  <span className="badge badge-warning" title="Locked against automatic regrouping">
                    <Lock size={10} style={{ verticalAlign: 'middle', marginRight: 3 }} />
                    Locked
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="auto-group-actions">
          {onInspect && (
            <button
              type="button"
              className={`btn btn-xs ${isInspected ? 'btn-primary' : ''}`}
              onClick={() => onInspect(group)}
              title="Inspect why these tabs belong together"
            >
              <Info size={12} />
              Inspect
            </button>
          )}
          <button
            type="button"
            className="btn btn-xs"
            onClick={() => void onToggleLock(group)}
            title={group.locked ? 'Unlock group' : 'Lock group so automatic updates never rearrange it'}
          >
            {group.locked ? <Unlock size={12} /> : <Lock size={12} />}
            {group.locked ? 'Unlock' : 'Lock'}
          </button>

          <button
            type="button"
            className="btn btn-xs"
            onClick={() => void onSplitGroup(group)}
            title="Move tabs back to Unsorted"
          >
            <Scissors size={12} />
            Split
          </button>

          {onDismissGroup && !group.locked && (
            <button
              type="button"
              className="btn btn-xs"
              onClick={() => void onDismissGroup(group)}
              title="Dismiss this suggestion to Unsorted"
            >
              <EyeOff size={12} />
              Dismiss
            </button>
          )}

          {otherGroups.length > 0 && (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <select
                className="select"
                style={{ padding: '4px 20px 4px 8px', fontSize: 11.5 }}
                value={mergeTargetId}
                aria-label={`Merge ${group.name} into another group`}
                onChange={(e) => {
                  const target = otherGroups.find((g) => g.id === e.target.value);
                  setMergeTargetId('');
                  if (target) void onMergeInto(group, target);
                }}
              >
                <option value="">Merge into...</option>
                {otherGroups.map((og) => (
                  <option key={og.id} value={og.id}>
                    {og.name} ({og.tabs.length})
                  </option>
                ))}
              </select>
            </div>
          )}

          <button
            type="button"
            className="btn btn-xs"
            onClick={() => void onApplyToChrome(group)}
            title="Explicitly create a native Chrome Tab Group for these tabs"
          >
            <Chrome size={12} />
            Group in Chrome
          </button>

          <button
            type="button"
            className="btn btn-xs"
            onClick={() => onSelectGroupTabs(group)}
          >
            Select
          </button>

          <button
            type="button"
            className="btn btn-primary btn-xs"
            onClick={() => onSaveGroup(group)}
          >
            <FolderPlus size={12} />
            Save group
            <ArrowRight size={11} className="btn-arrow" />
          </button>
        </div>
        </div>

        {!isInspected && (
          <>
            <p className="suggestion-reason">{group.reason}</p>

            {group.signals.length > 0 && (
              <div className="suggestion-signals" style={{ marginTop: 0 }}>
                {group.signals.map((sig) => (
                  <span key={sig} className="signal-tag">
                    {sig}
                  </span>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      <div className="tab-list" style={{ marginTop: 12 }}>
        {group.tabs.map((tab) => {
          const key = getTabSelectionKey(tab);
          return (
            <TabRow
              key={key}
              title={tab.title}
              url={tab.url}
              faviconUrl={tab.faviconUrl}
              pinned={tab.pinned}
              isDuplicate={tab.isDuplicate}
              selectable
              selected={selectedTabKeys.has(key)}
              onToggleSelect={() => onToggleSelectTab(key)}
              actionSlot={
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <span className="badge" title={`Browser Window ${tab.windowIndex}`}>
                    W{tab.windowIndex}
                  </span>
                  {tab.nativeGroupTitle && (
                    <span className="badge" title="Chrome native tab group">
                      {tab.nativeGroupTitle}
                    </span>
                  )}
                  <select
                    className="select"
                    style={{ padding: '3px 20px 3px 8px', fontSize: 11.5 }}
                    value=""
                    aria-label={`Reassign ${tab.title}`}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (!val) return;
                      if (val === '__EXCLUDE_DOMAIN__') {
                        void onExcludeDomain(tab.domain);
                      } else if (val === '__EXCLUDE_TAB__') {
                        if (onExcludeTab) void onExcludeTab(tab);
                      } else {
                        void onReassignTab(tab, val);
                      }
                    }}
                  >
                    <option value="">Move...</option>
                    <option value="__UNSORTED__">Move to Unsorted</option>
                    {otherGroups.map((og) => (
                      <option key={og.id} value={og.name}>
                        Move to {og.name}
                      </option>
                    ))}
                    {onExcludeTab && <option value="__EXCLUDE_TAB__">Exclude this tab</option>}
                    <option value="__EXCLUDE_DOMAIN__">Exclude {tab.domain}</option>
                  </select>
                </div>
              }
            />
          );
        })}
      </div>

      {otherGroups.length === 0 && (
        <div style={{ display: 'none' }}>
          <Merge size={12} />
        </div>
      )}
    </motion.section>
  );
};
