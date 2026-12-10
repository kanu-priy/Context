import React, { useState } from 'react';
import { motion } from 'motion/react';
import { ArrowRight, Lock, Palette } from 'lucide-react';
import { ThemePalette } from '../types';
import { useContextApp } from '../hooks/useContextApp';
import { ContextLeafLogo, OnboardingCompanionIllustration } from '../components/Illustrations';

const PALETTES: Array<{ id: ThemePalette; label: string }> = [
  { id: 'studio', label: 'Studio' },
  { id: 'orbit', label: 'Orbit' },
  { id: 'greenhouse', label: 'Greenhouse' },
  { id: 'archive', label: 'Archive' }
];

export const OnboardingPage: React.FC = () => {
  const { store, updateSettings, completeOnboarding, runtimeMode } = useContextApp();
  const [submitting, setSubmitting] = useState(false);

  const handleContinue = async (requestPerms: boolean) => {
    setSubmitting(true);
    try {
      await completeOnboarding(requestPerms);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="onboarding-wrap">
      <motion.div
        className="onboarding-card"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
      >
        <div className="onboarding-hero">
          <div>
            <div className="brand-lockup" style={{ paddingLeft: 0, paddingBottom: 14 }}>
              <ContextLeafLogo size={28} />
              <span className="brand-name">Context</span>
            </div>

            <h1 className="page-title" style={{ fontSize: 36, marginBottom: 10 }}>
              Come back to your work,{' '}
              <span className="title-accent-italic">not just your tabs.</span>
            </h1>
            <p className="page-subtitle" style={{ fontSize: 14.5, lineHeight: 1.55 }}>
              Context helps you save unfinished browser tasks alongside your own notes, so you can close tabs cleanly and pick up right where you stopped.
            </p>
          </div>

          <div style={{ display: 'flex', justifyContent: 'center' }}>
            <OnboardingCompanionIllustration />
          </div>
        </div>

        <div className="step-list">
          <div className="step-item">
            <span className="step-num">1</span>
            <div>
              <div style={{ fontWeight: 600, marginBottom: 2 }}>Automatic live discovery &amp; grouping</div>
              <div style={{ color: 'var(--text-secondary)', fontSize: 13.5 }}>
                Context automatically discovers open tabs across windows, clusters related tasks with clear explanations, and keeps ambiguous tabs visible in Unsorted.
              </div>
            </div>
          </div>

          <div className="step-item">
            <span className="step-num">2</span>
            <div>
              <div style={{ fontWeight: 600, marginBottom: 2 }}>Save ongoing work intentionally</div>
              <div style={{ color: 'var(--text-secondary)', fontSize: 13.5 }}>
                Save one group, multiple groups, or selected tabs into a Workspace alongside your <em>Where I left off</em> and <em>Next step</em> notes.
              </div>
            </div>
          </div>

          <div className="step-item">
            <span className="step-num">3</span>
            <div>
              <div style={{ fontWeight: 600, marginBottom: 2 }}>Checkpoints &amp; safe recovery</div>
              <div style={{ color: 'var(--text-secondary)', fontSize: 13.5 }}>
                Return days later to resume cleanly in a dedicated window, compare Workspace Checkpoints, or recover sessions safely after a crash.
              </div>
            </div>
          </div>
        </div>

        {/* Studio Theme Picker */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 16 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 600, color: 'var(--text-secondary)' }}>
            <Palette size={14} color="var(--accent)" />
            Choose your visual studio:
          </span>
          <div className="segmented-tabs">
            {PALETTES.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`seg-tab ${store.settings.themePalette === p.id ? 'active' : ''}`}
                style={{ padding: '4px 10px', fontSize: 12 }}
                onClick={() => void updateSettings({ themePalette: p.id })}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="banner" style={{ marginBottom: 22, background: 'var(--bg-warm)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600, marginBottom: 4 }}>
            <Lock size={14} color="var(--accent)" />
            <span>Permissions &amp; privacy</span>
          </div>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
            Context only asks for <strong>Tabs</strong> and <strong>Local Storage</strong> permission so it can list your open tab titles/URLs and save workspaces on your device. It never reads page contents, never collects browsing history, and never sends data to a server.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={submitting}
            onClick={() => handleContinue(false)}
          >
            Skip for now
          </button>

          <button
            type="button"
            className="btn btn-primary"
            disabled={submitting}
            onClick={() => handleContinue(true)}
          >
            {runtimeMode === 'extension' ? 'Allow tab access & continue' : 'Continue to preview'}
            <ArrowRight size={15} className="btn-arrow" />
          </button>
        </div>
      </motion.div>
    </main>
  );
};
