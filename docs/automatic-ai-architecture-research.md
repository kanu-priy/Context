# Context — Automatic AI Architecture Research & Feasibility Analysis

**Date:** December 2026  
**Scope:** Product Architecture, Privacy & Feasibility Research (`docs/automatic-ai-architecture-research.md`)  
**Status:** Research Proposal — *No production code modified; awaiting approval*

---

## Executive Summary

Users expect Context to feel intelligent immediately upon installation—grouping messy tabs accurately, prefilling clear *"Where I left off"* and *"Next step"* notes, and summarizing unfinished work on resume—without hunting for an OpenAI/Gemini API key or staring at an `"Unavailable"` status badge in Settings.

Auditing the current codebase alongside browser-platform constraints reveals two critical facts:

1. **Pure Generative AI cannot be hard-required across all browsers on Day 1 without breaking Context's local-first, zero-account promise.**
   - **Chrome Built-in AI (`LanguageModel` / Gemini Nano)** requires desktop hardware meeting strict thresholds (~16 GB RAM, 4+ CPU cores, ~22 GB free storage, capable GPU/VRAM) and is unavailable on Microsoft Edge, Brave, older Chrome builds, or machines without downloaded weights.
   - **In-browser downloaded SLMs (WebLLM / Transformers.js)** require downloading 200 MB–700+ MB model weights per user, WebGPU/Offscreen Document orchestration under MV3 CSP, and slow cold starts on modest laptops.
   - **Developer-hosted Cloud AI** incurs ongoing token bills (`$0.15/1M` input tokens, `$0.60/1M` output tokens at standard mini/flash rates), creates severe abuse/scraping exposure on any unauthenticated public endpoint, and contradicts Context's *"your browsing data never leaves your device without consent"* guarantee.

2. **Context already ships an always-on local intelligence engine—but hides it behind `"Disabled"` and `"Unavailable"` developer terminology.**  
   In [`src/storage/schema.ts`](../src/storage/schema.ts), `DEFAULT_AI_SETTINGS.provider` defaults to `'disabled'`, and [`src/app/pages/SettingsPage.tsx`](../src/app/pages/SettingsPage.tsx) surfaces an `AI ASSISTANT (OPTIONAL & PRIVACY-FIRST)` section showing `Off (Local Deterministic)` or `Unavailable` when `chrome_builtin` isn't active. This creates the false impression that Context has no active intelligence unless a user supplies an API key.

