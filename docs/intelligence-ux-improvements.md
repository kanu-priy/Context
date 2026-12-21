# Context — Intelligence UX Improvements Specification

**Document:** `docs/intelligence-ux-improvements.md`  
**Scope:** User-Friendly Language, Redesigned Settings Experience, Surface Copy Polish, and Verification Plan

---

## 1. UX Problems in the Current Experience

1. **Intimidating Developer Jargon Exposed to End Users:**
   - Current UI contains implementation terms such as `"Off (Local Deterministic)"`, `"Chrome Built-in AI (LanguageModel) is unavailable on this browser build"`, `"ReadyForInference"`, `"Applied local deterministic draft"`, and `"Unavailable"`.
2. **Settings Frames Smart Intelligence as Broken or Unconfigured:**
   - The `AI ASSISTANT (OPTIONAL & PRIVACY-FIRST)` section highlights a prominent `"Unavailable"` pill beside `AI Re-entry Brief & Capture Drafts`, displays a raw `<select>` of provider modes (`byo_openai`, `local_ollama`, `disabled`), and renders `"Grant host access & test AI connection"` even for on-device Chrome AI that needs no host access.
3. **Onboarding & Modals Overshare Technical Mechanics:**
   - Onboarding says `"Optional AI is OFF by default: Context runs 100% deterministically offline"`. Save Workspace says `"AI provider unavailable — applied local deterministic draft"` and `"(AI disabled)"`.
4. **Good Existing Behaviours Were Undersold:**
   - Context *already* creates useful drafts, clusters tabs automatically, shows reasons why tabs belong together, and builds cited Re-entry Briefs on Resume—users just weren't told clearly that smart assistance is **On** from minute one.

---

## 2. Plain-Language Copy Standards

| Old Developer Copy | New Plain-English Copy |
|---|---|
| `AI ASSISTANT (OPTIONAL & PRIVACY-FIRST)` | `AI & Intelligence` |
| `Off (Local Deterministic)` / `Disabled (Deterministic only)` | `On` (under Smart assistance) / `Built-in smart features only` |
| `Chrome Built-in AI (LanguageModel) is unavailable on this browser build.` | `Enhanced on-device browser AI isn't available on this browser. Context's smart features will continue working.` |
| `Provider authentication failed` / `API key missing...` | `Couldn't connect to your AI service. Check your API key, connection, and permissions.` |
| `Applied local deterministic draft (user-edited fields preserved)` | `Using Context's built-in assistance — your edits are preserved.` |
| `Prefilled from local tab titles and entities (AI disabled).` | `Prefilled using Context's built-in smart assistance.` |
| `Verified Local Summary` (badge in Resume Brief) | `Built-in smart summary` |
| `AI: chrome_builtin` / `AI: byo_openai` | `On-device AI` / `AI-assisted (OpenAI)` / `AI-assisted (Gemini)` / `Local AI (Ollama)` |

---

## 3. Redesigned `Settings → AI & Intelligence` Layout

Structure the section calmly using Context's existing `.settings-group` and `.settings-row` components without adding visual bloat:

### Header & Intro
- **Section Label:** `AI & Intelligence`
- **Intro Banner/Subtitle:** `"Context helps organize your work and makes it easier to pick up where you left off."`

### Card 1: **Smart assistance** (Always Prominent, Calm)
- **Status Badge:** `On` (styled cleanly with active accent pill when in `'auto'`, `'chrome_builtin'`, or local-only mode)
- **Description:** `"Works automatically to organize your browser work and preserve useful context. No setup required."`
- **Subtle Browser AI Note:**
  - If `chromeBuiltinState === 'available'`: `"Automatic on-device browser AI is active to further refine your summaries."`
  - If `chromeBuiltinState === 'downloadable'`: `"Your browser supports free on-device AI for richer summaries."` + optional compact button **`Enable browser AI`** (downloads cleanly via user click).
  - If `chromeBuiltinState === 'downloading'`: `"Your browser is downloading its built-in AI model in the background. Smart assistance keeps working in the meantime."`
  - Otherwise (Edge / unsupported hardware): `"Enhanced browser AI isn't available on this browser. Context's smart features will continue working."` (no alarming `"Unavailable"` badge).

### Card 2: **Enhanced AI assistance** (Progressive Disclosure)
- **Description:** `"Get richer summaries and suggestions using a local app or external AI service you choose."`
- **Collapsed State (Default for most users when `'auto'` or `'disabled'` without cloud/Ollama selected):**
  - Shows a single clean button: **`Connect an AI service`** (plus a subtle option `"Built-in features only"` toggle if the user wants to ensure even browser-native AI isn't used).
- **Expanded State (Only shown when user clicks `"Connect an AI service"` or already has Ollama/OpenAI/Gemini configured):**
  - Clean friendly choice list / selector:
    - `Automatic (Built-in smart features + browser AI when available)` — *Recommended*
    - `Built-in smart features only`
    - `Local AI app on this computer (Ollama)`
    - `OpenAI (Your own API key)`
    - `Google Gemini (Your own API key)`
  - Plain disclosure box answering all 5 user questions cleanly whenever an external provider (`byo_openai`, `byo_gemini`) is picked:
    1. **What it does:** Enhances workspace note drafts, Re-entry Brief summaries, and Unsorted group suggestions.
    2. **What is shared:** Only sanitized tab titles, token-stripped URLs, and workspace notes. Full webpage text, browsing history, incognito tabs, and excluded domains are never sent.
    3. **Where data goes:** Sent only from your browser directly to OpenAI / Google Gemini when you open Resume Task, Save Workspace, or Organize Unsorted.
    4. **API key & charges:** Requires your own API key and may incur usage charges on your provider account.
    5. **How to turn off:** Click **`Disconnect AI service`** anytime to return immediately to automatic on-device mode.
  - Shows `"Check connection & permissions"` button **only** for `local_ollama`, `byo_openai`, or `byo_gemini`.

---

## 4. Non-Blocking Performance & Reliability Guarantees

- **Zero UI Blocking:** `detectAiCapabilities()` runs asynchronously after Settings mounts; Live Desk, Workspace creation, Park/Undo Park, and Resume restoration never wait on `LanguageModel` initialization.
- **User Notes Are Sacred:** Whenever a local or cloud AI draft arrives asynchronously after modal open (`SaveWorkspaceModal`), `nameTouchedRef`, `noteTouchedRef`, and `nextTouchedRef` prevent overwriting anything the user has already edited.
- **Consistent Indicator Attribution:** Every Re-entry Brief (`ResumeTaskModal`) and Capture Draft (`SaveWorkspaceModal`) visibly indicates whether it came from `Built-in smart summary`, `On-device AI`, `Local AI (Ollama)`, or `AI-assisted (OpenAI / Gemini)`.
