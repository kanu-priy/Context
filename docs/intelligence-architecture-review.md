# Context — Intelligence Architecture Review

**Document:** `docs/intelligence-architecture-review.md`  
**Scope:** Current Implementation Audit, Feature-by-Feature Capability Map, and Hybrid Automatic Architecture (`auto`)

---

## 1. Current Implementation Audit

A full code audit across `src/ai/`, `src/storage/`, `src/grouping/`, `src/workspace/`, `src/popup/`, and `src/app/` shows that Context already possesses a complete local intelligence foundation—but configuration defaults and provider checks prevent automatic generative upgrades and present confusing developer terminology in the UI.

### 1.1 Existing Modules Audited

| File | Current Behaviour | Dependency on Generative AI? | Current Friction / Limitation |
|---|---|---|---|
| `src/storage/schema.ts` | `DEFAULT_AI_SETTINGS` sets `provider: 'disabled'`, `externalConsentGranted: false`. `sanitizeAiSettings()` only accepts `'chrome_builtin'`, `'local_ollama'`, `'byo_openai'`, `'byo_gemini'`, or `'disabled'`. | No — schema validation and migration run locally. | Fresh installs start with `'disabled'`, so even users on Chrome builds with an active on-device model never get automatic upgrades without opening Settings. |
| `src/ai/aiProvider.ts` | `detectAiCapabilities()` checks `LanguageModel` / `ai.languageModel`, Ollama URL, external consent, and API key. `runStructuredAiPrompt()` executes prompts with 7s–9s timeouts. | Only when `provider !== 'disabled'`. | Checks `availability === 'available'` only; when `'unavailable'` (e.g. Microsoft Edge or <22 GB free disk) it returns `"Chrome Built-in AI (LanguageModel) is unavailable on this browser build."`. Does not support `'auto'` resolution or user-gesture `'downloadable'` handling. |
| `src/ai/aiService.ts` | Implements `generateReentryBrief()`, `generateAiCaptureDraft()`, and `suggestUnsortedClusters()`. Always computes deterministic baselines (`buildDeterministicReentryBrief`, `buildDeterministicCaptureDraft`, `buildDeterministicUnsortedClusters`) and caches AI briefs for 5 minutes. | Hybrid: returns deterministic output immediately if `disabled` or on timeout/error/malformed JSON. | Cache key tracks `${workspace.id}:${workspace.updatedAt}:${latestCheckpointId}:${driftSignature}:${provider}:${modelKey}`. |
| `src/ai/contextBuilder.ts` | `buildReentryContextPacket()` aggregates user notes, thread notes, pinned checkpoints, checkpoint diff, cross-window open matches, new live drift, saved tabs (max 25), and activity events (max 4). `buildCaptureContextPacket()` packs up to 18 sanitized tabs + entities. | None — pure local packet construction. | `workspaceName` and `latestCheckpointLabel` are copied without `sanitizeTitleForAi()`, unlike notes and tab titles. |
| `src/ai/privacyFilter.ts` | `filterAuthorizedLiveTabs()` strips incognito, restricted, internal, excluded domains/URLs. `sanitizeUrlForAi()` & `sanitizeTitleForAi()` remove credentials, fragments, auth/token/secret query params, JWTs, emails, and key prefixes. | None — pure local redaction gate. | Runs reliably before every AI call. |
| `src/ai/validation.ts` | `validateAiReentryResponse()` & `validateAiCaptureResponse()` reject malformed JSON, hallucinated completion claims while tabs remain unchecked, unknown `citedSourceIds`, and invented thread names. | Only runs to guard generative responses. | Falls back cleanly to deterministic output if invalid. |
| `src/grouping/similarity.ts` | Multi-signal scoring across identifiers (`repo:`, `ticket:`, `local:`, `figma:`, `gdoc:`), tokens, paths, opener relationships, hysteresis (`HYSTERESIS_SWITCH_MARGIN = 1.2`), manual locks, and confidence reasons. | **0% LLM dependency.** | Runs completely locally on all tabs across windows. |
| `src/workspace/driftDetector.ts`, `checkpointDiff.ts`, `workspaceService.ts` | Live drift detection, structural + note checkpoint comparisons, and `buildDeterministicCaptureDraft()`. | **0% LLM dependency.** | Fully automatic and reliable offline. |

### 1.2 What Works Automatically Without AI vs. What Uses Generative AI

| Capability | Works Without AI? | What Local Logic Produces | What Local / External Generative AI Adds |
|---|---|---|---|
| **Discover & Group Open Tabs** | **Yes (100% local)** | Multi-signal clustering, cross-window badges, group reasons, Unsorted separation, lock/merge/split corrections. | No LLM calls needed or used — prevents latency, flickering, and API waste. |
| **Save / Capture Notes & Title Draft** | **Yes (100% local)** | Prefills workspace title from dominant entities/title + `"Where I left off"` + `"Next step"` immediately. | Rewrites draft into more natural task prose and optionally suggests per-thread descriptions when multiple groups are saved. |
| **Re-entry Brief (Resume Task)** | **Yes (100% local)** | Displays exact saved `"Where I left off"` note, `"Next step"`, checkpoint delta, open/missing/drifted tabs, and cited evidence chips. | Synthesizes scattered notes, thread states, drift changes, and open tabs into concise prose strictly cited to verified evidence IDs. |
| **Unsorted Tab Cleanup Suggestions** | **Yes (100% local)** | Groups recognizable app workflows (`AI Research Threads`, `Inbox & Messages`, `Coding Practice`, etc.) and shared clean domains (`>= 2` tabs). | Identifies subtle cross-domain project intent among unrelated-looking domains when `>= 4` ambiguous tabs remain. |
| **Drift Detection & Checkpoint Diffs** | **Yes (100% local)** | Exact structural diff (`+added`, `-removed`, note edits) and live cross-window drift banners (`Fold drifted tabs` / `Add related tabs`). | Not routed to LLM; exact precision is essential. |

