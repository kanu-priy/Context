import React, { useState } from 'react';
import { motion } from 'motion/react';
import { ArrowRight, CheckCircle2, FolderKanban, Layers, Lock, Palette, RotateCcw, Sparkles } from 'lucide-react';
import { ThemePalette } from '../types';
import { useContextApp } from '../hooks/useContextApp';
import { ContextLeafLogo, OnboardingCompanionIllustration } from '../components/Illustrations';

const PALETTES: Array<{ id: ThemePalette; label: string }> = [
  { id: 'studio', label: 'Studio' },
  { id: 'orbit', label: 'Orbit' },
  { id: 'greenhouse', label: 'Greenhouse' },
  { id: 'archive', label: 'Archive' }
];

const DEMO_TABS = [
  { title: 'OAuth 2.1 Token Refresh Spec', domain: 'datatracker.ietf.org' },
  { title: 'PR #418: Refresh rotation fix', domain: 'github.com' },
  { title: 'Session Expiry Local Notes', domain: 'notes.internal' }
];

export const OnboardingPage: React.FC = () => {
  const { store, updateSettings, completeOnboarding, runtimeMode } = useContextApp();
  const [submitting, setSubmitting] = useState(false);
  const [demoSaved, setDemoSaved] = useState(false);
  const [demoLocked, setDemoLocked] = useState(false);

  const hasSavedWork = store.workspaces.length > 0;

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
              <div style={{ fontWeight: 600, marginBottom: 2 }}>Automatic cross-window tab discovery</div>
              <div style={{ color: 'var(--text-secondary)', fontSize: 13.5 }}>
                Context automatically discovers open tabs across your normal Chrome windows and groups related pages with transparent explanations—keeping uncertain tabs visible in <strong>Unsorted</strong>.
              </div>
            </div>
          </div>

          <div className="step-item">
            <span className="step-num">2</span>
            <div>
              <div style={{ fontWeight: 600, marginBottom: 2 }}>Correct groups, Save, or Park cleanly</div>
              <div style={{ color: 'var(--text-secondary)', fontSize: 13.5 }}>
                Rename, lock, split, or merge detected clusters—Context remembers your rules. <strong>Save</strong> a Workspace with your <em>Where I left off</em> and <em>Next step</em> notes, or <strong>Park</strong> it to close only those saved tabs with one-click <strong>Undo Park</strong> recovery.
              </div>
            </div>
          </div>

          <div className="step-item">
            <span className="step-num">3</span>
            <div>
              <div style={{ fontWeight: 600, marginBottom: 2 }}>Add new related tabs &amp; resume safely</div>
              <div style={{ color: 'var(--text-secondary)', fontSize: 13.5 }}>
                When you open new related tabs across Chrome windows, Context spots them so you can add them in one click or resume in a clean dedicated window with native Chrome Tab Groups—never clobbering unrelated tabs.
              </div>
            </div>
          </div>
        </div>

        {/* Realistic Interactive Mini-Example using real UI tokens */}
        <section
          aria-label="Interactive example of tabs becoming a saved task"
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-subtle)',
            borderRadius: 'var(--radius-md)',
            padding: 14,
            marginBottom: 16
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 600 }}>
              <Layers size={14} color="var(--accent)" />
              <span>Interactive example: how 3 open tabs become a recoverable task</span>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="btn btn-xs"
                onClick={() => setDemoLocked((v) => !v)}
              >
                <Lock size={11} />
                {demoLocked ? 'Group locked' : 'Lock group'}
              </button>
              <button
                type="button"
                className="btn btn-xs btn-primary"
                onClick={() => setDemoSaved((v) => !v)}
              >
                {demoSaved ? (
                  <>
                    <RotateCcw size={11} />
                    Reset demo
                  </>
                ) : (
                  <>
                    <FolderKanban size={11} />
                    Try Save Task
                  </>
                )}
              </button>
            </div>
          </div>

          {!demoSaved ? (
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
                <span className="pill" style={{ background: 'var(--accent-tint)', color: 'var(--accent)' }}>
                  Detected cluster: Auth Token Fix · 3 tabs
                </span>
                <span style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                  Why grouped: shared topic &amp; opener link{demoLocked ? ' · User-locked' : ''}
                </span>
              </div>
              <div style={{ display: 'grid', gap: 5 }}>
                {DEMO_TABS.map((t) => (
                  <div
                    key={t.title}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      padding: '5px 8px',
                      borderRadius: 6,
                      background: 'var(--bg-warm)',
                      fontSize: 12
                    }}
                  >
                    <span style={{ fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.title}</span>
                    <span style={{ color: 'var(--text-muted)', fontSize: 11, flexShrink: 0 }}>{t.domain}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 8,
                background: 'var(--bg-warm)',
                border: '1px solid var(--accent-border)'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600, color: 'var(--accent)', marginBottom: 4 }}>
                <CheckCircle2 size={14} />
                <span>Workspace Saved: Auth Token Fix (3 tabs · 1 thread)</span>
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                <strong>Where I left off:</strong> Verified refresh rotation logic against IETF draft.<br />
                <strong>Next step:</strong> Re-run session timeout unit tests and merge PR #418.
              </div>
            </div>
          )}
        </section>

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

        <div className="banner" style={{ marginBottom: 22, background: 'var(--bg-warm)', display: 'grid', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
            <Lock size={14} color="var(--accent)" />
            <span>Permissions &amp; privacy · Local-first by default</span>
          </div>
          <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
            Your open tab titles, URLs, and saved workspaces stay on your device inside local browser storage (Chrome Storage &amp; local IndexedDB). Zero account or server required.
          </p>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 6, fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
            <Sparkles size={13} color="var(--accent)" style={{ marginTop: 2, flexShrink: 0 }} />
            <span>
              <strong>Smart assistance runs locally by default:</strong> Context automatically organizes your tabs and drafts helpful notes on your device with no API key or account. External AI services stay off unless you choose to connect one in Settings.
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={submitting}
            onClick={() => handleContinue(false)}
          >
            {hasSavedWork ? 'Return to app' : 'Skip for now'}
          </button>

          <button
            type="button"
            className="btn btn-primary"
            disabled={submitting}
            onClick={() => handleContinue(true)}
          >
            {hasSavedWork
              ? 'Save preferences & return'
              : runtimeMode === 'extension'
                ? 'Allow tab access & continue'
                : 'Continue to preview'}
            <ArrowRight size={15} className="btn-arrow" />
          </button>
        </div>
      </motion.div>
    </main>
  );
};
