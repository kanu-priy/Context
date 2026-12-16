import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  Check,
  CheckSquare,
  Chrome,
  EyeOff,
  FolderPlus,
  Info,
  Lock,
  Merge,
  MoreHorizontal,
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
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [menuOpen]);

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
              <div className="group-title-cluster">
                <h3 className="group-card-title">{group.name}</h3>
                <button
                  type="button"
                  className="btn btn-ghost btn-xs group-rename-trigger"
                  onClick={() => {
                    setNameDraft(group.name);
                    setRenaming(true);
                  }}
                  aria-label={`Rename group ${group.name}`}
                  title="Rename group"
                >
                  <Pencil size={12} />
                </button>

                <span className="group-meta-line">
                  {group.tabs.length} tabs ·{' '}
                  {group.locked
                    ? 'Locked'
                    : group.isConfirmed || group.userModified
                      ? 'Confirmed'
                      : group.confidence === 'high'
                        ? 'High confidence'
                        : 'Suggested'}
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
                className={`btn btn-xs ${isInspected ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => onInspect(group)}
                title="Inspect signals and related workspaces"
              >
                <Info size={13} />
                Inspect
              </button>
            )}

            <button
              type="button"
              className={`btn btn-xs ${group.locked ? 'btn-warning' : 'btn-ghost'}`}
              onClick={() => void onToggleLock(group)}
              title={group.locked ? 'Unlock group' : 'Lock group so automatic updates never rearrange it'}
              aria-label={group.locked ? `Unlock ${group.name}` : `Lock ${group.name}`}
            >
              {group.locked ? <Unlock size={13} /> : <Lock size={13} />}
              {group.locked ? 'Locked' : 'Lock'}
            </button>

            <div className="group-menu-anchor" ref={menuRef}>
              <button
                type="button"
                className="btn btn-xs btn-ghost"
                onClick={() => setMenuOpen((o) => !o)}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                aria-label={`More actions for ${group.name}`}
                title="More group actions"
              >
                <MoreHorizontal size={15} />
              </button>

              {menuOpen && (
                <div className="group-overflow-menu" role="menu">
                  <button
                    type="button"
                    role="menuitem"
                    className="group-menu-item"
                    onClick={() => {
                      setMenuOpen(false);
                      void onApplyToChrome(group);
                    }}
                  >
                    <Chrome size={13} />
                    <span>Group in Chrome</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="group-menu-item"
                    onClick={() => {
                      setMenuOpen(false);
                      onSelectGroupTabs(group);
                    }}
                  >
                    <CheckSquare size={13} />
                    <span>Select group tabs</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="group-menu-item"
                    onClick={() => {
                      setMenuOpen(false);
                      void onSplitGroup(group);
                    }}
                  >
                    <Scissors size={13} />
                    <span>Split back to Unsorted</span>
                  </button>
                  {onDismissGroup && !group.locked && (
                    <button
                      type="button"
                      role="menuitem"
                      className="group-menu-item"
                      onClick={() => {
                        setMenuOpen(false);
                        void onDismissGroup(group);
                      }}
                    >
                      <EyeOff size={13} />
                      <span>Dismiss suggestion</span>
                    </button>
                  )}
                  {otherGroups.length > 0 && (
                    <>
                      <div className="group-menu-divider" />
                      <div className="group-menu-section-label">Merge into</div>
                      {otherGroups.map((og) => (
                        <button
                          key={og.id}
                          type="button"
                          role="menuitem"
                          className="group-menu-item"
                          onClick={() => {
                            setMenuOpen(false);
                            void onMergeInto(group, og);
                          }}
                        >
                          <Merge size={12} />
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {og.name} ({og.tabs.length})
                          </span>
                        </button>
                      ))}
                    </>
                  )}
                </div>
              )}
            </div>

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
          <p className="group-summary-line" title={group.reason}>
            {group.reason}
            {group.signals.length > 0 ? ` · ${group.signals.slice(0, 2).join(' · ')}` : ''}
          </p>
        )}
      </div>

      <div className="group-tab-rows">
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
                  <span className="badge" title={`Open in Chrome Window ${tab.windowIndex}`}>
                    Win {tab.windowIndex}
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
          <span />
        </div>
      )}
    </motion.section>
  );
};
