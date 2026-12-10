import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  FolderKanban,
  Layers,
  Palette,
  PauseCircle,
  Search,
  ShieldCheck,
  X
} from 'lucide-react';
import { useContextApp } from '../hooks/useContextApp';
import { focusLiveChromeTab } from '../../browser/chromeClient';
import { extractDomain } from '../../utils/url';

type SearchScope = 'all' | 'live' | 'workspaces' | 'notes' | 'actions';

interface CommandItem {
  id: string;
  category: string;
  title: string;
  subtitle: string;
  scope: Exclude<SearchScope, 'all'>;
  onSelect: () => void;
}

export const CommandPalette: React.FC = () => {
  const { commandPaletteOpen, setCommandPaletteOpen } = useContextApp();

  return (
    <AnimatePresence>
      {commandPaletteOpen && (
        <CommandPaletteDialog key="palette-open" onClose={() => setCommandPaletteOpen(false)} />
      )}
    </AnimatePresence>
  );
};

const CommandPaletteDialog: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const {
    store,
    liveTabs,
    grouping,
    resolvedTheme,
    setActiveNav,
    setActiveWorkspaceId,
    setActiveWorkspaceDetailTab,
    openResumePreflight,
    updateSettings,
    showToast
  } = useContextApp();

  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<SearchScope>('all');
  const [selectedIndex, setSelectedIndex] = useState(0);

  const items: CommandItem[] = useMemo(() => {
    const out: CommandItem[] = [];

    // 1. Saved Workspaces & Resumption Brief Notes
    for (const ws of store.workspaces) {
      out.push({
        id: `ws-${ws.id}`,
        category: 'Workspace',
        title: ws.name,
        subtitle: ws.nextStep
          ? `Next step: ${ws.nextStep}`
          : ws.contextNote || `${ws.tabs.length} saved tabs`,
        scope: 'workspaces',
        onSelect: () => {
          setActiveNav('workspaces');
          setActiveWorkspaceId(ws.id);
          setActiveWorkspaceDetailTab('overview');
          onClose();
        }
      });

      if (ws.contextNote || ws.nextStep) {
        out.push({
          id: `note-${ws.id}`,
          category: 'Brief Note',
          title: `${ws.name} — Brief`,
          subtitle: `${ws.contextNote} ${ws.nextStep}`.trim(),
          scope: 'notes',
          onSelect: () => {
            setActiveNav('workspaces');
            setActiveWorkspaceId(ws.id);
            setActiveWorkspaceDetailTab('overview');
            onClose();
          }
        });
      }

      for (const tab of ws.tabs.slice(0, 20)) {
        out.push({
          id: `stab-${ws.id}-${tab.id}`,
          category: `Saved in ${ws.name}`,
          title: tab.title,
          subtitle: tab.url,
          scope: 'workspaces',
          onSelect: () => {
            setActiveNav('workspaces');
            setActiveWorkspaceId(ws.id);
            setActiveWorkspaceDetailTab('overview');
            onClose();
          }
        });
      }
    }

    // 2. Live AutoGroups & Open Tabs
    for (const grp of grouping.groups) {
      out.push({
        id: `grp-${grp.id}`,
        category: 'Live Cluster',
        title: grp.name,
        subtitle: `${grp.tabs.length} tabs · ${grp.reason}`,
        scope: 'live',
        onSelect: () => {
          setActiveNav('current-tabs');
          onClose();
        }
      });
    }

    for (const tab of liveTabs) {
      out.push({
        id: `ltab-${tab.windowId}-${tab.chromeTabId ?? tab.position}-${tab.url}`,
        category: `Window ${tab.windowIndex} Tab`,
        title: tab.title,
        subtitle: extractDomain(tab.url) || tab.url,
        scope: 'live',
        onSelect: () => {
          onClose();
          if (typeof tab.chromeTabId === 'number') {
            void focusLiveChromeTab(tab.chromeTabId, tab.windowId).then((focused) => {
              if (!focused) showToast(`Open tab: ${tab.title}`);
            });
          } else {
            setActiveNav('current-tabs');
          }
        }
      });
    }

    // 3. Quick Commands / Actions (including Resume Task commands)
    if (store.workspaces.length > 0) {
      const latestWs = [...store.workspaces].sort((a, b) => b.updatedAt - a.updatedAt)[0];
      out.push({
        id: 'act-resume-last',
        category: 'Resume Task',
        title: `Resume last task: ${latestWs.name}`,
        subtitle: `Open preflight restore for ${latestWs.tabs.length} tabs`,
        scope: 'actions',
        onSelect: () => {
          onClose();
          openResumePreflight(latestWs);
        }
      });
      if (latestWs.checkpoints && latestWs.checkpoints.length > 0) {
        const latestCp = latestWs.checkpoints[0];
        out.push({
          id: 'act-restore-latest-cp',
          category: 'Resume Task',
          title: `Restore latest checkpoint: ${latestWs.name}`,
          subtitle: `${latestCp.label} (${latestCp.tabs.length} tabs)`,
          scope: 'actions',
          onSelect: () => {
            onClose();
            openResumePreflight(latestWs, { initialCheckpointId: latestCp.id });
          }
        });
      }
    }

    out.push({
      id: 'act-toggle-discovery',
      category: 'Action',
      title: store.settings.discoveryPaused ? 'Resume live browser discovery' : 'Pause live browser discovery',
      subtitle: 'Privacy & Performance control',
      scope: 'actions',
      onSelect: () => {
        void updateSettings({ discoveryPaused: !store.settings.discoveryPaused });
        onClose();
      }
    });
    out.push({
      id: 'act-toggle-theme',
      category: 'Action',
      title: `Switch to ${resolvedTheme === 'dark' ? 'Light' : 'Dark'} mode`,
      subtitle: `Current palette: ${store.settings.themePalette}`,
      scope: 'actions',
      onSelect: () => {
        void updateSettings({ theme: resolvedTheme === 'dark' ? 'light' : 'dark' });
        onClose();
      }
    });
    out.push({
      id: 'act-open-recovery',
      category: 'Navigate',
      title: 'Open Recovery & Local Backup Center',
      subtitle: `${store.recoveryRecords.length} snapshots & deleted items available`,
      scope: 'actions',
      onSelect: () => {
        setActiveNav('recovery');
        onClose();
      }
    });

    return out;
  }, [
    grouping.groups,
    liveTabs,
    openResumePreflight,
    resolvedTheme,
    setActiveNav,
    setActiveWorkspaceDetailTab,
    setActiveWorkspaceId,
    onClose,
    showToast,
    store.recoveryRecords.length,
    store.settings.discoveryPaused,
    store.settings.themePalette,
    store.workspaces,
    updateSettings
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items
      .filter((item) => (scope === 'all' ? true : item.scope === scope))
      .filter((item) => {
        if (!q) return true;
        return (
          item.title.toLowerCase().includes(q) ||
          item.subtitle.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q)
        );
      })
      .slice(0, 18);
  }, [items, query, scope]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) =>
        filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0
      );
      return;
    }
    if (e.key === 'Enter' && filtered[selectedIndex]) {
      e.preventDefault();
      filtered[selectedIndex].onSelect();
    }
  };

  return (
    <motion.div
      className="command-palette-backdrop"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.14 }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Global Search and Command Palette"
    >
      <motion.div
        className="command-palette"
        initial={{ opacity: 0, y: 12, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 8, scale: 0.98 }}
        transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="command-input-row">
          <Search size={16} color="var(--text-muted)" />
          <input
            autoFocus
            type="text"
            className="command-input"
            placeholder="Search workspaces, Next step notes, open tabs, or commands..."
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            aria-label="Search workspaces, notes, open tabs, or commands"
          />
          <button
            type="button"
            className="btn btn-xs"
            onClick={onClose}
            aria-label="Close search"
          >
            <X size={13} />
          </button>
        </div>

        <div className="command-scopes">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'workspaces', label: 'Workspaces' },
              { id: 'live', label: 'Live Tabs' },
              { id: 'notes', label: 'Brief Notes' },
              { id: 'actions', label: 'Actions' }
            ] as Array<{ id: SearchScope; label: string }>
          ).map((s) => (
            <button
              key={s.id}
              type="button"
              className={`seg-tab ${scope === s.id ? 'active' : ''}`}
              style={{ padding: '4px 10px', fontSize: 11.5 }}
              onClick={() => {
                setScope(s.id);
                setSelectedIndex(0);
              }}
            >
                  {s.label}
                </button>
              ))}
            </div>

            <div className="command-results">
              {filtered.length === 0 ? (
                <div style={{ padding: 24, textAlign: 'center', fontSize: 13, color: 'var(--text-secondary)' }}>
                  No matching tabs, workspaces, or notes found. Try switching filter scope above.
                </div>
              ) : (
                filtered.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`command-item ${idx === selectedIndex ? 'active' : ''}`}
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onClick={item.onSelect}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        {item.scope === 'workspaces' && <FolderKanban size={13} color="var(--accent)" />}
                        {item.scope === 'live' && <Layers size={13} color="var(--accent)" />}
                        {item.scope === 'notes' && <ShieldCheck size={13} color="var(--amber)" />}
                        {item.scope === 'actions' &&
                          (item.id.includes('theme') ? (
                            <Palette size={13} color="var(--accent)" />
                          ) : (
                            <PauseCircle size={13} color="var(--accent)" />
                          ))}
                        <span style={{ fontWeight: 600, fontSize: 13 }}>{item.title}</span>
                      </div>
                      <div
                        style={{
                          fontSize: 11.5,
                          color: 'var(--text-secondary)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          marginTop: 2
                        }}
                      >
                        {item.subtitle}
                      </div>
                    </div>
                    <span className="pill" style={{ flexShrink: 0 }}>
                      {item.category}
                      <ArrowRight size={11} />
                    </span>
                  </button>
                ))
              )}
            </div>

            <div className="command-footer">
              <span>Arrows: Navigate · Enter: Open / Focus · Esc: Close</span>
              <span>Local-only instant index</span>
            </div>
          </motion.div>
        </motion.div>
  );
};
