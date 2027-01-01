import React, { useEffect, useRef, useState } from 'react';
import { BookOpen, Bug, Check, Copy, Cpu, Download, ExternalLink, LifeBuoy, Plus, Shield, Sparkles, Trash2, Upload, X } from 'lucide-react';
import {
  AiProviderMode,
  AiSettings,
  MotionMode,
  RestoreMode,
  ThemeMode,
  ThemePalette,
  UiDensity
} from '../types';
import { useContextApp } from '../hooks/useContextApp';
import {
  AiCapabilityStatus,
  detectAiCapabilities,
  enableChromeBuiltinModel,
  runStructuredAiPrompt
} from '../../ai/aiProvider';
import { ConfirmDialog } from '../components/ConfirmDialog';

const THEME_SHOWCASE: Array<{
  id: ThemePalette;
  title: string;
  subtitle: string;
  lightCanvas: string;
  lightAccent: string;
  darkCanvas: string;
  darkAccent: string;
}> = [
  {
    id: 'studio',
    title: 'Studio',
    subtitle: 'Warm architectural paper & forest ink',
    lightCanvas: '#F7F5F0',
    lightAccent: '#2B684E',
    darkCanvas: '#131513',
    darkAccent: '#58B388'
  },
  {
    id: 'orbit',
    title: 'Orbit',
    subtitle: 'Spatial observatory slate & cobalt meridian',
    lightCanvas: '#F3F6FA',
    lightAccent: '#2558D9',
    darkCanvas: '#0C111A',
    darkAccent: '#6093FF'
  },
  {
    id: 'greenhouse',
    title: 'Greenhouse',
    subtitle: 'Botanical sage linen & terracotta clay',
    lightCanvas: '#F4F7F2',
    lightAccent: '#2D6E4E',
    darkCanvas: '#101712',
    darkAccent: '#64C292'
  },
  {
    id: 'archive',
    title: 'Archive',
    subtitle: 'Editorial cream parchment & vermilion seal',
    lightCanvas: '#FAF6EE',
    lightAccent: '#9E2F23',
    darkCanvas: '#161310',
    darkAccent: '#E56B5B'
  }
];