**Recommendation for Context v1.0:** Adopt a **Hybrid 3-Tier Automatic Intelligence Architecture (`auto` default mode)**:
- **Tier 0 (Always-On Local Engine — Mandatory Baseline):** Runs automatically on 100% of browsers with zero setup, zero cost, and zero network egress—powering multi-signal tab grouping, automatic capture note drafts, Unsorted clustering, checkpoint diffs, drift detection, and evidence-cited Re-entry Briefs.
- **Tier 1 (Silent On-Device Generative Upgrade):** Automatically detects when **Chrome Built-in AI** is `'available'` (or a user's self-hosted Ollama is configured) and seamlessly upgrades phrasing and Unsorted clustering—without ever showing an error or blocking on hardware limits.
- **Tier 2 (Explicit Opt-In Cloud AI):** Available cleanly as an optional enhancement after explicit consent checkbox + API key + Chrome `optional_host_permissions` approval, never required and never transmitting data silently.

---

## 1. Audit of Current Implementation

### 1.1 Exact Component & Caller Inventory

| Layer | File | What Runs Today (Observed in Source) | Configuration Required? |
|---|---|---|---|
| **Settings Schema** | [`src/storage/schema.ts`](../src/storage/schema.ts#L27-L32) | `DEFAULT_AI_SETTINGS` sets `provider: 'disabled'`, `externalConsentGranted: false`, `ollamaEndpoint: 'http://localhost:11434'`, `ollamaModel: 'llama3.2'`. | Yes — user must manually change provider from `'disabled'`. |
| **Capability & Inference** | [`src/ai/aiProvider.ts`](../src/ai/aiProvider.ts#L35-L251) | `detectAiCapabilities()` checks `globalThis.LanguageModel` / `ai.languageModel`, Ollama URL, consent flag, and API key. `runStructuredAiPrompt()` runs bounded JSON prompts with a `7000ms` timeout (or `9000ms` for Unsorted). | Yes for generative calls: requires `chrome_builtin` on a supported build, running Ollama, or `externalConsentGranted: true` + API key. |
| **Privacy Redaction** | [`src/ai/privacyFilter.ts`](../src/ai/privacyFilter.ts#L1-L146) | `filterAuthorizedLiveTabs()` removes incognito tabs, restricted browser pages (`chrome://`), internal pages, excluded domains, and excluded URLs. `sanitizeTitleForAi()` & `sanitizeUrlForAi()` strip credentials, URL fragments, sensitive query parameters (`token`, `auth`, `code`, `jwt`, `password`, etc.), emails, JWTs, API key prefixes (`sk-`, `ghp_`, `AIza`, `xox*`), and high-entropy segments. | Always runs automatically before any AI packet is built. |
| **Context Packet Builder** | [`src/ai/contextBuilder.ts`](../src/ai/contextBuilder.ts#L77-L333) | `buildReentryContextPacket()` compiles `evidenceCatalog` (notes, thread notes, pinned/latest checkpoint diff, open matches, new drifted tabs, up to 4 activity events) + `allowedSourceIds` + `sanitizedTabSummaries` (up to 25 tabs). `buildCaptureContextPacket()` packs up to 18 sanitized tabs + entities + up to 8 groups. | Runs 100% locally. **Minor gap noted:** `workspace.name` (`workspaceName`) and `latestCheckpointLabel` are passed through without `sanitizeTitleForAi()` cleanup in lines 278 & 283. |
| **Output Validator** | [`src/ai/validation.ts`](../src/ai/validation.ts#L79-L264) | `validateAiReentryResponse()` parses JSON, enforces strict length bounds, rejects unverified task-completion hallucinations (`UNVERIFIED_COMPLETION_REGEX`) when tabs remain unchecked, and strips any `citedSourceIds` not in `packet.allowedSourceIds`. `validateAiCaptureResponse()` validates capture fields & allowed thread names. | Runs locally whenever generative output is returned; invalid JSON triggers clean deterministic fallback. |
| **AI Orchestrator** | [`src/ai/aiService.ts`](../src/ai/aiService.ts#L25-L452) | Provides 3 capabilities: `generateReentryBrief()`, `generateAiCaptureDraft()`, `suggestUnsortedClusters()`. Each computes a deterministic baseline (`buildDeterministicReentryBrief`, `buildDeterministicCaptureDraft`, `buildDeterministicUnsortedClusters`) and caches AI Re-entry Briefs in-memory (`CACHE_TTL_MS = 5 min`). | Short-circuits immediately to deterministic baseline if `aiSettings.provider === 'disabled'`. |
| **Grouping & Drift Engines** | [`src/grouping/similarity.ts`](../src/grouping/similarity.ts), [`src/workspace/driftDetector.ts`](../src/workspace/driftDetector.ts), [`src/workspace/checkpointDiff.ts`](../src/workspace/checkpointDiff.ts) | 100% deterministic multi-signal scoring (`PAIR_THRESHOLD = 2.65`, `HYSTERESIS_SWITCH_MARGIN = 1.2`), identifier extraction (`repo:`, `ticket:`, `local:`, `figma:`, `gdoc:`), live cross-window drift detection, and structural + note checkpoint diffs. | **Zero configuration.** Works offline automatically on installation. |
| **UI Callers** | [`ResumeTaskModal.tsx`](../src/app/components/ResumeTaskModal.tsx#L152-L186), [`SaveWorkspaceModal.tsx`](../src/app/components/SaveWorkspaceModal.tsx#L80-L169), [`CurrentTabsPage.tsx`](../src/app/pages/CurrentTabsPage.tsx#L88-L144), [`PopupApp.tsx`](../src/popup/PopupApp.tsx#L140-L165), [`SettingsPage.tsx`](../src/app/pages/SettingsPage.tsx#L336-L459) | - `ResumeTaskModal` always generates `reentryBrief` on open (shows `"Verified Local Summary"` or `"AI: <provider>"`).<br>- `SaveWorkspaceModal` pre-fills deterministic capture draft immediately and auto-enhances unmodified fields on mount when `provider !== 'disabled'`.<br>- `CurrentTabsPage` runs `buildDeterministicUnsortedClusters()` locally (`>= 2` tabs) and auto-enhances when `>= 4` unsorted tabs exist & `provider !== 'disabled'`.<br>- `PopupApp` provides a *"Draft"* button calling `generateAiCaptureDraft()`. | Core UI already behaves cleanly when offline, except `SettingsPage` labels everything as *"Optional"* and exposes `"Unavailable"` hardware states. |

### 1.2 Root Cause of Current UX Friction

When a user opens **Settings** (`SettingsPage.tsx` lines 336–459) and tries switching from `Disabled` to `Chrome Built-in AI (On-device)`:
1. `detectAiCapabilities()` sees no active `LanguageModel` on the browser (true on Microsoft Edge, many Windows/macOS machines without the ~22 GB disk prerequisite or un-downloaded weights, or unflagged Chrome profiles).
2. The UI immediately displays a dull pill **`Unavailable`** next to `AI Re-entry Brief & Capture Drafts`, plus:
   - `"Chrome Built-in AI (LanguageModel) is unavailable on this browser build."`
   - A manual button `"Grant host access & test AI connection"` (which isn't even needed for Chrome Built-in AI, since Chrome Built-in AI needs no host permissions!).
3. Because the default is `'disabled'`, users never experience any automatic generative upgrade even if their Chrome build actually **does** support `LanguageModel`, while users on unsupported browsers feel the feature is "broken."

---

## 2. Feasibility Analysis of Automatic AI Options

### Option A: Chrome Built-in AI (`LanguageModel` / Gemini Nano)

| Dimension | Finding |
|---|---|
| **API Availability & Browser Support** | Chrome Extensions gained official Prompt API (`LanguageModel`) support starting in **Chrome 138+** (alongside Summarizer, Translator, and Language Detector APIs). However, it is **absent on Microsoft Edge, Brave, Opera, Vivaldi, Firefox, and Chrome Android/iOS**. |
| **Hardware & Storage Gates** | Google requires desktop devices with roughly **>= 16 GB RAM**, **>= 4 CPU cores**, a supported GPU (typically 3–4+ GB VRAM for acceleration), and **>= 22 GB free disk space** (Chrome may also automatically evict the model if free space drops below ~10 GB). |
| **Availability & Gesture Constraints** | `await LanguageModel.availability()` returns `'unavailable' | 'downloadable' | 'downloading' | 'available'`. Crucially, if status is `'downloadable'`, calling `LanguageModel.create()` triggers a gigabyte-scale model download and **must happen inside a user gesture** (e.g., button click)—calling it automatically on startup throws `NotAllowedError`. |
| **Manifest / Permission Notes** | Standard stable Chrome 138+ exposes `LanguageModel` inside extension pages/workers without external network host permissions, though origin-trial tokens are required on older pre-stable channels (`manifest.json` currently targets `minimum_chrome_version: 116`). Notice `aiProvider.ts` currently only treats `'available'` as ready, ignoring `'downloadable'`. |
| **Verdict** | **Cannot be compulsory.** Too many real users run Edge, Chrome < 138, or laptops with < 16 GB RAM or < 22 GB free disk space. Ideal as an **automatic opportunistic tier** when `'available'`. |

---

### Option B: In-Browser Local Models (WebGPU / WebLLM / Transformers.js)

| Dimension | Finding |
|---|---|
| **Installation & Bundle Impact** | Chrome Web Store discourages bloating `.zip` packages with model weights. Even keeping the `.zip` lean requires shipping ONNX/TVM WASM + JS runtimes (~2–8 MB extra JS/WASM assets under `web_accessible_resources` due to MV3 CSP banning dynamic CDN code loading) and dynamically downloading 4-bit quantized weights into Cache API / IndexedDB on first run. |
| **Weight Sizes & Cold Start** | Tiny models still impose heavy downloads per user: e.g., **SmolLM2-360M (~200–300 MB)**, **Qwen3-0.6B (~400 MB)**, **Llama-3.2-1B-Instruct (~695 MB)**. On residential Wi-Fi, first-install downloads take 30s–5 minutes, plus 3–10 seconds shader compilation / VRAM warm-up before answering a prompt. |
| **MV3 Service Worker Constraint** | Manifest V3 terminates idle service workers. WebGPU/WebLLM **cannot** safely run inside `background.js`; it requires a dedicated Web Worker inside an open extension page (`index.html`/`sidepanel.html`) or an Chrome MV3 **Offscreen Document** (`offscreen` permission), consuming 500 MB–1.2 GB of RAM/VRAM alongside the user's browser tabs. |
| **Quality vs. Cost Trade-off** | Tiny models (360M–1B) frequently break strict JSON schemas (`validateAiReentryResponse` citations) and can hallucinate on multi-tab engineering sessions worse than Context's clean deterministic summarizer. |
| **Verdict** | **Too heavy and fragile for automatic default installation in Context v1.0.** Context aims to *reduce* browser memory pressure and clutter, not add a 700 MB VRAM footprint on top of 40 open tabs. Could only make sense as an explicit opt-in *"Download Offline Model"* power-user add-on in v2. |

---

### Option C: Managed Hosted AI (Developer-Funded Backend Proxy)

| Dimension | Finding |
|---|---|
| **Zero-Config UX** | Works immediately on any browser (Chrome, Edge, Brave, weak laptops) with consistent JSON reliability (`gpt-4o-mini` / `gemini-2.0-flash`). |
| **Estimated Token Usage & API Cost** | Average Context payload (`userPrompt` + `systemPrompt`) is compact: ~900–1,600 input tokens + ~250–400 output tokens (~1,300 input / 350 output average). At current standard pricing (`$0.15 / 1M` input tokens and `$0.60 / 1M` output tokens for both `gpt-4o-mini` and `gemini-2.0-flash`), one AI call costs **~$0.000405** (~2,470 calls per `$1`). |
| **Monthly Operating Cost Scenarios** | Assuming ~10 automatic calls per active user per day (~300 calls/month, if called automatically on captures, resumes, and unsorted sweeps):<br>- **1,000 MAU:** ~300K calls/mo ≈ **$121/month** + serverless proxy hosting (`$0–$20/mo`)<br>- **10,000 MAU:** ~3M calls/mo ≈ **$1,215/month** + Redis rate-limiting/WAF (`$50–$150/mo`)<br>- **50,000 MAU:** ~15M calls/mo ≈ **$6,075/month** *(not counting retry storms or abuse)* |
| **Abuse & Security Risk (Critical Blocker)** | Without user accounts or login, any public API URL embedded in an open extension bundle (`manifest.json` + JS assets are readable by anyone) can be extracted in seconds and abused by third-party scripts to drain your API budget. Preventing abuse requires accounts, CAPTCHAs, Chrome Identity / OAuth, or strict paid usage tiers. |
| **Privacy & Product Alignment** | Routing every user's open tabs to a central backend automatically breaks Context's non-negotiable positioning (`"No backend database, no mandatory signup, local-first by default"` and [`privacy.html`](../privacy.html)). |
| **Verdict** | **Inappropriate as a compulsory free baseline for v1.0.** Viable only in **v2+** as an explicit paid **Context Pro / Cloud Sync** tier with user authentication. |

---

### Option D: Hybrid Automatic Architecture (Recommended)

Instead of treating "AI" as a binary switch between `"Disabled"` and `"Manual Cloud API Key"`, structure Context intelligence as a **3-tier automatic waterfall** backed by Context's privacy sanitizer:

```text
Live Tabs / Saved Workspaces
          │
          ▼
[Privacy Filter & Redaction Gate]  <-- Strips incognito, chrome://, excluded domains,
          │                             query tokens, JWTs, emails, API keys, fragments
          ▼
[Tier 0: Always-On Local Context Engine (Compulsory Baseline — 0ms setup, 100% offline)]
  • Multi-signal project/topic grouping & confidence explanations
  • Auto-drafted Workspace names, "Where I left off", "Next step"
  • Evidence-backed Re-entry Briefs (notes + checkpoint diffs + cross-window drift)
  • App/domain Unsorted tab cluster detection
          │
          ├──► Browser exposes LanguageModel === 'available'
          │      └──► [Tier 1A: Chrome Built-in AI (On-Device Gemini Nano)]
          │             Enhances phrasing, summarizes notes & clusters Unsorted tabs locally
          │
          ├──► User configured Local Ollama & endpoint reachable
          │      └──► [Tier 1B: Local Ollama]
          │             Zero-cloud generative synthesis on user's machine
          │
          └──► User explicitly toggled Cloud AI + Consent Checkbox + Host Permission
                 └──► [Tier 2: Consented BYO Cloud AI (OpenAI / Gemini)]
                        Sends only sanitized, bounded JSON packet when invoked
```

---

## 3. Privacy & Chrome Web Store Compliance Analysis

### 3.1 Complete Data Audit: What Context Collects vs. What AI Sees

| Data Category | Used Locally? | Sent to Tier 1 (On-Device) | Sent to Tier 2 (Opt-In Cloud) | Privacy Rules & Redaction Behavior |
|---|---|---|---|---|
| **Webpage DOM / Body Content** | **Never** | **Never** | **Never** | Context does not declare `scripting`, `activeTab` DOM injection, or `<all_urls>`. |
| **Browser History API** | **Never** | **Never** | **Never** | Context only queries live open `chrome.tabs` metadata; `history` permission is not requested. |
| **Tab URLs** | Full URL stored locally in IndexedDB / Chrome Storage for restoration | **Sanitized only** (`sanitizeUrlForAi`) | **Sanitized only** (`sanitizeUrlForAi`) | Strips `http://user:pass@`, `#fragments`, tracking/auth query values (`token`, `auth`, `code`, `key`, `secret`, `jwt`, `password`, `email`, etc.), high-entropy IDs, JWTs, API key prefixes (`sk-`, `ghp_`, `AIza`), and limits path length to 96 chars. Never sends `chrome://`, `chrome-extension://`, incognito, or excluded URLs. |
| **Tab Titles** | Full title stored locally | **Sanitized** (`sanitizeTitleForAi`) | **Sanitized** (`sanitizeTitleForAi`) | Strips inline emails, JWTs, bearer/API tokens; truncates to 120 chars. |
| **User Notes (`Where I left off`, `Next step`, Thread notes)** | Stored locally in IndexedDB | **Sanitized** (`sanitizeTitleForAi`) | **Sanitized** (`sanitizeTitleForAi`) | Inline secrets/emails redacted via `sanitizeTitleForAi`. **AI is strictly read-only on saved user notes** (`SaveWorkspaceModal` never overwrites touched fields). |
| **Workspace Names & Checkpoint Labels** | Stored locally | Currently passed raw inside `ReentryContextPacket` | Currently passed raw inside `ReentryContextPacket` | **Hardening action before v1.1:** Wrap `workspace.name` and `latestCp.label` with `sanitizeTitleForAi()` in [`contextBuilder.ts`](../src/ai/contextBuilder.ts#L278-L283) so accidental emails/tokens in workspace titles are redacted too. |
| **Activity / Drift Metadata** | Local IDs, timestamps, window indices | Counts & sanitized labels only | Counts & sanitized labels only | Window counts and anonymized `srcId` handles (`tab:...`, `cp:...`) let `validation.ts` ground every AI claim strictly to verified evidence. |

### 3.2 Chrome Web Store Policy & Disclosure Requirements

Under Chrome Web Store **User Data Policy**, **Limited Use**, and **Prominent Disclosure** mandates:

1. **Zero Silent Transmission Rule:** Sending open tab URLs or titles to a remote AI backend in the background without prominent disclosure and clear user consent violates CWS Limited Use & Web Browsing Activity policies and directly contradicts Context's published [`privacy.html`](../privacy.html).
2. **Accurate Privacy Dashboard Declarations:**
   - **If Cloud AI remains opt-in BYO key (Tier 2):** Your Chrome Web Store privacy tab can accurately state that Context stores and processes tab metadata strictly locally by default, and transmits sanitized metadata to OpenAI or Google Gemini *only when the user enters their own API key, enables consent, and grants `optional_host_permissions`*.
   - **Strict Single Purpose:** Both grouping and Re-entry Brief generation directly serve Context's disclosed single purpose (*preserving and resuming unfinished browser work*). No data may ever be collected for analytics, profiling, or model training.
3. **In-UI Transparency When Cloud Calls Run:** Whenever Tier 2 sends a packet externally, UI controls must clearly indicate both the provider and sanitized scope (e.g., *"Drafting via OpenAI (URLs stripped of tokens, incognito omitted)"*).
4. **Prompt Injection & Secret Defense:** Keep external `tabIds` opaque and enforce `validateAiReentryResponse` so malicious page titles cannot inject fake actions or claim unverified task completion.

---

## 4. Proposed User Experience (Automatic Without Friction)

To eliminate the jarring `"Disabled"` / `"Unavailable"` provider experience seen in Settings today while staying honest and zero-config:

1. **Rename `provider: 'disabled'` Experience to `"Automatic (Local-First)"` / `'auto'` Baseline:**
   - New installations default to `'auto'` instead of `'disabled'`.
   - Under `'auto'`, Context **always** runs Tier 0 (local deterministic intelligence) and **automatically** upgrades to Chrome Built-in AI (`LanguageModel`) whenever `availability() === 'available'` on that device—with zero setup required.
2. **Replace Technical `"Unavailable"` Errors with Honest Calm Statuses:**
   - **Never show `"Unavailable"` as the main AI status pill.**
   - Show **`Active · On-device`** (when Chrome Built-in AI is `'available'` or Local Ollama responds), or **`Active · Local Engine`** (when running on Edge, Chrome without Gemini Nano, or offline—since Tier 0 IS actively generating summaries, drafts, and groupings!).
   - Move Chrome Built-in AI / Ollama / BYO Cloud configuration cleanly under an expandable **"AI Model Enhancement (Optional)"** disclosure in Settings:
     - If `LanguageModel.availability() === 'downloadable'`, offer a single explicit **`Download on-device model (free, ~1.5 GB)`** button (fulfilling Chrome's user-gesture rule cleanly!).
     - Only show `"Grant host access & test connection"` for `local_ollama`, `byo_openai`, or `byo_gemini`—**hide** the host-access button for Chrome Built-in AI because it makes no network calls.
3. **Make Every Workflow Feel Automatically Smart Out of the Box:**
   - **Save Workspace / Popup Quick Save:** Immediately pre-filled with a clear, human-readable workspace title, *"Where I left off"* summary, and *"Next step"* (upgraded in place if Tier 1/Tier 2 is active and the user hasn't typed yet).
   - **Resume Task Preflight:** Always renders the structured, evidence-backed **Re-entry Brief** (`Where you left off`, `Suggested next action`, `What changed since checkpoint`, `Still pending & tab availability`) cleanly attributed as `Local Summary` or `On-Device AI (<model>)` / `Cloud AI (<provider>)`.
   - **Unsorted Tabs:** Immediately surfaces high-precision multi-tab cleanup suggestions locally (`buildDeterministicUnsortedClusters`), and cleanly boosts ambiguous clustering when `'auto'` detects Chrome Built-in AI `'available'`.

---

## 5. Architecture Comparison & Recommendation

### 5.1 Provider Comparison Matrix

| Evaluation Criterion | Chrome Built-in Only | In-Browser WebGPU (WebLLM) | Hosted Backend Proxy (Free) | Pure Deterministic Only | **Hybrid 3-Tier (`auto` Default) — Recommended** |
|---|---|---|---|---|---|
| **Intelligence Quality** | High when available; **0% elsewhere** | Moderate (360M–1B JSON drift) | High (`gpt-4o-mini` / `gemini-2.0-flash`) | Good structural precision; template phrasing | **Consistent baseline everywhere + high phrasing where available** |
| **Reliability** | Low (~25–40% of desktop installs qualify today) | Medium (VRAM OOM / cold weight failures) | High (network dependent) | **100% deterministic, never fails** | **100% reliable (every tier falls back cleanly to Tier 0)** |
| **Privacy** | **100% on-device** | **100% on-device** | Low for default (centralizes browsing URLs) | **100% on-device** | **100% local by default; cloud strictly opt-in** |
| **Operating Cost** | **$0** | **$0** | **$120–$6,000+/mo** + abuse exposure | **$0** | **$0 developer cost** |
| **Install Friction** | Fails silently on unsupported hardware | 200–700 MB download wait | Needs anti-abuse / auth gate | **Zero friction** | **Zero friction on install** |
| **Browser Compatibility** | Chrome 138+ high-spec desktops only | WebGPU browsers w/ >= 4 GB GPU | All Chromium browsers (online) | **All Chromium MV3 browsers** | **All Chromium MV3 browsers (Chrome, Edge, Brave, Arc)** |
| **Maintenance Complexity** | Low–Medium | High (Offscreen doc, WASM CSP, cache eviction) | Very High (infra, billing, rate limits, auth) | Low | **Low–Medium (builds directly on existing `aiService.ts`)** |

### 5.2 Recommended Architecture Diagram

```mermaid
flowchart TD
    UI["Extension Surfaces\n(SaveModal, ResumeModal, Live Desk, Popup)"] --> Orchestrator["aiService.ts\nAlways-On Intelligence Orchestrator"]
    Orchestrator --> Filter["privacyFilter.ts + contextBuilder.ts\nStrip tokens/emails/incognito/excluded tabs"]
    Filter --> Tier0["Tier 0: Local Deterministic Engine (Always Active)\n• Similarity + Identifiers + Checkpoint Diff\n• Deterministic Capture Draft & Brief"]
    Tier0 -->|"Always ready immediately"| UI

    Filter --> Detect{"aiProvider.ts: Mode Resolution"}
    Detect -->|"provider = 'auto'\n& LanguageModel === 'available'"| Tier1A["Tier 1A: Chrome Built-in AI\n(On-Device Gemini Nano)"]
    Detect -->|"provider = 'local_ollama'\n& localhost reachable"| Tier1B["Tier 1B: Local Ollama\n(Self-Hosted)"]
    Detect -->|"provider = 'byo_openai' | 'byo_gemini'\n& consent + API key + host permission"| Tier2["Tier 2: Consented Cloud AI\n(Sanitized JSON Packet Only)"]
    Detect -->|"No generative provider ready"| Done0["Return Tier 0 Local Intelligence cleanly"]

    Tier1A --> Validate["validation.ts\nStrict JSON & Source ID Grounding"]
    Tier1B --> Validate
    Tier2 --> Validate
    Validate -->|"Valid & Grounded"| UI
    Validate -->|"Timeout / Invalid JSON / Offline"| Done0
```

---

## 6. Technical Limitations & Phased Plan (For Approval)

### Known Technical Limitations to Acknowledge Honestly
1. **Tier 0 phrasing is structured, not conversational prose:** Without a language model, automatic notes read cleanly and accurately (e.g., *"Paused 5 tabs (github.com, linear.app); last active on..."*) rather than freeform prose. Improving Tier 0 phrasing templates (using richer entity/thread synthesis) eliminates robotic phrasing without needing heavy weights.
2. **Edge / Low-RAM devices will run Tier 0 unless the user connects Ollama or BYO key:** Chrome Built-in AI cannot be forced onto Edge or 8 GB laptops.
3. **One minor sanitization improvement needed before auto-enabling generative upgrades:** In [`src/ai/contextBuilder.ts`](../src/ai/contextBuilder.ts#L278-L283), `workspaceName` and `latestCheckpointLabel` should pass through `sanitizeTitleForAi()` alongside titles and notes so no accidental email/token inside a workspace title reaches Tier 2.

### Proposed Next Implementation Phases (Pending Your Approval)

- **Phase 1 — Quick, Zero-Risk Fixes for v1.0 (Recommended Now):**
  1. Introduce `'auto'` as the default `AiProviderMode` (`Auto: Local Engine + On-Device Chrome AI when available`), migrating existing `'disabled'` defaults seamlessly or keeping an explicit `"Local Engine Only"` toggle for strict zero-LLM users.
  2. Fix `detectAiCapabilities()` so `'auto'` reports **`Active · On-device`** (if `LanguageModel === 'available'`) or **`Active · Local Engine`** (when running via Tier 0)—never showing an alarming `Unavailable` pill unless a user specifically tests a broken Ollama URL or invalid API key.
  3. Handle `LanguageModel.availability() === 'downloadable'` in Settings with an explicit user-gesture download button (`"Download Chrome On-Device AI"`), and hide `"Grant host access & test connection"` when using on-device Chrome AI.
  4. Apply `sanitizeTitleForAi()` to `workspaceName` and `latestCheckpointLabel` inside `buildReentryContextPacket()`.

- **Phase 2 — Smarter Tier 0 Offline Intelligence (v1.1):**
  1. Enrich `buildDeterministicCaptureDraft()` and `buildDeterministicReentryBrief()` with thread-aware summaries, domain diversity summaries, and checkpoint delta phrasing so even Tier 0 feels genuinely smart without any LLM.
  2. Add lightweight pure-JS BM25 / character n-gram clustering inside `buildDeterministicUnsortedClusters()` so Unsorted tab grouping discovers semantic topic clusters across unknown domains without relying only on `KNOWN_APP_TOPICS`.

- **Phase 3 — Optional Managed Pro Cloud AI (v2.0 Only If Launch Traction Justifies Infra):**
  - Introduce authenticated optional cloud accounts (`Context Pro`) only if daily active users request zero-key cloud summaries across devices, isolating abuse control, billing, and privacy opt-in cleanly from the free local-first extension.

---

### Ready for Your Decision

**Should I proceed with implementing Phase 1 (switching default mode to `auto` on-device hybrid, removing confusing `"Unavailable"` UI states, adding `downloadable` user-gesture support, and hardening `workspaceName`/`checkpointLabel` sanitization)?**
