# Context — Final MVP Specification, Design System & Validation Plan

**Date:** December 5, 2026  
**Version:** 1.0 (MVP)  

---

## 1. Product Architecture & Surfaces

Context runs as a **Chrome Extension (Manifest V3)** with two clean surfaces backed by shared domain & storage modules:

1. **Extension Popup (`popup.html`):** Compact quick-capture & quick-resume surface (opens on toolbar click) showing current window tab count, top smart-group suggestion, quick "Open Context Workspace" button, and one-click access to recent workspaces.
2. **Main Workspace Application (`index.html`):** Full-tab editorial workspace UI (`chrome-extension://<id>/index.html`) opened via the popup, action menu, or keyboard shortcut—giving calm desktop-first typography and spacious layout without hijacking Chrome's New Tab page.
   - When opened outside the extension runtime (e.g., `npm run dev` local browser preview), Context explicitly detects the absence of `chrome.tabs` / `chrome.storage` and runs in a **clearly badged "Preview Mode (Simulated Browser Data)"** so real browser data and simulated preview data are never conflated.
3. **Background Service Worker (`background.ts`):** Stateless-safe MV3 service worker handling extension lifecycle, installation onboarding launch, safe restoration orchestration across service-worker boundaries, and runtime message routing.

---

## 2. Permissions & Privacy Architecture

### Manifest V3 Permissions
- `tabs`: Read open tab titles, URLs, favicons, pinned state, and window membership when the user opens Context, and open tabs on explicit restore.
- `storage`: Persist workspaces, settings, schema version, and onboarding state locally via `chrome.storage.local` (backed by quota-safe chunking/validation and IndexedDB fallback/mirror if needed, keeping `chrome.storage.local` as primary MV3-compatible source of truth up to `unlimitedStorage`-free safe limits, with explicit size monitoring).
- `tabGroups` (optional / graceful fallback): Preserve or optionally apply a Chrome Tab Group label when restoring into an existing window if supported.