export const SettingsPage: React.FC = () => {
  const {
    store,
    resolvedTheme,
    storageBytes,
    runtimeMode,
    incognitoAllowed,
    updateSettings,
    excludeDomain,
    unexcludeDomain,
    unexcludeTabUrl,
    exportData,
    importData,
    wipeAllData,
    showToast
  } = useContextApp();

  const [confirmWipeOpen, setConfirmWipeOpen] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [domainInput, setDomainInput] = useState('');
  const [aiCap, setAiCap] = useState<AiCapabilityStatus | null>(null);
  const [testingAi, setTestingAi] = useState(false);
  const [enablingBuiltin, setEnablingBuiltin] = useState(false);
  const [showAiServicePanel, setShowAiServicePanel] = useState(
    () =>
      store.settings.aiSettings.provider === 'local_ollama' ||
      store.settings.aiSettings.provider === 'byo_openai' ||
      store.settings.aiSettings.provider === 'byo_gemini'
  );
  const [aiTestResult, setAiTestResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [showDiagnosticsPreview, setShowDiagnosticsPreview] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const totalCheckpointsCount = store.workspaces.reduce(
    (sum, ws) => sum + (ws.checkpoints?.length ?? 0),
    0
  );

  const redactedDiagnosticReport = JSON.stringify(
    {
      app: 'Context',
      version: '1.0.0',
      schemaVersion: store.schemaVersion,
      runtimeMode,
      theme: `${store.settings.themePalette} (${resolvedTheme})`,
      uiDensity: store.settings.uiDensity,
      motionMode: store.settings.motionMode,
      discoveryPaused: Boolean(store.settings.discoveryPaused),
      aiProvider: store.settings.aiSettings.provider,
      externalConsentGranted: Boolean(store.settings.aiSettings.externalConsentGranted),
      hasApiKeyConfigured: Boolean(store.settings.aiSettings.apiKey),
      counts: {
        workspaces: store.workspaces.length,
        checkpoints: totalCheckpointsCount,
        parkOperations: store.parkOperations.length,
        recoveryRecords: store.recoveryRecords.length,
        lockedGroups: store.groupCorrections.lockedGroups.length,
        excludedDomains: store.settings.excludedDomains.length
      },
      localStorageBytes: storageBytes,
      privacyNote: 'Redacted diagnostics exclude all URLs, tab titles, notes, API keys, and browsing history.'
    },
    null,
    2
  );

  const handleCopyDiagnostics = async () => {
    try {
      await navigator.clipboard.writeText(redactedDiagnosticReport);
      showToast('Copied redacted diagnostic report (no URLs or keys).');
    } catch {
      setShowDiagnosticsPreview(true);
      showToast('Clipboard blocked; copy from the diagnostic preview below.');
    }
  };

  useEffect(() => {
    let cancelled = false;
    void detectAiCapabilities(store.settings.aiSettings).then((cap) => {
      if (!cancelled) {
        setAiCap(cap);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [store.settings.aiSettings]);

  const updateAiSettings = (patch: Partial<AiSettings>) => {
    setAiTestResult(null);
    void updateSettings({
      aiSettings: {
        ...store.settings.aiSettings,
        ...patch
      }
    });
  };

  const handleEnableBuiltinAi = async () => {
    setEnablingBuiltin(true);
    setAiTestResult(null);
    try {
      const outcome = await enableChromeBuiltinModel();
      const refreshed = await detectAiCapabilities(store.settings.aiSettings);
      setAiCap(refreshed);
      setAiTestResult({ ok: outcome.ok, text: outcome.message });
    } finally {
      setEnablingBuiltin(false);
    }
  };

  const handleDisconnectExternalAi = () => {
    setAiTestResult(null);
    void updateSettings({
      aiSettings: {
        ...store.settings.aiSettings,
        provider: 'auto',
        externalConsentGranted: false,
        apiKey: '',
        customModel: ''
      }
    });
    setShowAiServicePanel(false);
    showToast('Disconnected external AI service. Automatic built-in intelligence remains active.');
  };

  const handleTestAiConnection = async () => {
    const ai = store.settings.aiSettings;
    if (ai.provider === 'disabled' || ai.provider === 'auto') return;
    setTestingAi(true);
    setAiTestResult(null);
    try {
      // Request optional host permission in Chrome MV3 when connecting to local Ollama or cloud AI services
      if (typeof chrome !== 'undefined' && chrome.permissions?.request) {
        let originPattern: string | null = null;
        if (ai.provider === 'local_ollama') {
          originPattern = (ai.ollamaEndpoint || 'http://localhost:11434').startsWith('http://127.0.0.1')
            ? 'http://127.0.0.1/*'
            : 'http://localhost/*';
        } else if (ai.provider === 'byo_openai') {
          originPattern = 'https://api.openai.com/*';
        } else if (ai.provider === 'byo_gemini') {
          originPattern = 'https://generativelanguage.googleapis.com/*';
        }
        if (originPattern) {
          const granted = await chrome.permissions.request({ origins: [originPattern] }).catch(() => false);
          if (!granted) {
            setAiTestResult({
              ok: false,
              text: `Browser permission for ${originPattern} was not granted. Allow access when prompted so Context can connect.`
            });
            return;
          }
        }
      }

      await runStructuredAiPrompt({
        aiSettings: ai,
        systemPrompt: 'Respond with valid JSON: {"status":"ok"}',
        userPrompt: 'Return {"status":"ok"}',
        timeoutMs: 8000
      });
      setAiTestResult({
        ok: true,
        text: "Connected cleanly. Context can now enhance your summaries and suggestions when requested."
      });
    } catch (err) {
      setAiTestResult({
        ok: false,
        text:
          err instanceof Error
            ? err.message
            : "Couldn't connect to your AI service. Check your connection and settings."
      });
    } finally {
      setTestingAi(false);
    }
  };

  const handleExport = () => {
    const json = exportData();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `context-workspaces-${dateStamp}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported workspace backup');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportError(null);
    const text = await file.text();
    const res = await importData(text, 'merge');
    if (!res.ok) {
      setImportError(res.error || 'Could not import backup file.');
    }
  };

  const handleAddExcludedDomain = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!domainInput.trim()) return;
    await excludeDomain(domainInput);
    setDomainInput('');
  };

  const formattedStorage =
    storageBytes !== null ? `${(storageBytes / 1024).toFixed(1)} KB` : 'Unavailable';

  return (
    <div className="page-container">
      <header className="page-header">
        <div>
          <h1 className="page-title">Settings &amp; Themes</h1>
          <p className="page-subtitle">
            Studio themes, motion feel, automatic browser discovery, incognito privacy, and local backups.
          </p>
        </div>
      </header>

      <h2 className="section-label">Appearance &amp; Theme Studio</h2>
      <div className="settings-group" style={{ padding: 16 }}>
        <div className="theme-showcase-grid" style={{ marginBottom: 16 }}>
          {THEME_SHOWCASE.map((item) => {
            const active = store.settings.themePalette === item.id;
            const canvas = resolvedTheme === 'dark' ? item.darkCanvas : item.lightCanvas;
            const accent = resolvedTheme === 'dark' ? item.darkAccent : item.lightAccent;
            return (
              <button
                key={item.id}
                type="button"
                className={`theme-swatch-card ${active ? 'active' : ''}`}
                onClick={() => void updateSettings({ themePalette: item.id })}
              >
                <div className="theme-swatch-preview" style={{ background: canvas }}>
                  <span style={{ width: 22, height: 8, borderRadius: 99, background: accent }} />
                  {active && <Check size={14} color={accent} />}
                </div>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 13.5 }}>{item.title}</div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', lineHeight: 1.35 }}>
                    {item.subtitle}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        <div className="settings-row" style={{ paddingLeft: 0, paddingRight: 0 }}>
          <div>
            <div className="settings-row-title">Theme polarity</div>
            <p className="settings-row-desc">
              Choose Light, Dark, or follow your operating system preference automatically.
            </p>
          </div>
          <select
            className="select"
            value={store.settings.theme}
            onChange={(e) => void updateSettings({ theme: e.target.value as ThemeMode })}
            aria-label="Theme"
          >
            <option value="light">Light</option>
            <option value="dark">Dark</option>
            <option value="system">System auto</option>
          </select>
        </div>

        <div className="settings-row" style={{ paddingLeft: 0, paddingRight: 0 }}>
          <div>
            <div className="settings-row-title">Motion intensity</div>
            <p className="settings-row-desc">
              Physics-based transitions and smooth cluster layout glides. Respects reduced motion automatically.
            </p>
          </div>
          <select
            className="select"
            value={store.settings.motionMode}
            onChange={(e) => void updateSettings({ motionMode: e.target.value as MotionMode })}
            aria-label="Motion intensity"
          >
            <option value="system">Match system</option>
            <option value="full">Full studio physics</option>
            <option value="reduced">Reduced motion</option>
          </select>
        </div>

        <div className="settings-row" style={{ paddingLeft: 0, paddingRight: 0, borderBottom: 'none' }}>
          <div>
            <div className="settings-row-title">Interface density</div>
            <p className="settings-row-desc">
              Switch between airy studio spacing and compact high-density rows for heavy tab sessions.
            </p>
          </div>
          <select
            className="select"
            value={store.settings.uiDensity}
            onChange={(e) => void updateSettings({ uiDensity: e.target.value as UiDensity })}
            aria-label="Interface density"
          >
            <option value="comfortable">Comfortable</option>
            <option value="compact">Compact</option>
          </select>
        </div>
      </div>

      <h2 className="section-label">AI &amp; Intelligence</h2>
      <div className="settings-group">
        <div className="settings-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 10 }}>
          <p className="settings-row-desc" style={{ margin: 0 }}>
            Context helps organize your work and makes it easier to pick up where you left off.
          </p>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', paddingTop: 4 }}>
            <div>
              <div className="settings-row-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Sparkles size={14} color="var(--accent)" />
                <span>Smart assistance</span>
                <span className="pill-status active">On</span>
              </div>
              <p className="settings-row-desc">
                Works automatically to organize your browser work and preserve useful context. No setup required.
              </p>
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 10,
              fontSize: 12,
              color: 'var(--text-secondary)',
              background: 'var(--bg-warm)',
              padding: '8px 11px',
              borderRadius: 'var(--radius-sm)'
            }}
          >
            <span>
              <Cpu size={12} style={{ verticalAlign: 'middle', marginRight: 6 }} />
              {aiCap?.reason ??
                "Enhanced AI isn't available on this browser. Context's smart features will continue working."}
            </span>
            {aiCap?.chromeBuiltinState === 'downloadable' && store.settings.aiSettings.provider !== 'disabled' && (
              <button
                type="button"
                className="btn btn-xs"
                disabled={enablingBuiltin}
                onClick={() => void handleEnableBuiltinAi()}
              >
                {enablingBuiltin ? 'Enabling...' : 'Enable browser AI'}
              </button>
            )}
          </div>
        </div>

        <div className="settings-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
            <div>
              <div className="settings-row-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span>Enhanced AI assistance</span>
                {(store.settings.aiSettings.provider === 'byo_openai' ||
                  store.settings.aiSettings.provider === 'byo_gemini' ||
                  store.settings.aiSettings.provider === 'local_ollama') && (
                  <span className={`pill-status ${aiCap?.readyForInference ? 'active' : ''}`}>
                    {aiCap?.readyForInference ? `Connected · ${aiCap.activeEngineLabel}` : 'Setup needed'}
                  </span>
                )}
              </div>
              <p className="settings-row-desc">
                Get richer summaries and suggestions using an AI service you choose.
              </p>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {(store.settings.aiSettings.provider === 'byo_openai' ||
                store.settings.aiSettings.provider === 'byo_gemini' ||
                store.settings.aiSettings.provider === 'local_ollama') && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={handleDisconnectExternalAi}
                >
                  Disconnect AI service
                </button>
              )}
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setShowAiServicePanel((prev) => !prev)}
                aria-expanded={showAiServicePanel}
              >
                {showAiServicePanel ? 'Hide options' : 'Connect an AI service'}
              </button>
            </div>
          </div>

          {showAiServicePanel && (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
                padding: '12px 14px',
                background: 'var(--bg-warm)',
                borderRadius: 'var(--radius-md)',
                border: '1px solid var(--border-subtle)'
              }}
            >
              <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12.5, fontWeight: 600 }}>
                <span>Assistance mode</span>
                <select
                  className="select"
                  value={store.settings.aiSettings.provider}
                  onChange={(e) => updateAiSettings({ provider: e.target.value as AiProviderMode })}
                  aria-label="AI assistance mode"
                >
                  <option value="auto">Automatic (Built-in smart features + browser AI when available)</option>
                  <option value="disabled">Built-in smart features only (Never use external or browser AI)</option>
                  <option value="local_ollama">Local AI app on this computer (Ollama)</option>
                  <option value="byo_openai">OpenAI (Your own API key)</option>
                  <option value="byo_gemini">Google Gemini (Your own API key)</option>
                </select>
              </label>

              {store.settings.aiSettings.provider === 'local_ollama' && (
                <>
                  <p style={{ margin: 0, fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                    Runs against Ollama directly on your own computer. Your tab titles and notes stay on this machine, requires Ollama installed locally, and needs no API key or billing.
                  </p>
                  <div className="settings-two-col">
                    <label style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                      Local Ollama address
                      <input
                        type="url"
                        className="input"
                        style={{ marginTop: 4 }}
                        placeholder="http://localhost:11434"
                        value={store.settings.aiSettings.ollamaEndpoint ?? 'http://localhost:11434'}
                        onChange={(e) => updateAiSettings({ ollamaEndpoint: e.target.value })}
                      />
                    </label>
                    <label style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                      Model name
                      <input
                        type="text"
                        className="input"
                        style={{ marginTop: 4 }}
                        placeholder="llama3.2"
                        value={store.settings.aiSettings.ollamaModel ?? 'llama3.2'}
                        onChange={(e) => updateAiSettings({ ollamaModel: e.target.value })}
                      />
                    </label>
                  </div>
                </>
              )}

              {(store.settings.aiSettings.provider === 'byo_openai' ||
                store.settings.aiSettings.provider === 'byo_gemini') && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div
                    style={{
                      fontSize: 12,
                      color: 'var(--text-secondary)',
                      lineHeight: 1.55,
                      background: 'var(--bg-surface)',
                      padding: '10px 12px',
                      borderRadius: 'var(--radius-sm)',
                      border: '1px solid var(--border-subtle)'
                    }}
                  >
                    <strong style={{ color: 'var(--text-primary)' }}>Before you connect this service:</strong>
                    <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
                      <li><strong>What it does:</strong> Writes smoother task capture notes, resume summaries, and Unsorted group ideas.</li>
                      <li><strong>What may be shared:</strong> Only cleaned tab titles, web addresses with secrets removed, and your saved notes — never full webpage contents, browsing history, incognito tabs, or excluded domains.</li>
                      <li><strong>Privacy &amp; charges:</strong> Selected metadata leaves your device directly to this provider only when you use those actions, requires your own API key, and may incur usage charges on your account.</li>
                    </ul>
                  </div>
                  <div className="settings-two-col">
                    <label style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                      Your API key (stored only on this device)
                      <input
                        type="password"
                        className="input"
                        style={{ marginTop: 4 }}
                        placeholder={store.settings.aiSettings.provider === 'byo_openai' ? 'sk-...' : 'AIza...'}
                        value={store.settings.aiSettings.apiKey ?? ''}
                        onChange={(e) => updateAiSettings({ apiKey: e.target.value })}
                      />
                    </label>
                    <label style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                      Model name (optional)
                      <input
                        type="text"
                        className="input"
                        style={{ marginTop: 4 }}
                        placeholder={store.settings.aiSettings.provider === 'byo_openai' ? 'gpt-4o-mini' : 'gemini-2.0-flash'}
                        value={store.settings.aiSettings.customModel ?? ''}
                        onChange={(e) => updateAiSettings({ customModel: e.target.value })}
                      />
                    </label>
                  </div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--text-primary)', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      className="tab-checkbox"
                      checked={store.settings.aiSettings.externalConsentGranted}
                      onChange={(e) => updateAiSettings({ externalConsentGranted: e.target.checked })}
                    />
                    <span>
                      I agree to send cleaned tab titles, token-stripped links, and task notes to this service when I generate summaries or drafts.
                    </span>
                  </label>
                </div>
              )}

              {(store.settings.aiSettings.provider === 'local_ollama' ||
                store.settings.aiSettings.provider === 'byo_openai' ||
                store.settings.aiSettings.provider === 'byo_gemini') && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    disabled={testingAi}
                    onClick={() => void handleTestAiConnection()}
                  >
                    {testingAi ? 'Checking connection...' : 'Allow access & test connection'}
                  </button>
                  {aiTestResult && (
                    <span style={{ fontSize: 12, color: aiTestResult.ok ? 'var(--accent)' : 'var(--danger-text)', fontWeight: 500 }}>
                      {aiTestResult.text}
                    </span>
                  )}
                </div>
              )}

              {(store.settings.aiSettings.provider === 'auto' ||
                store.settings.aiSettings.provider === 'disabled') &&
                aiTestResult && (
                  <span style={{ fontSize: 12, color: aiTestResult.ok ? 'var(--accent)' : 'var(--danger-text)', fontWeight: 500 }}>
                    {aiTestResult.text}
                  </span>
                )}
            </div>
          )}
        </div>
      </div>

      <h2 className="section-label">Automatic discovery &amp; privacy</h2>
      <div className="settings-group">
        <div className="settings-row">
          <div>
            <div className="settings-row-title">Pause live browser discovery</div>
            <p className="settings-row-desc">
              Stops listening to open-tab changes until resumed. Never reads webpage content or browsing history.
            </p>
          </div>
          <input
            type="checkbox"
            className="tab-checkbox"
            checked={store.settings.discoveryPaused}
            onChange={(e) => void updateSettings({ discoveryPaused: e.target.checked })}
            aria-label="Pause live browser discovery"
          />
        </div>

        <div className="settings-row">
          <div>
            <div className="settings-row-title">Include Incognito tabs (opt-in)</div>
            <p className="settings-row-desc">
              {incognitoAllowed === false
                ? 'Off in Chrome extensions settings. Even when enabled in Chrome, Context ignores Incognito unless you opt in here.'
                : 'Off by default. Incognito tabs remain memory-only in Live Desk and are never recorded in crash recovery.'}
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="badge">
              {incognitoAllowed === true ? 'Chrome Allowed' : incognitoAllowed === false ? 'Chrome Disabled' : 'Extension only'}
            </span>
            <input
              type="checkbox"
              className="tab-checkbox"
              checked={store.settings.incognitoOptIn}
              onChange={(e) => void updateSettings({ incognitoOptIn: e.target.checked })}
              aria-label="Include Incognito tabs"
            />
          </div>
        </div>

        <div className="settings-row" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
            <div>
              <div className="settings-row-title">Excluded domains</div>
              <p className="settings-row-desc">
                Domains listed here are kept out of automatic topic grouping.
              </p>
            </div>
            <form onSubmit={handleAddExcludedDomain} style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              <input
                type="text"
                className="input"
                style={{ width: '100%', maxWidth: 190, flex: '1 1 150px', padding: '6px 10px', fontSize: 12.5 }}
                placeholder="e.g., mail.google.com"
                value={domainInput}
                onChange={(e) => setDomainInput(e.target.value)}
                aria-label="Domain to exclude"
              />
              <button type="submit" className="btn btn-sm">
                <Plus size={13} />
                Exclude
              </button>
            </form>
          </div>

          {store.settings.excludedDomains.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
              {store.settings.excludedDomains.map((dom) => (
                <span key={dom} className="badge" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <span>{dom}</span>
                  <button
                    type="button"
                    onClick={() => void unexcludeDomain(dom)}
                    aria-label={`Remove ${dom} from excluded domains`}
                    style={{ background: 'transparent', border: 'none', padding: 0, cursor: 'pointer', display: 'inline-flex' }}
                  >
                    <X size={11} />
                  </button>
                </span>
              ))}
            </div>
          )}

          {(store.groupCorrections.excludedTabUrls?.length ?? 0) > 0 && (
            <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--border-subtle)' }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 6 }}>
                Excluded individual tab URLs
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {(store.groupCorrections.excludedTabUrls ?? []).map((url) => (
                  <span key={url} className="badge" style={{ display: 'inline-flex', alignItems: 'center', gap: 5, maxWidth: '100%' }}>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 260 }} title={url}>
                      {url}
                    </span>
                    <button
                      type="button"
                      onClick={() => void unexcludeTabUrl(url)}
                      aria-label={`Restore ${url} to grouping`}
                      style={{ background: 'transparent', border: 'none', padding: 0, cursor: 'pointer', display: 'inline-flex' }}
                    >
                      <X size={11} />
                    </button>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <h2 className="section-label">Workspace restoration &amp; checkpoints</h2>
      <div className="settings-group">
        <div className="settings-row">
          <div>
            <div className="settings-row-title">Where to open resumed tabs</div>
            <p className="settings-row-desc">
              Opening a dedicated new window keeps unrelated tasks separate and untouched.
            </p>
          </div>
          <select
            className="select"
            value={store.settings.restoreMode}
            onChange={(e) => void updateSettings({ restoreMode: e.target.value as RestoreMode })}
            aria-label="Restore window mode"
          >
            <option value="new-window">New browser window</option>
            <option value="current-window">Current window</option>
          </select>
        </div>

        <div className="settings-row">
          <div>
            <div className="settings-row-title">Skip tabs already open in Chrome</div>
            <p className="settings-row-desc">
              Avoids opening duplicate copies of URLs already open when resuming a workspace.
            </p>
          </div>
          <input
            type="checkbox"
            className="tab-checkbox"
            checked={store.settings.skipAlreadyOpenTabs}
            onChange={(e) => void updateSettings({ skipAlreadyOpenTabs: e.target.checked })}
            aria-label="Skip tabs already open in Chrome"
          />
        </div>

        <div className="settings-row">
          <div>
            <div className="settings-row-title">Automatic checkpoints before workspace edits</div>
            <p className="settings-row-desc">
              Saves a lightweight historical snapshot whenever you update workspace notes or restore an earlier checkpoint.
            </p>
          </div>
          <input
            type="checkbox"
            className="tab-checkbox"
            checked={store.settings.autoCheckpoints}
            onChange={(e) => void updateSettings({ autoCheckpoints: e.target.checked })}
            aria-label="Automatic checkpoints before workspace edits"
          />
        </div>

        <div className="settings-row">
          <div>
            <div className="settings-row-title">Confirm before deleting a workspace</div>
            <p className="settings-row-desc">
              Show a confirmation prompt before moving a saved workspace into Recovery.
            </p>
          </div>
          <input
            type="checkbox"
            className="tab-checkbox"
            checked={store.settings.confirmBeforeDelete}
            onChange={(e) => void updateSettings({ confirmBeforeDelete: e.target.checked })}
            aria-label="Confirm before deleting a workspace"
          />
        </div>
      </div>

      <h2 className="section-label">Local storage &amp; backups</h2>
      {importError && (
        <div className="banner banner-danger" role="alert">
          {importError}
        </div>
      )}
      <div className="settings-group">
        <div className="settings-row">
          <div>
            <div className="settings-row-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Shield size={14} color="var(--accent)" />
              <span>Local-only IndexedDB + extension storage</span>
            </div>
            <p className="settings-row-desc">
              {runtimeMode === 'extension'
                ? `Stored inside Chrome local extension storage & ContextVaultDB (${formattedStorage} across ${store.workspaces.length} workspace(s)). Zero remote servers.`
                : `Running in web preview using localStorage & IndexedDB (${formattedStorage} across ${store.workspaces.length} workspace(s)).`}
            </p>
          </div>
        </div>

        <div className="settings-row">
          <div>
            <div className="settings-row-title">Export workspace backup</div>
            <p className="settings-row-desc">
              Download all saved workspaces, threads, checkpoints, group rules, and notes as JSON.
            </p>
          </div>
          <button type="button" className="btn btn-sm" onClick={handleExport}>
            <Download size={14} />
            Export JSON
          </button>
        </div>

        <div className="settings-row">
          <div>
            <div className="settings-row-title">Import backup</div>
            <p className="settings-row-desc">
              Restore workspaces and group preferences from a previously exported Context JSON backup file.
            </p>
          </div>
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              style={{ display: 'none' }}
              onChange={(e) => void handleImportFile(e)}
            />
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={14} />
              Import JSON
            </button>
          </div>
        </div>

        <div className="settings-row">
          <div>
            <div className="settings-row-title">Delete all local data</div>
            <p className="settings-row-desc">
              Permanently erase all saved workspaces, checkpoints, recovery snapshots, and group rules stored on this device.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-danger btn-sm"
            disabled={
              store.workspaces.length === 0 &&
              store.groupCorrections.lockedGroups.length === 0 &&
              store.recoveryRecords.length === 0
            }
            onClick={() => setConfirmWipeOpen(true)}
          >
            <Trash2 size={14} />
            Delete all data
          </button>
        </div>
      </div>

      <h2 className="section-label">Help, Feedback &amp; Diagnostics</h2>
      <div className="settings-group" style={{ marginBottom: 24 }}>
        <div className="settings-row">
          <div>
            <div className="settings-row-title">Interactive onboarding &amp; guide</div>
            <p className="settings-row-desc">
              Revisit the first-run walkthrough anytime without losing any saved workspaces, checkpoints, or preferences.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void updateSettings({ onboardingCompleted: false })}
          >
            <BookOpen size={14} />
            Open User Guide
          </button>
        </div>

        <div className="settings-row">
          <div>
            <div className="settings-row-title">Bug reports, feature ideas &amp; source code</div>
            <p className="settings-row-desc">
              Submit voluntary feedback on GitHub Issues or inspect our public privacy policy. Nothing is ever sent automatically.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <a
              className="btn btn-sm"
              href="https://github.com/kanu-priy/Context/issues/new?labels=bug"
              target="_blank"
              rel="noopener noreferrer"
            >
              <Bug size={14} />
              Report a Bug
            </a>
            <a
              className="btn btn-sm"
              href="https://github.com/kanu-priy/Context/issues/new?labels=enhancement"
              target="_blank"
              rel="noopener noreferrer"
            >
              <LifeBuoy size={14} />
              Suggest Feature
            </a>
            <a
              className="btn btn-sm"
              href={typeof window !== 'undefined' && window.location.protocol.startsWith('http') ? './privacy' : './privacy.html'}
              target="_blank"
              rel="noopener noreferrer"
            >
              <Shield size={14} />
              Privacy Policy
            </a>
            <a
              className="btn btn-sm"
              href="https://github.com/kanu-priy/Context"
              target="_blank"
              rel="noopener noreferrer"
            >
              <ExternalLink size={14} />
              GitHub Repo
            </a>
          </div>
        </div>

        <div className="settings-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <div>
              <div className="settings-row-title">Redacted diagnostic report</div>
              <p className="settings-row-desc">
                Preview exact version, counts, and storage health before copying—strictly excludes URLs, tab titles, notes, and API keys.
              </p>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setShowDiagnosticsPreview((v) => !v)}
              >
                {showDiagnosticsPreview ? 'Hide preview' : 'Preview data'}
              </button>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => void handleCopyDiagnostics()}
              >
                <Copy size={14} />
                Copy redacted diagnostics
              </button>
            </div>
          </div>

          {showDiagnosticsPreview && (
            <pre
              style={{
                margin: 0,
                padding: 12,
                borderRadius: 'var(--radius-sm)',
                background: 'var(--bg-warm)',
                border: '1px solid var(--border-subtle)',
                fontSize: 12,
                overflowX: 'auto',
                color: 'var(--text-secondary)'
              }}
            >
              {redactedDiagnosticReport}
            </pre>
          )}
        </div>
      </div>

      <h2 className="section-label">About</h2>
      <div className="settings-group">
        <div className="settings-row">
          <div>
            <div className="settings-row-title">Context v1.0.0</div>
            <p className="settings-row-desc">
              Come back to your work, not just your tabs. Schema v{store.schemaVersion} · Manifest V3 · Zero Accounts.
            </p>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmWipeOpen}
        title="Delete all local workspaces?"
        description="This permanently removes every saved workspace, thread, checkpoint, recovery record, and group preference stored on this device."
        confirmLabel="Delete everything"
        onConfirm={() => {
          setConfirmWipeOpen(false);
          void wipeAllData();
        }}
        onCancel={() => setConfirmWipeOpen(false)}
      />
    </div>
  );
};
