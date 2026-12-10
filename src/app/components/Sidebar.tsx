import React from 'react';
import {
  ArrowLeft,
  FolderKanban,
  Layers,
  Lock,
  Moon,
  Palette,
  PanelRight,
  Search,
  Settings,
  ShieldCheck,
  Sun
} from 'lucide-react';
import {
  BrowserRuntimeMode,
  NavSection,
  ResolvedThemeMode,
  ThemePalette
} from '../types';
import { ContextLeafLogo, SidebarBotanicalAccent } from './Illustrations';

interface SidebarProps {
  activeNav: NavSection;
  onSelectNav: (nav: NavSection) => void;
  liveTabCount: number;
  workspaceCount: number;
  recoveryCount: number;
  runtimeMode: BrowserRuntimeMode;
  theme: ResolvedThemeMode;
  themePalette: ThemePalette;
  onToggleTheme: () => void;
  onCyclePalette: () => void;
  onOpenCommandPalette: () => void;
  onOpenSidePanel?: () => void;
  onOpenLanding?: () => void;
}

const PALETTE_LABELS: Record<ThemePalette, string> = {
  studio: 'Studio',
  orbit: 'Orbit',
  greenhouse: 'Greenhouse',
  archive: 'Archive'
};

export const Sidebar: React.FC<SidebarProps> = ({
  activeNav,
  onSelectNav,
  liveTabCount,
  workspaceCount,
  recoveryCount,
  runtimeMode,
  theme,
  themePalette,
  onToggleTheme,
  onCyclePalette,
  onOpenCommandPalette,
  onOpenSidePanel,
  onOpenLanding
}) => {
  return (
    <aside className="sidebar" aria-label="Primary navigation">
      <div>
        <div className="brand-lockup" style={{ justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <ContextLeafLogo size={26} />
            <span className="brand-name">Context</span>
          </div>
          {runtimeMode === 'extension' && onOpenSidePanel && (
            <button
              type="button"
              className="btn btn-xs"
              onClick={onOpenSidePanel}
              title="Open docked Chrome Side Panel"
              aria-label="Open docked Chrome Side Panel"
            >
              <PanelRight size={13} />
            </button>
          )}
        </div>

        <button
          type="button"
          className="btn btn-sm"
          onClick={onOpenCommandPalette}
          style={{
            width: '100%',
            justifyContent: 'space-between',
            marginBottom: 12,
            background: 'var(--bg-warm)',
            color: 'var(--text-secondary)'
          }}
          aria-label="Open global search"
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Search size={13} />
            <span>Search...</span>
          </span>
          <span className="mono" style={{ fontSize: 10.5, opacity: 0.75 }}>
            Ctrl+K
          </span>
        </button>

        <nav className="nav-list">
          <button
            type="button"
            className={`nav-item ${activeNav === 'current-tabs' ? 'active' : ''}`}
            onClick={() => onSelectNav('current-tabs')}
            aria-current={activeNav === 'current-tabs' ? 'page' : undefined}
          >
            <span className="nav-item-label">
              <Layers size={16} />
              <span>Current Tabs</span>
            </span>
            <span className="nav-count">{liveTabCount}</span>
          </button>

          <button
            type="button"
            className={`nav-item ${activeNav === 'workspaces' ? 'active' : ''}`}
            onClick={() => onSelectNav('workspaces')}
            aria-current={activeNav === 'workspaces' ? 'page' : undefined}
          >
            <span className="nav-item-label">
              <FolderKanban size={16} />
              <span>My Workspaces</span>
            </span>
            <span className="nav-count">{workspaceCount}</span>
          </button>

          <button
            type="button"
            className={`nav-item ${activeNav === 'recovery' ? 'active' : ''}`}
            onClick={() => onSelectNav('recovery')}
            aria-current={activeNav === 'recovery' ? 'page' : undefined}
          >
            <span className="nav-item-label">
              <ShieldCheck size={16} />
              <span>Recovery</span>
            </span>
            {recoveryCount > 0 && <span className="nav-count">{recoveryCount}</span>}
          </button>

          <button
            type="button"
            className={`nav-item ${activeNav === 'settings' ? 'active' : ''}`}
            onClick={() => onSelectNav('settings')}
            aria-current={activeNav === 'settings' ? 'page' : undefined}
          >
            <span className="nav-item-label">
              <Settings size={16} />
              <span>Settings</span>
            </span>
          </button>
        </nav>
      </div>

      <div className="sidebar-footer">
        <SidebarBotanicalAccent />
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', position: 'relative', zIndex: 1 }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          >
            {theme === 'dark' ? <Sun size={13} /> : <Moon size={13} />}
            <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={onCyclePalette}
            title="Cycle theme palette (Studio / Orbit / Greenhouse / Archive)"
            aria-label="Switch theme palette"
            style={{ flex: 1, justifyContent: 'center' }}
          >
            <Palette size={13} />
            <span>{PALETTE_LABELS[themePalette]}</span>
          </button>
        </div>
        {onOpenLanding && (
          <button
            type="button"
            className="btn btn-sm"
            onClick={onOpenLanding}
            style={{ width: '100%', justifyContent: 'center', position: 'relative', zIndex: 1 }}
          >
            <ArrowLeft size={13} />
            Landing
          </button>
        )}
        {runtimeMode === 'preview' && (
          <div className="preview-badge" role="note">
            <strong>Preview mode:</strong> Simulated browser tabs shown outside Chrome extension runtime.
          </div>
        )}
        <div className="privacy-pill" title="All workspaces and notes stay stored locally on your device.">
          <Lock size={13} color="var(--accent)" />
          <span>Your data stays local</span>
        </div>
        <div className="privacy-motto">Organise. Remember. Resume.</div>
      </div>
    </aside>
  );
};
