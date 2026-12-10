import React, { useState } from 'react';
import { X } from 'lucide-react';
import { LiveTab } from '../types';
import { getTabSelectionKey } from '../../grouping/similarity';
import { TabRow } from './TabRow';

interface AddTabsModalProps {
  open: boolean;
  workspaceName: string;
  liveTabs: LiveTab[];
  existingUrls: Set<string>;
  onClose: () => void;
  onAdd: (tabs: LiveTab[]) => Promise<void>;
}

const AddTabsModalContent: React.FC<Omit<AddTabsModalProps, 'open'>> = ({
  workspaceName,
  liveTabs,
  existingUrls,
  onClose,
  onAdd
}) => {
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set());
  const availableTabs = liveTabs.filter((t) => !t.isInternal && !existingUrls.has(t.url));

  const toggle = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleAdd = async () => {
    const picked = availableTabs.filter((t) => selectedKeys.has(getTabSelectionKey(t)));
    if (picked.length === 0) return;
    await onAdd(picked);
    onClose();
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="add-tabs-title">
      <div className="modal">
        <div className="modal-header">
          <h2 id="add-tabs-title" className="modal-title">
            Add open tabs to {workspaceName}
          </h2>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>
        <div className="modal-body">
          {availableTabs.length === 0 ? (
            <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
              All currently open web tabs are already in this workspace.
            </p>
          ) : (
            <div className="tab-list" style={{ maxHeight: 320, overflowY: 'auto' }}>
              {availableTabs.map((tab) => {
                const key = getTabSelectionKey(tab);
                return (
                  <TabRow
                    key={key}
                    title={tab.title}
                    url={tab.url}
                    faviconUrl={tab.faviconUrl}
                    pinned={tab.pinned}
                    selectable
                    selected={selectedKeys.has(key)}
                    onToggleSelect={() => toggle(key)}
                  />
                );
              })}
            </div>
          )}
        </div>
        <div className="modal-footer">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={selectedKeys.size === 0}
            onClick={handleAdd}
          >
            Add {selectedKeys.size > 0 ? `${selectedKeys.size} tab${selectedKeys.size === 1 ? '' : 's'}` : 'tabs'}
          </button>
        </div>
      </div>
    </div>
  );
};

export const AddTabsModal: React.FC<AddTabsModalProps> = ({ open, ...rest }) => {
  if (!open) return null;
  return <AddTabsModalContent {...rest} />;
};
