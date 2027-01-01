import React, { useState } from 'react';
import { MotionConfig } from 'motion/react';
import { ContextAppProvider, useContextApp } from './hooks/useContextApp';
import { ThemePalette } from './types';
import { Sidebar } from './components/Sidebar';
import { Toast } from './components/Toast';
import { CommandPalette } from './components/CommandPalette';
import { ResumeTaskModal } from './components/ResumeTaskModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OnboardingPage } from './pages/OnboardingPage';
import { CurrentTabsPage } from './pages/CurrentTabsPage';
import { WorkspacesPage } from './pages/WorkspacesPage';
import { RecoveryPage } from './pages/RecoveryPage';
import { SettingsPage } from './pages/SettingsPage';
import { LandingPage } from '../landing/LandingPage';
import '../landing/landing.css';

const PALETTE_ORDER: ThemePalette[] = ['studio', 'orbit', 'greenhouse', 'archive'];

const ContextShell: React.FC = () => {
  const {
    loading,
    storageError,
    store,
    resolvedTheme,
    liveTabs,
    activeNav,
    runtimeMode,
    toastMessage,
    setActiveNav,
    setCommandPaletteOpen,
    openResumePreflight,
    dismissRestoreRun,
    openSidePanel,
    updateSettings,
    completeOnboarding,
    clearToast
  } = useContextApp();

  const interruptedRuns = store.restoreRuns.filter((r) => r.status === 'interrupted');

  const toggleTheme = () => {
    const next = resolvedTheme === 'dark' ? 'light' : 'dark';
    void updateSettings({ theme: next });
  };

  const cyclePalette = () => {
    const idx = PALETTE_ORDER.indexOf(store.settings.themePalette);
    const next = PALETTE_ORDER[(idx + 1) % PALETTE_ORDER.length];
    void updateSettings({ themePalette: next });
  };

  const [showLandingInPreview, setShowLandingInPreview] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    return !params.has('view') && !params.has('workspace');
  });

  const motionReducedPref =
    store.settings.motionMode === 'reduced'
      ? 'always'
      : store.settings.motionMode === 'full'
        ? 'never'
        : 'user';

  if (loading) {
    return (
      <main className="onboarding-wrap">
        <div style={{ color: 'var(--text-secondary)', fontSize: 13.5 }}>
          Loading Context...
        </div>
      </main>
    );
  }

  if (runtimeMode === 'preview' && showLandingInPreview) {
    return (
      <MotionConfig reducedMotion={motionReducedPref}>
        <LandingPage
          theme={resolvedTheme}
          palette={store.settings.themePalette}
          onSelectPalette={(p) => void updateSettings({ themePalette: p })}
          onToggleTheme={toggleTheme}
          onEnterApp={(targetView) => {
            const view = targetView ?? 'current-tabs';
            setActiveNav(view);
            if (!store.settings.onboardingCompleted) {
              void completeOnboarding(false);
            }
            setShowLandingInPreview(false);
            try {
              window.history.replaceState(null, '', `?view=${view}`);
            } catch {
              // ignore history errors
            }
          }}
        />
      </MotionConfig>
    );
  }

  if (storageError && !store.settings.onboardingCompleted) {
    return (
      <main className="onboarding-wrap">
        <div className="onboarding-card" role="alert">
          <h1 className="page-title" style={{ marginBottom: 8 }}>
            Local storage unavailable
          </h1>
          <p className="page-subtitle" style={{ marginBottom: 16, lineHeight: 1.55 }}>
            {storageError}
          </p>
          <p style={{ margin: '0 0 20px', fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
            To protect any existing workspaces from being overwritten, Context paused startup. Check browser storage permissions or available disk space and retry.
          </p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => window.location.reload()}
          >
            Retry loading storage
          </button>
        </div>
      </main>
    );
  }

  if (!store.settings.onboardingCompleted) {
    return (
      <MotionConfig reducedMotion={motionReducedPref}>
        <OnboardingPage />
      </MotionConfig>
    );
  }

  return (
    <MotionConfig reducedMotion={motionReducedPref}>
      <div className="app-shell">
        <Sidebar
          activeNav={activeNav}
          onSelectNav={setActiveNav}
          liveTabCount={liveTabs.length}
          workspaceCount={store.workspaces.length}
          recoveryCount={store.recoveryRecords.length}
          runtimeMode={runtimeMode}
          theme={resolvedTheme}
          themePalette={store.settings.themePalette}
          onToggleTheme={toggleTheme}
          onCyclePalette={cyclePalette}
          onOpenCommandPalette={() => setCommandPaletteOpen(true)}
          onOpenSidePanel={() => void openSidePanel()}
          onOpenLanding={
            runtimeMode === 'preview'
              ? () => {
                  setShowLandingInPreview(true);
                  try {
                    window.history.replaceState(null, '', './');
                  } catch {
                    // ignore history errors
                  }
                }
              : undefined
          }
        />

        <main className="main-content">
          {storageError && (
            <div className="page-container">
              <div className="banner banner-danger" role="alert">
                <span>
                  <strong>Local storage unavailable:</strong> {storageError}
                </span>
              </div>
            </div>
          )}

          {interruptedRuns.map((run) => {
            const ws = store.workspaces.find((w) => w.id === run.taskId);
            if (!ws) return null;
            return (
              <div key={run.id} className="page-container" style={{ paddingBottom: 0 }}>
                <div className="banner banner-warning" role="alert" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                  <span>
                    <strong>Interrupted task restoration:</strong> &ldquo;{run.taskName}&rdquo; opened{' '}
                    {run.createdTabIds.length} of {run.plannedTabIds.length} tabs before Chrome/worker stopped.
                  </span>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      onClick={() =>
                        openResumePreflight(ws, {
                          initialCheckpointId: run.checkpointId,
                          existingInterruptedRun: run
                        })
                      }
                    >
                      Resume remaining
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => void dismissRestoreRun(run.id)}
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              </div>
            );
          })}

          {activeNav === 'current-tabs' && <CurrentTabsPage />}
          {activeNav === 'workspaces' && <WorkspacesPage />}
          {activeNav === 'recovery' && <RecoveryPage />}
          {activeNav === 'settings' && <SettingsPage />}
        </main>

        <ResumeTaskModal />
        <CommandPalette />
        <Toast message={toastMessage} onClose={clearToast} />
      </div>
    </MotionConfig>
  );
};

export const App: React.FC = () => {
  return (
    <ErrorBoundary surfaceName="app">
      <ContextAppProvider>
        <ContextShell />
      </ContextAppProvider>
    </ErrorBoundary>
  );
};

export default App;