### 1.3 What Requires API Keys vs. Local Models vs. What Happens on Failure

- **Requires API Key + Consent + Host Permission:** `byo_openai` (`https://api.openai.com/*`) and `byo_gemini` (`https://generativelanguage.googleapis.com/*`).
- **Requires Running Local Companion App + Host Permission (`http://localhost/*` or `http://127.0.0.1/*`):** `local_ollama`.
- **Requires Browser Hardware Support:** Chrome Built-in AI (`chrome_builtin`) requires Chrome 138+ desktop builds with Gemini Nano supported/downloaded (approx. >= 16 GB RAM, 4+ CPU cores, >= 22 GB free disk space, supported GPU). Microsoft Edge, Brave, older Chrome versions, and constrained laptops do **not** expose `LanguageModel`.
- **Behaviour on Failure / Offline / Unavailability:** All 3 AI entry points catch `AiUnavailableError`, HTTP errors, timeouts (7s–9s), or invalid JSON and return deterministic results cleanly while **preserving user-typed fields (`nameTouchedRef`, `noteTouchedRef`, `nextTouchedRef`)**. No tab management, saving, parking, or restoration ever blocks or depends on AI.

---

## 2. Target Intelligence Architecture (3-Tier Hybrid `auto`)

Context should follow one simple rule: **Use the simplest reliable method for every job, keep core intelligence always-on locally, enhance automatically when an on-device model is ready, and keep external AI strictly optional and opt-in.**

### 2.1 Capability Routing Matrix

| Feature | Preferred Method | Why |
|---|---|---|
| Detect related tabs & form topic groups | Local multi-signal engine | Instant (<10ms–100ms), deterministic, predictable hysteresis, zero token cost. |
| Compare checkpoints & detect window drift | Local structural & entity comparison | Exact tab/URL diffing must never rely on probabilistic LLM guesses. |
| Pre-fill capture drafts & baseline Re-entry Brief | Always-on local engine | Guaranteed immediate availability on Day 1 for every browser. |
| Smooth prose summaries, thread descriptions & ambiguous Unsorted hints | Chrome Built-in AI (`'available'`) when in `'auto'` mode, else local fallback; optional Ollama | Runs completely on-device without billing or external transmission when supported. |
| Deeper cross-domain project synthesis (user choice) | Opt-in OpenAI / Gemini (`byo_openai` / `byo_gemini`) | Higher reasoning ceiling for users who choose to connect an API key with consent. |

### 2.2 Evaluation of Chrome Built-in AI vs. Ollama

- **Chrome Built-in AI:** Great zero-network upgrade **only when `availability() === 'available'`**. Because `'downloadable'` triggers a multi-hundred-MB to GB model fetch and throws `NotAllowedError` if invoked without a user click, Context must **never** trigger downloads silently on startup. Instead, in `'auto'` mode:
  - `'available'` -> use `chrome_builtin` silently on explicit Re-entry Brief / Capture / >=4-Unsorted-tab moments.
  - `'downloadable'` -> remain fully active via built-in smart assistance, and offer a calm manual Settings action to download on-device browser AI when the user wants it.
  - `'unavailable'` / `'downloading'` -> run seamlessly on built-in smart assistance without error banners.
- **Local Ollama:** Never auto-probed blindly on startup (to avoid spurious localhost network/permission prompts on users who don't use Ollama). Activated when the user explicitly selects Local Ollama in Enhanced AI settings and grants `localhost` / `127.0.0.1` permission.

```mermaid
flowchart LR
    Action["User Action\n(Save Task / Resume Task / Organize Unsorted)"] --> Sanitize["privacyFilter & contextBuilder\nRedact secrets & exclude incognito/blocked domains"]
    Sanitize --> Baseline["Built-in Smart Engine\nAlways ready offline in <20ms"]
    Sanitize --> Router{"AI Mode\n(Default: 'auto')"}
    Router -->|"'auto' or 'chrome_builtin'\n& LanguageModel === 'available'"| Nano["On-Device Browser AI\n(Zero network egress)"]
    Router -->|"'local_ollama'\n& Local endpoint ready"| Ollama["Local Ollama App\n(On-device localhost)"]
    Router -->|"'byo_openai' / 'byo_gemini'\n& Explicit consent + API key"| Cloud["Connected Cloud AI\n(Sanitized JSON only)"]
    Router -->|"Local-only mode or unavailable"| Baseline
    Nano --> Validate["Strict Validator\nVerify JSON + allowed source IDs"]
    Ollama --> Validate
    Cloud --> Validate
    Validate -->|"Pass"| Render["UI Shows Enhanced Result + Clear Label"]
    Validate -->|"Timeout / Error / Bad JSON"| Baseline
```

### 2.3 Backward Compatibility & Settings Migration

- New installs (`DEFAULT_AI_SETTINGS`) start with `provider: 'auto'`.
- Existing stores with saved `provider: 'disabled'` are preserved cleanly (respecting users who explicitly turned external/generative AI off — labelled `"Built-in smart features only"`). Note: legacy test fixtures and v1 migration logic must be reviewed explicitly so `'auto'` default and `'disabled'` local-only override both behave predictably.