### Explicit Non-Permissions
- **No `<all_urls>` or host permissions.**
- **No `history` permission.**
- **No `scripting` or content scripts.**
- **No external network requests for analytics or AI.** (Favicons use Chrome's provided `favIconUrl` with a clean domain-initial SVG fallback—no external favicon proxy calls that leak visited domains to third parties.)

---

## 3. Data Model, Schema Versioning & Migration

```ts
export const CURRENT_SCHEMA_VERSION = 1;

export interface SavedTab {
  id: string;              // Stable UUID (never ephemeral Chrome tab.id)
  url: string;             // Validated safe http(s) URL
  title: string;           // Non-empty display title
  faviconUrl?: string;     // Data URL or safe http(s) favicon URL from Chrome
  position: number;        // 0-based tab order
  pinned: boolean;         // Preserved pinned state
}

export interface Workspace {
  id: string;              // Stable UUID
  name: string;            // Required, trimmed workspace title
  description?: string;    // Optional short subtitle
  contextNote: string;     // "Where I left off"
  nextStep: string;        // "Next step"
  tabs: SavedTab[];        // Ordered saved tabs
  createdAt: number;       // Epoch ms
  updatedAt: number;       // Epoch ms
  lastOpenedAt?: number;   // Epoch ms of last successful resume
}

export interface UserSettings {
  theme: 'light' | 'dark';
  restoreMode: 'new-window' | 'current-window';
  skipAlreadyOpenTabs: boolean;
  confirmBeforeDelete: boolean;
  onboardingCompleted: boolean;
  permissionsAcknowledged: boolean;
}

export interface ContextStoreV1 {
  schemaVersion: 1;
  workspaces: Workspace[];
  settings: UserSettings;
  lastError?: string | null;
}
```

### Validation & Safety
- All reads/writes pass through Zod/type-guarded runtime validators (`validateStore`, `validateWorkspace`, `validateSafeUrl`).
- Unsafe URL schemes (`javascript:`, `data:`, `vbscript:`, `file:` unless explicitly browser-safe, `chrome-extension:` loops) are blocked on save and flagged during restoration.
- Export format: versioned JSON (`context-backup-v1-<date>.json`) with checksum/metadata and safe import validation (merge or replace with preview).
- Migration pipeline: `migrateStore(rawData)` upgrades older schema versions cleanly before rendering.

---

## 4. Core Capabilities & Deterministic Smart Grouping

### 4.1 Smart Tab Identification (Transparent, Deterministic Rules)
Given open tabs in the focused/selected browser window(s):
1. **Filter noise:** Exclude `chrome://`, `chrome-extension://` (including Context itself), empty `about:blank`, and New Tab pages from grouping suggestions (still visible if user wants to inspect, or marked clearly as browser-internal).
2. **Duplicate Detection:** Normalize URLs (strip tracking params like `utm_*`, trailing slash normalization, hash preservation where meaningful) to flag exact or near-duplicate open tabs with a clear `"Duplicate"` badge.
3. **Multi-Signal Clustering (Why it's NOT domain-only):**
   Two tabs get a positive affinity edge only when backed by meaningful work signals—never merely because both are on `google.com` or `github.com`:
   - **Shared Topic / Subject Tokens:** Tokenized page titles & URL path slugs (stop-word filtered, stem-light normalized). High Jaccard/overlap on meaningful terms (e.g., `"acme"`, `"internship"`, `"engineering"`, `"oauth"`, `"webpack"`) links pages *across different domains* (e.g., company careers page + LinkedIn recruiter + resume doc + application form).
   - **Workflow / Intent Affinity:** Lightweight deterministic classifiers for common browser workflows (`careers/jobs/apply/lever/greenhouse`, `docs/reference/github/stackoverflow`, `research/scholar/arxiv/pdf`) boost cross-domain grouping when sharing topic tokens or adjacent tab positions.
   - **Domain + Path Prefix Affinity:** Same domain *plus* shared meaningful path segment (e.g., `github.com/org/repo/...` or `docs.python.org/3/library/...`) groups tabs tightly, whereas unrelated paths on generic portals (`google.com`, `youtube.com`) do NOT get grouped by domain alone.
   - **Window & Adjacency Bonus:** Tabs sitting consecutively in the same browser window get a small proximity boost when paired with title/subject overlap.
4. **Human-Readable Explanation:** Every suggested group generates a specific, truthful reason string listing the actual matched signals, e.g.:
   > *"Suggested because 5 tabs reference 'Acme' / 'Internship' across careers, application, and docs in Window 1."*
5. **User Control:** Users can click **Select group**, **Dismiss suggestion**, edit the selection manually, or ignore suggestions entirely and pick tabs individually.

### 4.2 Reliable Workspace Restoration
When the user clicks **Resume workspace**:
1. Prevent duplicate concurrent restores via an in-flight restoration lock per workspace ID.
2. Validate every saved URL before calling `chrome.tabs.create` / `chrome.windows.create`.
3. If `skipAlreadyOpenTabs` is enabled (or user chooses), inspect open tabs across windows to avoid duplicating already-live URLs unless user requests a fresh window.
4. Default (`new-window`): create a dedicated new browser window containing the first valid tab, then create remaining tabs in exact `position` order, applying `pinned: true` where saved (preserving pinned-before-unpinned Chrome ordering rules gracefully).
5. Per-tab error resilience: if a URL is invalid, blocked (`chrome://` restricted), or fails to create, record the specific tab title, URL, and error reason without aborting the remaining tabs.
6. Update `lastOpenedAt` only if at least one tab opened, and display a clear restoration status banner:
   - **Success:** *"Resumed 6 tabs in a new window. Other windows untouched."*
   - **Partial failure:** *"Opened 5 of 6 tabs. 1 URL could not be restored"* with the exact failed tab(s) listed and an option to copy or edit the URL.

---

## 5. UI/UX Design System

### 5.1 Aesthetic Direction
**Editorial, calm, desktop-first productivity tool.** High craft, quiet confidence, zero AI-slop (no purple/blue gradients, no glassmorphism, no bloated 3-column card grids, no fake charts).

### 5.2 Color Tokens
| Token | Light Mode (Primary) | Dark Mode (Polished Secondary) | Usage |
| :--- | :--- | :--- | :--- |
| `--bg-canvas` | `#F7F7F4` | `#161817` | Main application background |
| `--bg-surface` | `#FFFFFF` | `#1E211F` | Workspace detail, list panels, modals |
| `--bg-subtle` | `#F0F0EC` | `#262A27` | Hover rows, sidebar active pill, badges |
| `--text-primary` | `#202321` | `#ECEDE9` | Headings, tab titles, notes |
| `--text-secondary` | `#636965` (accessible contrast on `#F7F7F4`) | `#9BA19D` | Metadata, domains, timestamps |
| `--text-muted` | `#777D79` | `#7F8581` | Hints, placeholders |
| `--border-subtle` | `#E7E8E3` | `#2D322F` | Hairline dividers, inputs |
| `--border-strong` | `#D1D4CC` | `#3E4440` | Focused inputs, active frames |
| `--accent` | `#39765A` | `#4E9A76` | Primary CTAs (`Resume workspace`, `Save workspace`), active selection |
| `--accent-hover` | `#2E614A` | `#5DB089` | Hover state for primary CTA |
| `--accent-tint` | `#EDF4F0` | `#1E2F26` | Suggested group tint, selected tab row |
| `--warning` | `#9A6324` | `#D99B52` | Partial restore / duplicate / unsaved warning |
| `--danger` | `#A63B32` | `#D96B62` | Destructive delete / invalid URL |

### 5.3 Typography Scale
- **UI Font:** `'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif` (system fallback clean; bundled local or crisp system stack with no external tracking fonts needed).
- **Editorial Display Font:** `'Instrument Serif', Georgia, serif` (used selectively for main page/workspace editorial titles, keeping size restrained and legible).
- **Monospace:** `'JetBrains Mono', ui-monospace, monospace` (for URLs/metadata badges where appropriate).
- **Scale:**
  - Page / Workspace Hero Title: `28px` / `1.2` line-height (Instrument Serif)
  - Section Heading: `14px` uppercase/tracked or `15px` semibold (`#202321`)
  - Workspace List Name: `15px` medium
  - Tab Row Title: `13.5px` medium
  - Context Note / Next Step Body: `14px` / `1.55` line-height
  - Metadata / Domain / Timestamp: `12px`

### 5.4 Layout & Information Architecture
- **Compact Left Sidebar (`220px`):**
  - Wordmark (`Context` + subtle dot/mark)
  - 3 primary destinations ONLY:
    - `Current Tabs` (with live open-tab count pill)
    - `My Workspaces` (with saved count)
    - `Settings`
  - Footer: Unobtrusive local-first privacy indicator (`Local-only · No cloud sync`).
- **Spacious Main Area (`max-width: 820px` centered reading column):**
  - Generous purposeful whitespace, hairline `1px` borders, structured list rows instead of identical card grids.
  - Inline context brief ("Where I left off" and "Next step") styled like a clean notebook/editorial header block, directly editable without switching modes or losing focus.

---

## 6. Product Validation Plan (Post-MVP Field Testing)

Before adding *any* future feature (Part 15), validate with 5–8 representative users (students, developers, researchers) over 5 days:

### Behavioral Signals to Observe
1. **First-use comprehension:** Can they explain what Context is for within 30 seconds of onboarding without help?
2. **Suggestion clarity:** Do suggested groups make sense, and do users accept or refine them rather than dismissing all?
3. **Note habit:** Do users actually write a short "Where I left off" and "Next step" note, or leave them blank?
4. **Return & Resume:** Do users come back >24 hours later and click **Resume workspace**?
5. **Trust & Reliability:** Did restoration open the right tabs in the right order without touching unrelated windows?

### Quantitative Success Indicators (No Vanity Metrics)
- **Workspace Resumption Rate:** % of saved workspaces that are opened/resumed at least once within 7 days.
- **Note Completion Rate:** % of saved workspaces containing a non-empty `contextNote` or `nextStep`.
- **Restoration Reliability Rate:** % of tab restorations succeeding without error (target >99% for valid HTTP/HTTPS URLs).
- **Time-to-Save & Time-to-Resume:** Median seconds from opening Context to saving a task (<20s) and from opening Context to resuming (<5s).
- **7-Day Retention:** Users actively saving/resuming at least 2 distinct workspaces across the week.
