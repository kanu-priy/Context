import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Chrome,
  Compass,
  Download,
  FolderKanban,
  Layers,
  Lock,
  Moon,
  Palette,
  Play,
  ShieldCheck,
  Sparkles,
  Sun
} from 'lucide-react';
import { ThemeMode, ThemePalette } from '../app/types';
import {
  ContextLeafLogo,
  OnboardingCompanionIllustration,
  SleepingCatTabsIllustration,
  WorkspaceLaptopIllustration
} from '../app/components/Illustrations';

interface LandingPageProps {
  theme: ThemeMode;
  palette?: ThemePalette;
  onSelectPalette?: (p: ThemePalette) => void;
  onToggleTheme: () => void;
  onEnterApp: (targetView?: 'current-tabs' | 'workspaces') => void;
}

const DEMO_WORKFLOW_STEPS = [
  {
    id: 'spot',
    num: '1',
    title: 'Spot related tabs without hijacking your window',
    desc: 'Context scans tab titles, URL paths, and workflow patterns locally to spot coherent threads—like a bug investigation, article research, or trip plan—and explains why while leaving open tabs untouched.',
    badge: 'Deterministic · Explainable rules'
  },
  {
    id: 'brief',
    num: '2',
    title: 'Write a 15-second Resumption Brief',
    desc: 'Save only the tabs for that one thread alongside two focused prompts: "Where I left off" and "Next step". No bloated forms, no tagging tax.',
    badge: 'Intent > Bookmark hoard'
  },
  {
    id: 'resume',
    num: '3',
    title: 'Check off reviewed tabs & resume only what remains',
    desc: 'Days later, read your brief at a glance, tick off pages you already finished, and reopen only the remaining tabs in order inside a clean dedicated window.',
    badge: 'Non-destructive window restore'
  }
] as const;

const GRAVEYARD_TABS = [
  'Session 2026-12-04 · 14 tabs (untitled)',
  'https://github.com/northstar-labs/web-client/issues/412',
  'https://docs.google.com/document/d/1x9k2...',
  'https://developer.chrome.com/docs/extensions...',
  'Daily Mix 4 — Spotify',
  'https://oauth.net/2/pkce/',
  'https://travel.example.org/kyoto-rail-pass',
  'New Tab · about:blank'
];

export const LandingPage: React.FC<LandingPageProps> = ({
  theme,
  palette = 'studio',
  onSelectPalette,
  onToggleTheme,
  onEnterApp
}) => {
  const [localPalette, setLocalPalette] = useState<ThemePalette>(palette);
  const effectivePalette = onSelectPalette ? palette : localPalette;
  const cycleLandingPalette = () => {
    const order: ThemePalette[] = ['studio', 'orbit', 'greenhouse', 'archive'];
    const next = order[(order.indexOf(effectivePalette) + 1) % order.length];
    document.documentElement.setAttribute('data-palette', next);
    try {
      window.localStorage.setItem('context_theme_palette_v1', next);
    } catch {
      // ignore
    }
    if (onSelectPalette) onSelectPalette(next);
    else setLocalPalette(next);
  };
  const [compareMode, setCompareMode] = useState<'after' | 'before'>('after');
  const [activeStepIdx, setActiveStepIdx] = useState(0);
  const [demoCheckedIds, setDemoCheckedIds] = useState<Set<string>>(() => new Set(['t1']));

  const toggleDemoTab = (id: string) => {
    setDemoCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const demoTabs = [
    { id: 't1', title: 'OAuth 2.0 PKCE Flow — RFC 7636 Summary', domain: 'oauth.net' },
    { id: 't2', title: 'Issue #412: Token refresh fails after worker sleep', domain: 'github.com' },
    { id: 't3', title: 'MV3 Service Worker Lifecycle — Chrome Docs', domain: 'developer.chrome.com' },
    { id: 't4', title: 'Refresh Rotation Checklist — Engineering Notes', domain: 'docs.northstar.dev' }
  ];

  const remainingDemoCount = demoTabs.length - demoCheckedIds.size;

  return (
    <div className="landing-root">
      {/* Sticky Editorial Nav */}
      <div className="landing-nav-wrap">
        <header className="landing-nav">
          <a href="#top" className="landing-brand">
            <ContextLeafLogo size={28} />
            <span className="brand-name" style={{ fontSize: 23 }}>
              Context
            </span>
          </a>

          <nav className="landing-links" aria-label="Landing navigation">
            <a href="#before-after" className="landing-link">Why Context</a>
            <a href="#how-it-works" className="landing-link">How it works</a>
            <a href="#screenshots" className="landing-link">Screenshots</a>
            <a href="#architecture" className="landing-link">Privacy &amp; AI</a>
            <a href="#faq" className="landing-link">FAQ</a>
            <a href="#install" className="landing-link">Install</a>
          </nav>

          <div className="landing-nav-actions">
            <button
              type="button"
              className="btn btn-sm"
              onClick={cycleLandingPalette}
              title="Switch Studio / Orbit / Greenhouse / Archive palette"
              aria-label="Switch visual theme palette"
            >
              <Palette size={14} />
              <span>{effectivePalette[0].toUpperCase() + effectivePalette.slice(1)}</span>
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Obsidian Dark Mode'}
            >
              {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
              <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onEnterApp('workspaces')}
            >
              My Workspaces
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => onEnterApp('current-tabs')}
            >
              Try Interactive App
              <ArrowRight size={14} className="btn-arrow" />
            </button>
          </div>
        </header>
      </div>

      {/* Hero Section */}
      <section id="top" className="landing-hero-wrap">
        <div className="landing-hero-bg-blob" aria-hidden="true" />
        <div className="landing-hero-grid">
          <div>
            <div className="eyebrow-pill">
              <span className="pulse-dot" aria-hidden="true" />
              <span>Chrome Extension MV3 · Local-First · Zero Account</span>
            </div>

            <h1 className="landing-h1">
              Come back to your work,{' '}
              <span className="title-accent-italic">not just your tabs.</span>
            </h1>

            <p className="landing-lead">
              Session managers dump raw URLs into cold archives. Context preserves <strong>why</strong> you opened a task, <strong>where you left off</strong>, and your <strong>next step</strong>—so returning days later takes one click instead of ten minutes of reconstruction.
            </p>

            <div className="landing-cta-row">
              <button
                type="button"
                className="btn btn-primary landing-cta-lg"
                onClick={() => onEnterApp('current-tabs')}
              >
                Open Interactive Preview
                <ArrowRight size={16} className="btn-arrow" />
              </button>

              <a href="#install" className="btn landing-cta-lg" style={{ textDecoration: 'none' }}>
                <Chrome size={16} />
                Install in Chrome
              </a>
            </div>

            <div className="landing-trust-strip">
              <span className="landing-trust-item">
                <Lock size={14} color="var(--accent)" />
                <span>100% local storage</span>
              </span>
              <span className="landing-trust-item">
                <ShieldCheck size={14} color="var(--accent)" />
                <span>No New Tab hijack</span>
              </span>
              <span className="landing-trust-item">
                <Sparkles size={14} color="var(--accent)" />
                <span>No page-scraping or AI cloud lock-in</span>
              </span>
            </div>
          </div>

          {/* Animated Interactive Stage */}
          <div className="hero-stage">
            <div className="hero-stage-window">
              <div className="stage-chrome-bar">
                <div className="traffic-dots" aria-hidden="true">
                  <span className="traffic-dot" style={{ background: '#E3776E' }} />
                  <span className="traffic-dot" style={{ background: '#E8B454' }} />
                  <span className="traffic-dot" style={{ background: '#59A67D' }} />
                </div>
                <span className="stage-url-pill">Context · Resumption Brief</span>
                <span style={{ width: 34 }} />
              </div>

              <div className="stage-body">
                <div className="stage-illus-row">
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--accent)', marginBottom: 3 }}>
                      THREAD DETECTED · 4 TABS
                    </div>
                    <div style={{ fontSize: 16, fontWeight: 600, marginBottom: 4 }}>
                      OAuth Refresh Investigation
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                      RFC spec, GitHub issue #412, Chrome worker docs &amp; rotation notes grouped cleanly.
                    </div>
                  </div>
                  <div style={{ width: 138, flexShrink: 0 }}>
                    <SleepingCatTabsIllustration />
                  </div>
                </div>

                <div className="brief-grid" style={{ gap: 10 }}>
                  <div className="brief-field-card" style={{ padding: 11 }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent)', marginBottom: 4 }}>
                      WHERE I LEFT OFF
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--text-primary)', lineHeight: 1.45 }}>
                      Reproduced token drop after MV3 service worker sleep &amp; checked RFC notes.
                    </div>
                  </div>
                  <div className="brief-field-card" style={{ padding: 11 }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent)', marginBottom: 4 }}>
                      NEXT STEP
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--text-primary)', lineHeight: 1.45 }}>
                      Verify retry backoff in staging &amp; update PR #412.
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                  <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    1 of 4 tabs reviewed · New window ready
                  </span>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => onEnterApp('workspaces')}
                  >
                    <Play size={12} />
                    Resume remaining (3)
                  </button>
                </div>
              </div>
            </div>

            <div className="stage-floating-badge">
              <ContextLeafLogo size={24} />
              <div>
                <div style={{ fontSize: 12, fontWeight: 600 }}>Your data stays local</div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Zero accounts · JSON backup</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Interactive Before vs After Comparison */}
      <section id="before-after" className="compare-shell">
        <div className="landing-section">
          <div className="section-header-center">
            <h2 className="landing-h2">
              Why existing tab managers turn into{' '}
              <span className="title-accent-italic">link graveyards</span>
            </h2>
            <p className="page-subtitle" style={{ fontSize: 15, lineHeight: 1.6, marginBottom: 22 }}>
              Toggle between a traditional session snapshot and a Context Resumption Brief—and click any saved tab below to experience marking progress as you work.
            </p>

            <div className="toggle-pills" role="tablist" aria-label="Before and after comparison">
              <button
                type="button"
                role="tab"
                aria-selected={compareMode === 'before'}
                className={`toggle-pill-btn ${compareMode === 'before' ? 'active' : ''}`}
                onClick={() => setCompareMode('before')}
              >
                Typical Session Saver
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={compareMode === 'after'}
                className={`toggle-pill-btn ${compareMode === 'after' ? 'active' : ''}`}
                onClick={() => setCompareMode('after')}
              >
                With Context
              </button>
            </div>
          </div>

          <div className="compare-card">
            {compareMode === 'before' ? (
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 15 }}>Session Archive · Dec 4, 11:42 PM</div>
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                      Everything dumped together: RFC docs, GitHub issues, Spotify, travel pages, and blank tabs. Zero notes on what was finished.
                    </div>
                  </div>
                  <span className="badge badge-warning">High re-entry cost</span>
                </div>

                <div className="graveyard-list">
                  {GRAVEYARD_TABS.map((raw) => (
                    <div key={raw} className="graveyard-item">
                      {raw}
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontFamily: 'var(--font-serif)', fontSize: 24 }}>
                        OAuth Refresh Investigation
                      </span>
                      <span className="badge">
                        {demoCheckedIds.size}/{demoTabs.length} reviewed
                      </span>
                    </div>
                    <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                      <strong>Where I left off:</strong> Confirmed PKCE flow &amp; MV3 worker behavior. ·{' '}
                      <strong style={{ color: 'var(--accent)' }}>Next:</strong> Patch refresh retry in PR #412.
                    </div>
                  </div>

                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => onEnterApp('workspaces')}
                  >
                    <Play size={12} />
                    {remainingDemoCount > 0 ? `Resume remaining (${remainingDemoCount})` : 'All reviewed!'}
                  </button>
                </div>

                <div className="tab-list">
                  {demoTabs.map((t) => {
                    const isDone = demoCheckedIds.has(t.id);
                    return (
                      <div key={t.id} className={`tab-row ${isDone ? 'is-done' : ''}`}>
                        <button
                          type="button"
                          className={`tab-done-btn ${isDone ? 'checked' : ''}`}
                          onClick={() => toggleDemoTab(t.id)}
                          aria-label={`Toggle ${t.title} reviewed`}
                        >
                          {isDone && <Check size={11} strokeWidth={3} />}
                        </button>
                        <span className="tab-favicon-fallback" aria-hidden="true">
                          {t.domain[0].toUpperCase()}
                        </span>
                        <div className="tab-meta">
                          <div className="tab-title">{t.title}</div>
                          <div className="tab-domain">{t.domain}</div>
                        </div>
                        {isDone && <span className="badge badge-done">Reviewed</span>}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 3-Step Interactive Walkthrough */}
      <section id="how-it-works" className="landing-section">
        <div className="section-header-center">
          <h2 className="landing-h2">
            Designed around the{' '}
            <span className="title-accent-italic">pause-and-resume</span> loop
          </h2>
          <p className="page-subtitle" style={{ fontSize: 15 }}>
            No workspace OS to maintain all day. Just pause unfinished browser work cleanly when you step away, and resume with clarity when you return.
          </p>
        </div>

        <div className="workflow-grid">
          <div className="workflow-steps">
            {DEMO_WORKFLOW_STEPS.map((step, idx) => (
              <button
                key={step.id}
                type="button"
                className={`workflow-step-btn ${activeStepIdx === idx ? 'active' : ''}`}
                onClick={() => setActiveStepIdx(idx)}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span className="step-num" style={{ marginTop: 0 }}>{step.num}</span>
                    <span style={{ fontWeight: 600, fontSize: 15 }}>{step.title}</span>
                  </div>
                </div>
                <p style={{ margin: '0 0 8px 34px', fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                  {step.desc}
                </p>
                <div style={{ marginLeft: 34 }}>
                  <span className="badge">{step.badge}</span>
                </div>
              </button>
            ))}
          </div>

          <div className="workflow-preview-card">
            {activeStepIdx === 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div style={{ display: 'flex', justifyContent: 'center' }}>
                  <OnboardingCompanionIllustration />
                </div>
                <div className="suggestion-box" style={{ marginBottom: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 4 }}>
                    Why these 4 tabs?
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                    Shared topic keywords: &quot;OAuth&quot;, &quot;Refresh&quot; across RFC docs, GitHub issue #412 &amp; Chrome Dev docs. Spotify and unrelated travel tabs stay out.
                  </div>
                </div>
              </div>
            )}

            {activeStepIdx === 1 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ fontFamily: 'var(--font-serif)', fontSize: 24 }}>
                  15-Second Resumption Brief
                </div>
                <div className="brief-field-card">
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--accent)', marginBottom: 4 }}>
                    WHERE I LEFT OFF
                  </div>
                  <div style={{ fontSize: 13.5 }}>
                    Narrowed down why refresh tokens fail after background sleep and noted the two failing tests.
                  </div>
                </div>
                <div className="brief-field-card">
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--accent)', marginBottom: 4 }}>
                    NEXT STEP
                  </div>
                  <div style={{ fontSize: 13.5 }}>
                    Add retry lock around token exchange and verify against staging.
                  </div>
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                  Saving never force-closes your live browser tabs—you stay in control.
                </div>
              </div>
            )}

            {activeStepIdx === 2 && (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
                <WorkspaceLaptopIllustration tabCount={4} />
                <div style={{ textAlign: 'center', maxWidth: 380 }}>
                  <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 4 }}>
                    Clean window restoration
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                    Reopens saved tabs in exact position with pinned tabs preserved, skips already-open duplicates, and flags any broken URLs individually without aborting the rest.
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Architecture & Differentiation Grid */}
      <section id="architecture" className="landing-section-tight">
        <div className="section-header-center">
          <h2 className="landing-h2">
            Built for trust, not{' '}
            <span className="title-accent-italic">subscription lock-in</span>
          </h2>
        </div>

        <div className="pillars-grid">
          <div className="pillar-card">
            <span className="pillar-icon"><Compass size={20} /></span>
            <h3 style={{ margin: '0 0 6px', fontSize: 16 }}>Complements Chrome natively</h3>
            <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
              Never hijacks your New Tab page and never forces you into an all-day sidebar replacement. Use Context only when pausing or resuming real work.
            </p>
          </div>

          <div className="pillar-card">
            <span className="pillar-icon"><Lock size={20} /></span>
            <h3 style={{ margin: '0 0 6px', fontSize: 16 }}>Minimal permissions, zero telemetry</h3>
            <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
              Requests only <code>tabs</code> and <code>storage</code>. No <code>&lt;all_urls&gt;</code>, no content scripts, no history reading, and one-click JSON export/import/wipe.
            </p>
          </div>

          <div className="pillar-card">
            <span className="pillar-icon"><Layers size={20} /></span>
            <h3 style={{ margin: '0 0 6px', fontSize: 16 }}>Failure-resilient MV3 restoration</h3>
            <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
              Validates every URL against unsafe schemes, preserves pinned tabs and order in a dedicated window, and isolates failed URLs cleanly.
            </p>
          </div>

            <div className="pillar-card">
            <span className="pillar-icon"><FolderKanban size={20} /></span>
            <h3 style={{ margin: '0 0 6px', fontSize: 16 }}>Park, Undo Park &amp; Catch New Related Tabs</h3>
            <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
              <strong>Park</strong> saves your workspace + checkpoint before closing only those saved tabs—with durable <strong>Undo Park</strong> recovery and one-click <strong>Add related tabs</strong> across Chrome windows.
            </p>
          </div>
        </div>

        {/* Optional AI vs Zero Collection Trust Grid */}
        <div
          style={{
            marginTop: 28,
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
            gap: 18
          }}
        >
          <div className="pillar-card" style={{ background: 'var(--bg-warm)' }}>
            <h3 style={{ margin: '0 0 8px', fontSize: 15.5, color: 'var(--accent)' }}>
              Optional AI (Disabled by default)
            </h3>
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
              <li>Core grouping, related-tab matching, Park, and Resume run 100% deterministically offline.</li>
              <li>Opt in per device using Chrome Built-in AI, self-hosted Ollama, or your own OpenAI/Gemini key.</li>
              <li>Evidence-backed Re-entry Briefs cite saved note &amp; checkpoint IDs and never overwrite your notes.</li>
            </ul>
          </div>

          <div className="pillar-card" style={{ background: 'var(--bg-warm)' }}>
            <h3 style={{ margin: '0 0 8px', fontSize: 15.5 }}>
              What Context does NOT collect
            </h3>
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
              <li>No account signup, tracking cookies, analytics IDs, or hidden usage telemetry.</li>
              <li>No full webpage DOM scraping, form contents, keystrokes, or browser history mining.</li>
              <li>Incognito tabs and excluded domains are strictly filtered from snapshots and AI prompts.</li>
            </ul>
          </div>
        </div>
      </section>

      {/* Real Build Screenshots */}
      <section id="screenshots" className="landing-section" style={{ paddingTop: 24 }}>
        <div className="section-header-center">
          <div className="eyebrow-pill" style={{ marginBottom: 14 }}>
            <Chrome size={13} />
            <span>Captured from Chrome Stable v159 build</span>
          </div>
          <h2 className="landing-h2">Real product screens, not concept art</h2>
          <p className="page-subtitle" style={{ fontSize: 15, lineHeight: 1.6 }}>
            Every screenshot below is captured from the compiled Manifest V3 extension running live cross-window discovery, restoration preflight, and group verification.
          </p>
        </div>

        <div className="screenshots-grid">
          <figure className="screenshot-card" style={{ margin: 0 }}>
            <img
              src="./screenshots/v2-01-live-desk.png"
              alt="Context Live Desk showing automatic multi-window topic grouping with explanations"
              className="screenshot-img"
              loading="lazy"
            />
            <figcaption style={{ padding: '14px 16px' }}>
              <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 4 }}>Live Desk &amp; Explainable Clusters</div>
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                Discovers open tabs across normal Chrome windows automatically, shows why tabs grouped, and preserves locked edits.
              </div>
            </figcaption>
          </figure>

          <figure className="screenshot-card" style={{ margin: 0 }}>
            <img
              src="./screenshots/v2-05-resume-preflight.png"
              alt="Context Resume Preflight modal showing saved threads, duplicate policy, and strategy selection"
              className="screenshot-img"
              loading="lazy"
            />
            <figcaption style={{ padding: '14px 16px' }}>
              <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 4 }}>Safe Resume Preflight</div>
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                Choose preserved Chrome Tab Groups, plain tabs, or original window layout—plus exact duplicate handling—before opening a single tab.
              </div>
            </figcaption>
          </figure>

          <figure className="screenshot-card" style={{ margin: 0 }}>
            <img
              src="./screenshots/v2-06-resume-verification.png"
              alt="Context Resume verification report confirming tabs opened in a new window and rebuilt into native tab groups"
              className="screenshot-img"
              loading="lazy"
            />
            <figcaption style={{ padding: '14px 16px' }}>
              <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 4 }}>Verified Thread Restoration</div>
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                Reports verified open tabs and rebuilt native Chrome Tab Groups in a clean window without touching unrelated work.
              </div>
            </figcaption>
          </figure>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="landing-section" style={{ paddingTop: 24 }}>
        <div className="section-header-center">
          <h2 className="landing-h2">Frequently asked questions</h2>
          <p className="page-subtitle" style={{ fontSize: 15, lineHeight: 1.6 }}>
            Clear answers about local storage, Chrome permissions, and daily recovery workflows.
          </p>
        </div>

        <div className="faq-grid">
          <div className="faq-card">
            <h3 style={{ margin: '0 0 6px', fontSize: 15 }}>Do I need an account or subscription?</h3>
            <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
              No. Context requires zero login, zero cloud account, and zero database setup. Everything saves locally in your Chrome profile and exports cleanly to JSON anytime.
            </p>
          </div>

          <div className="faq-card">
            <h3 style={{ margin: '0 0 6px', fontSize: 15 }}>What is the difference between Save and Park?</h3>
            <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
              <strong>Save</strong> records your workspace and checkpoint while keeping tabs open. <strong>Park</strong> commits the save first, closes only those selected tabs, and stores a reversible Undo Park record.
            </p>
          </div>

          <div className="faq-card">
            <h3 style={{ margin: '0 0 6px', fontSize: 15 }}>How does catching new related tabs work?</h3>
            <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
              As you keep browsing across different Chrome windows, Context spots open tabs related to a saved workspace so you can add them to that workspace in one click.
            </p>
          </div>

          <div className="faq-card">
            <h3 style={{ margin: '0 0 6px', fontSize: 15 }}>Does Context replace my New Tab page or require AI?</h3>
            <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
              Neither. Your New Tab page stays untouched, and AI stays off by default. Core clustering, notes, checkpoints, Park, and Chrome Tab Group restoration run locally offline.
            </p>
          </div>
        </div>
      </section>

      {/* Install & Try Banner */}
      <section id="install" className="landing-section">
        <div className="install-card">
          <div>
            <div className="eyebrow-pill" style={{ marginBottom: 12 }}>
              <CheckCircle2 size={13} />
              <span>Download &amp; Install</span>
            </div>
            <h2 className="landing-h2" style={{ marginBottom: 10 }}>
              Download &amp; use Context in under 30 seconds
            </h2>
            <p style={{ margin: '0 0 22px', fontSize: 14.5, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
              Works on Google Chrome and Microsoft Edge. Download the free local-first extension ZIP, unzip it, and load it—no signup, no account needed.
            </p>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              {typeof window !== 'undefined' && window.location.protocol.startsWith('http') ? (
                <a
                  href="./downloads/context-extension-v1.0.0.zip"
                  download="context-extension-v1.0.0.zip"
                  className="btn btn-primary landing-cta-lg"
                  style={{ textDecoration: 'none' }}
                  onClick={() => {
                    (window as Window & { va?: (action: string, name: string) => void }).va?.(
                      'event',
                      'download_extension_zip'
                    );
                  }}
                >
                  <Download size={16} />
                  Download Extension ZIP (v1.0.0)
                </a>
              ) : (
                <a
                  href="https://github.com/kanu-priy/Context/releases"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-primary landing-cta-lg"
                  style={{ textDecoration: 'none' }}
                >
                  <Chrome size={16} />
                  Install in Chrome (Release ZIP)
                </a>
              )}
              <button
                type="button"
                className="btn landing-cta-lg"
                onClick={() => onEnterApp('current-tabs')}
              >
                Launch Interactive Preview
                <ArrowRight size={16} className="btn-arrow" />
              </button>
              <button
                type="button"
                className="btn landing-cta-lg"
                onClick={() => {
                  window.open('./popup.html', '_blank', 'noopener,noreferrer');
                }}
              >
                Preview Toolbar Popup
              </button>
            </div>
            <p style={{ margin: '12px 0 0', fontSize: 12.5, color: 'var(--text-muted)' }}>
              v1.0.0 · Manifest V3 · Free &amp; 100% local-first ·{' '}
              <a
                href="https://github.com/kanu-priy/Context"
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: 'var(--accent)', textDecoration: 'underline' }}
              >
                Inspect source on GitHub
              </a>
            </p>
          </div>

          <ol className="install-steps-ol">
            <li className="install-step-li">
              <span className="step-num" style={{ marginTop: 0 }}>1</span>
              <span>Click <strong>Download Extension ZIP (v1.0.0)</strong> and unzip it into a folder on your computer.</span>
            </li>
            <li className="install-step-li">
              <span className="step-num" style={{ marginTop: 0 }}>2</span>
              <span>Open <code>chrome://extensions</code> (or <code>edge://extensions</code>) and toggle <strong>Developer mode</strong> on.</span>
            </li>
            <li className="install-step-li">
              <span className="step-num" style={{ marginTop: 0 }}>3</span>
              <span>Click <strong>Load unpacked</strong> and select the unzipped folder containing <code>manifest.json</code>.</span>
            </li>
            <li className="install-step-li">
              <span className="step-num" style={{ marginTop: 0 }}>4</span>
              <span>Pin <strong>Context</strong> to your toolbar to group, save, park &amp; resume real browser tabs.</span>
            </li>
          </ol>
        </div>
      </section>

      <footer className="landing-footer">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <ContextLeafLogo size={22} />
          <strong style={{ color: 'var(--text-primary)' }}>Context</strong>
          <span>· Come back to your work, not just your tabs.</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
          <span>Local-first Manifest V3 · Zero cloud tracking</span>
          <a href="./privacy.html" style={{ color: 'var(--accent)', fontWeight: 600, textDecoration: 'none' }}>
            Privacy Policy
          </a>
          <a
            href="https://github.com/kanu-priy/Context/issues"
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: 'var(--accent)', fontWeight: 600, textDecoration: 'none' }}
          >
            Feedback &amp; Issues
          </a>
          <a
            href="https://github.com/kanu-priy/Context"
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: 'var(--accent)', fontWeight: 600, textDecoration: 'none' }}
          >
            GitHub
          </a>
        </div>
      </footer>
    </div>
  );
};
