# 06 — Complete UX, UI & Multi-Theme Design Specification

**Status:** Implementation-Ready Design System & Screen Specification  
**Design Ethos:** Expressive Creative Studio × Tactile Workspace — Calm, Intentional, Local-First Craft

---

## A. Visual Direction & Brand Identity

### 1. Aesthetic Positioning
Context looks like an independent tactile notebook studio rather than an enterprise SaaS dashboard or a generic AI extension:
- **Avoided Clichés:** Zero glowing purple-cyan "AI slop" gradients, zero fake productivity gauges, zero cluttered 4-column tables, zero intrusive mascot chatbots inside work views.
- **Craft Pillars:** Warm layered paper/card surfaces, crisp typographic hierarchy pairing expressive Editorial Serif headings with sharp UI Sans and crisp Monospace URLs/counters, tactile folder/ribbon metaphors, and purposeful physics-driven Motion.

### 2. The Context Symbol
A crisp geometric mark engineered for recognizability from `16×16` browser toolbar icons up to `128×128` hero stamps:
- **Geometry:** Two offset stacked rectangular tab cards tilted/stepped slightly (`rx=3`), joined along their right spine by a continuous curved **bookmark resumption ribbon** forming a stylized open `C` silhouette.
- **Toolbar Icon States:**
  - *Default:* Solid accent outer frame + crisp cutout card gap (`16px` pixel-snapped on 1px grid).
  - *Paused Discovery:* Subtle muted slate fill + amber dot indicator at corner.
  - *Badge Overlay:* Crisp tabular count (`<= 99` or `99+`) in theme accent.

---

## B. Complete Multi-Theme System (4 Themes × Light & Dark Variants)

Every UI surface renders identically across **8 complete variants** (`Studio Light/Dark`, `Orbit Light/Dark`, `Greenhouse Light/Dark`, `Archive Light/Dark`) driven purely by CSS Custom Properties bound to `data-theme` and `data-mode` on `<html>`. All text pairs meet **WCAG 2.1 AA (`>= 4.5:1` body, `>= 3:1` UI/large text)**.

### Theme 1: **Studio** *(Default — Warm Tactile Paper & Forest Ink)*
- **Mood:** Architectural creative studio desk; calm warmth for all-day research.
- **Light Variant:** Canvas `#F7F5F0`, Surface `#FFFFFF`, Muted Surface `#EFECE4`, Border `#E2DDD3`, Ink Primary `#1C1E1C`, Ink Secondary `#5E625C`, Accent `#2B684E`, Secondary Accent `#C87D32`, Success `#257A4F`, Warning `#B96B1B`, Danger `#C43E32`.
- **Dark Variant:** Canvas `#151614`, Surface `#1E201D`, Muted Surface `#272925`, Border `#343731`, Ink Primary `#F2EFE9`, Ink Secondary `#A4A89F`, Accent `#58B388`, Secondary Accent `#E3A357`, Success `#5EC492`, Warning `#E6A14E`, Danger `#E5695D`.
- **Surface & Ambient:** Matte paper grain (`2.5%` SVG noise overlay in Soft Studio mode), `1px` crisp borders, zero heavy blur.
- **Typography:** Display `Instrument Serif` + UI `Plus Jakarta Sans` / `Inter` + Mono `JetBrains Mono`.
- **Shape & Shadows:** Cards `14px`, Pills `999px`, Inputs `10px`; Light shadow `0 2px 8px rgba(28,30,28,0.05)`, Dark ambient rim `inset 0 1px 0 rgba(255,255,255,0.04)`.
- **Illustration & Motion:** Crisp 2-tone ink + flat wash spot illustrations; balanced crisp spring (`stiffness: 380, damping: 32`).

### Theme 2: **Orbit** *(Focused Spatial Observatory — Cool Slate & Cobalt Meridian)*
- **Mood:** Clean astronomical drafting board for multi-window engineers and deep researchers.
- **Light Variant:** Canvas `#F3F6FA`, Surface `#FFFFFF`, Muted Surface `#E8EEF6`, Border `#D6DFEC`, Ink Primary `#131A26`, Ink Secondary `#4D5B70`, Accent `#2558D9`, Secondary Accent `#0E8F98`, Success `#1C7C5C`, Warning `#C26B18`, Danger `#CC3B49`.
- **Dark Variant:** Canvas `#0D121B`, Surface `#141B29`, Muted Surface `#1C2538`, Border `#29354D`, Ink Primary `#ECF2FA`, Ink Secondary `#93A3BC`, Accent `#6093FF`, Secondary Accent `#38C6D0`, Success `#42C99A`, Warning `#F0A44B`, Danger `#F26C79`.
- **Surface & Ambient:** Micro-dot coordinate grid (`3%` opacity), crisp hairline borders.
- **Typography:** Display `Space Grotesk` + UI `Inter` + Mono `JetBrains Mono`.
- **Shape & Shadows:** Tighter geometric corners (`10px` cards, `8px` buttons); cool razor shadow `0 4px 14px rgba(19,26,38,0.06)`.
- **Illustration & Motion:** Concentric orbital trajectory rings behind Context Map nodes; snappy agile spring (`stiffness: 440, damping: 34`).

### Theme 3: **Greenhouse** *(Botanical Calm — Sage Linen & Terracotta Clay)*
- **Mood:** Organic unhurried sanctuary reducing tab-overload anxiety.
- **Light Variant:** Canvas `#F4F7F2`, Surface `#FCFDFB`, Muted Surface `#E6EDE3`, Border `#D2DDD0`, Ink Primary `#1B271E`, Ink Secondary `#536557`, Accent `#2D6E4E`, Secondary Accent `#C4684B`, Success `#287A50`, Warning `#BD761E`, Danger `#C2453A`.
- **Dark Variant:** Canvas `#111813`, Surface `#18221B`, Muted Surface `#212E25`, Border `#2E4033`, Ink Primary `#EAF1EC`, Ink Secondary `#98AD9E`, Accent `#64C292`, Secondary Accent `#E38D70`, Success `#65CC96`, Warning `#E5A957`, Danger `#E67369`.
- **Surface & Ambient:** Ultra-soft botanical contour arcs (`3%` opacity in hero/empty states), warm linen cards.
- **Typography:** Display `Fraunces` + UI `DM Sans` + Mono `JetBrains Mono`.
- **Shape & Shadows:** Softly rounded organic cards (`18px` cards, `12px` buttons); cushioned ambient shadow `0 6px 18px rgba(27,39,30,0.05)`.
- **Illustration & Motion:** Leaf-and-card linework; unhurried gentle spring (`stiffness: 300, damping: 28`).

### Theme 4: **Archive** *(Editorial Press — Cream Parchment, Charcoal & Vermilion Seal)*
- **Mood:** Independent library & long-form research binder with high editorial contrast.
- **Light Variant:** Canvas `#FAF6EE`, Surface `#FFFDF9`, Muted Surface `#F1EADD`, Border `#DFD5C3`, Ink Primary `#1E1915`, Ink Secondary `#63594D`, Accent `#9E2F23`, Secondary Accent `#2E5266`, Success `#2A724B`, Warning `#A96514`, Danger `#B82D22`.
- **Dark Variant:** Canvas `#171411`, Surface `#211D19`, Muted Surface `#2B2620`, Border `#3E362E`, Ink Primary `#F5EFE4`, Ink Secondary `#ADA192`, Accent `#E56B5B`, Secondary Accent `#6DA2BD`, Success `#5EBA87`, Warning `#E3A04D`, Danger `#EE6D60`.
- **Surface & Ambient:** Crisp 1px binder rule lines and subtle serif numeral markers (`01`, `02`).
- **Typography:** Display `Newsreader` + UI `Inter` + Mono `IBM Plex Mono`.
- **Shape & Shadows:** Sharp editorial corners (`6px` cards, `4px` tags); flat ink-press offset (`0 1px 0` tactile rule).
- **Illustration & Motion:** Stamp seals & bookmark ribbon accents; deliberate crisp ease (`cubic-bezier(0.22, 1, 0.36, 1)`).

---

## C. Screen-by-Screen UX & UI Specifications (All 17 Screens)

### 1. Onboarding & First-Run Experience (`#/onboarding`)
- **User Goal:** Understand what makes Context different within 20 seconds, choose aesthetic theme, and launch live discovery smoothly.
- **Layout:** Centered `760px` progressive 3-step studio card (`Welcome -> Privacy Pledge & Permissions -> Theme & First Scan`).
- **Components:** Context Symbol Hero, 3 concise value pillars (*Auto-Discovers Live Tabs*, *Remembers Where You Left Off*, *100% Local-First*), Theme Switcher preview strip, primary CTA (`Continue`), Progress dots.
- **Hierarchy:** Headline -> Interactive preview card -> Primary CTA.
- **Actions:** Pick theme (live-updates screen!), step forward/back, complete setup -> transitions straight into Live Desk.
- **Empty / Loading / Error States:** N/A empty; Loading step shows animated discovery pulse (`"Scanning open Chrome windows..."`); Error falls back cleanly if permission prompt is cancelled with explicit *"Retry Permission Check"* + Preview Mode note.

### 2. Permission Explanation & Consent (Embedded Step 2 + Re-prompt Overlay)
- **User Goal:** Know *exactly* why Chrome asks for permission and verify nothing is uploaded or scraped.
- **Layout:** Split trust card: Left = Plain-English Chrome Permissions list (`tabs`, `storage`, `sidePanel`, `tabGroups`); Right = Explicit *"What Context NEVER Touches"* checklist (no page contents, no history, no New Tab override, no servers).
- **Components:** Permission cards with lock/shield icons, Incognito opt-in info note (*Off by default*), `Grant & Scan Open Tabs` button.
- **Hierarchy:** Privacy promise headline -> Side-by-side comparison -> Single clear consent CTA.
- **Actions:** Grant consent / Open Chrome extension settings help if denied.
- **Empty / Loading / Error States:** If permission missing (`tabs` revoked), shows clear blocker banner in Live Desk/Popup instead of silent empty lists.

### 3. Extension Popup (`popup.html`, `400×560px`)
- **User Goal:** Save an active group or jump back into an existing Workspace in `< 5 seconds`.
- **Layout:** Compact vertical stack: Top header (Logo, Discovery status dot, Open Side Panel button, Open Full App button) -> Segmented Switch (`Live Clusters` / `Workspaces`) -> Scrollable body (`<= 4` items visible without clutter) -> Footer action bar.
- **Components:** Top detected group card with inline `Save Group` CTA, compact *"Save All Detected Groups"* primary bar, Quick Resume list (top 3 recent workspaces showing *"Next step"* preview), Pause Discovery toggle.
- **Hierarchy:** Strongest active cluster / top workspace first; subtle secondary controls.
- **Actions:** Save 1 group (inline quick-note popover), Open Side Panel, Open Full App, Resume Workspace, Pause Discovery.
- **Empty State:** *"No web tabs open yet — open a few tabs or resume a saved workspace below."*
- **Loading State:** Instant cached render from `chrome.storage.session` (`< 30ms`); subtle pulse bar if re-clustering.
- **Error State:** Clear inline warning banner if SW disconnected with `Reconnect` action; restricted-tab info pill.

### 4. Side Panel Live Companion (`sidepanel.html`, `320–420px` width)
- **User Goal:** Keep live clusters and current Workspace Resumption Brief docked beside active browsing without context-switching.
- **Layout:** Sticky compact toolbar + dual-mode segmented header (`Live` | `Active Brief`) + single-column fluid accordion stream.
- **Components:** Live Cluster cards (collapsible, tab favicons, drag handle / move menu, quick Save), *"Active Workspace Brief"* pin card with live editable *"Where I left off"* and *"Next step"* fields (`auto-saving`), Quick `"Add Current Tab"` shortcut.
- **Hierarchy:** Active group / pinned Brief at top, secondary clusters below, Unsorted pinned cleanly at bottom.
- **Actions:** Collapse/expand groups, move tab to group/Workspace, edit Resumption Brief live, lock/rename group, trigger Save Modal.
- **Empty / Loading / Error States:** Empty brief suggests picking any Workspace to pin for this session; Loading shows skeleton rows (`3` shimmer cards); Error handles offline SW gracefully via read-only IndexedDB fallback.

### 5. Live Desk / Current Tabs Home (`#/live`)
- **User Goal:** See the complete live tab landscape across all browser windows, inspect why tabs grouped together, curate if desired, and save selectively.
- **Layout:** `228px` Left Rail + `max-width: 940px` main canvas: Top Resumption Strip (2 recent Workspaces) -> Live Inventory Header (`N tabs · W windows · Pause Discovery` + `Save All as Workspace`) -> Window Filter Chips (`All Windows`, `Window 1`, etc.) -> Clustered Group Cards grid/stack -> **Unsorted** tray -> Excluded muted fold.
- **Components:** Window filter pills, Confidence & *"Why grouped?"* popover pill, Group Card (lock icon, inline editable title, tab rows with favicon/domain/duplicate badge/restricted shield), `Save Group` / `Save Selected (k)` sticky floating bar.
- **Hierarchy:** Clear typographic contrast between Group Titles and subtle tab URLs; Unsorted visually distinct (dashed neutral border) so uncertainty feels transparent, not broken.
- **Actions:** Multi-select groups or tabs, Save 1/many/all groups, Rename, Lock, Merge, Split, Move Tab, Exclude Domain, Apply to Chrome Tab Groups (explicit).
- **Empty State:** All tabs saved/closed except Context tab -> *"Your desk is clear"* illustration + prominent **Resume a Workspace** suggestions.
- **Loading State:** Instant `session` hydration; skeleton placeholders only on cold install first scan (`< 200ms`).
- **Error / Edge States:** Discovery Paused banner with `Resume Discovery` button; Incognito excluded informational tooltip; >200 tabs automatically collapses lower-priority groups to keep scrolling smooth.

### 6. Automatic Tab Groups & Unsorted View (`#/live` focused + Group Inspector Drawer)
- **User Goal:** Understand grouping reasoning and train Context with quick corrections.
- **Layout:** Expandable Group Card + Right Slide-over **Why Grouped? Inspector** (`360px`).
- **Components:** Signal Evidence Pills (`Same Repo`, `Opener Chain`, `Shared Topic: oauth`, `Window Session`), Confidence Meter (`High 84%` / `Medium 64%`), Quick Correction toolbar (`Lock`, `Merge with...`, `Split checked tabs`, `Exclude domain`), explicit *"Apply to Chrome Tab Groups"* preview trigger.
- **Hierarchy:** Human group name & tab list first; signals available cleanly on click/hover badge without noisy math formulas.
- **Actions:** Reassign tab (drag or dropdown), split selected tabs into new group, merge two groups, lock group.
- **Empty / Loading / Error States:** Empty Unsorted celebrates *"Everything fits cleanly into a group"*; if classification times out on 500 tabs, fallback banner reads *"Kept tabs safely in Unsorted during heavy burst — Retry Grouping"*.

### 7. Save Workspace / Add to Workspace Modal
- **User Goal:** Turn live tabs/groups into a meaningful Workspace (or append as a Thread to an existing Workspace) with a Resumption Brief in under 15 seconds.
- **Layout:** Centered `580px` tactile sheet modal.
- **Components:** Mode Tabs (`Create New Workspace` | `Add to Existing Workspace`), Suggested Name input, Color/Icon swatch selector, Thread preview (shows how selected AutoGroups map cleanly to Threads), **Resumption Brief Fields** (*"Where I left off"* + *"Next step"*), Deduplicate toggle, Optional *"Apply to Chrome Tab Groups"* unchecked checkbox, Cancel / Save Workspace CTA.
- **Hierarchy:** Workspace Name & Resumption Brief centered; tab breakdown collapsible below so writing notes feels effortless.
- **Actions:** Edit name/notes, uncheck unwanted tabs/threads, toggle dedupe, commit save (`Cmd/Ctrl+Enter`).
- **Empty / Loading / Error States:** Validation prevents empty Workspace name; shows inline warning if any restricted `chrome://` URLs are included (saved for reference, noted as browser-restricted); disables Save button during atomic IndexedDB commit with spinner (`< 80ms`).

### 8. Workspace Library (`#/workspaces`)
- **User Goal:** Browse, filter, prioritize, and immediately resume any saved project.
- **Layout:** Header (`Workspaces`, Status Filter Pills: `All`, `Active`, `Paused`, `Completed`, `Archived` + Sort + View Toggle Grid/List) -> Pinned Section -> Workspace Card Grid (`2-col` desktop, `1-col` compact).
- **Components:** Workspace Card displaying: Accent Stripe/Tag, Title, Status Badge, *"Next step"* highlighted callout box, *"Where I left off"* 2-line preview, Thread count + Tab count + Checkpoint count badges, Relative last-touched time, Primary **Resume** split button + `...` menu (Duplicate, Archive, Export, Delete).
- **Hierarchy:** Workspace Name + *"Next step"* callout pop visually so users remember what to resume before clicking.
- **Actions:** Open Details, 1-click Resume, Pin/Unpin, Change Status, Soft Delete (Undo toast).
- **Empty State:** Illustrated Studio Desk scene + `"No workspaces match this filter"` or `"Save your first active tab group from Live Desk"`.
- **Loading / Error States:** Instant IndexedDB read; graceful corrupt-record quarantine banner if a partial import failed.

### 9. Workspace Details (`#/workspaces/:id/overview`)
- **User Goal:** Review full project context before or during work, read/edit Resumption Brief, inspect Threads, or launch restoration.
- **Layout:** Breadcrumb Header -> Workspace Hero Banner (Name, Status Selector, Last Active, Prominent **Resume Workspace** Split Button, `Save Checkpoint` button, Sub-navigation tabs: `Overview | Threads | Studio | Context Map | Checkpoints`) -> Two-Column Overview (`Resumption Brief` + `Threads & Tabs Summary`).
- **Components:** Large Resumption Brief cards (*"Where I left off"* & *"Next step"* click-to-edit + autosave indicator), Thread accordion cards with per-thread `Resume Thread` icon button, Recent Checkpoints mini-list, Live Matching Tabs indicator (*"3 of these tabs are currently open in Window 1"*).
- **Hierarchy:** Resumption Brief sits *above* the tab list — reinforcing Context's core differentiator over Session Buddy.
- **Actions:** Resume Workspace, Resume single Thread, Update Notes, Create Checkpoint, Jump to Studio / Map / Checkpoints.
- **Empty / Loading / Error States:** Workspace with 0 tabs (e.g. archived notes-only brief) shows clear prompt to add tabs from Live Desk; invalid `:id` shows helpful *"Workspace not found — Check Recovery?"* state.

### 10. Workspace Studio (`#/workspaces/:id/studio`)
- **User Goal:** Deeply organize a Workspace: split/merge Threads, drag Live Desk tabs into Threads, reorder tabs, remove duplicates, and snapshot a Checkpoint.
- **Layout:** Two-Pane Studio Workbench: Left (`38%`) = Live Desk Drawer (currently open tabs/groups ready to pull in) | Right (`62%`) = Workspace Thread Columns & Tab Cards.
- **Components:** Drag-and-drop / keyboard-reorderable tab rows, Duplicate Detector banner (*"2 duplicate URLs found — Review & Clean"*), Thread Creator input, Checkpoint Commit bar at bottom.
- **Hierarchy:** Workspace Threads & tabs hold primary visual weight; Live Desk Drawer visually recessed cleanly.
- **Actions:** Move tab between Threads, pull live tab into Thread, create/rename/merge/delete Thread, deduplicate, save Checkpoint.
- **Empty / Loading / Error States:** Live Drawer shows *"Discovery Paused"* if paused; drag operations preserve Undo toast for accidental deletes.

### 11. Threads Management View (`#/workspaces/:id/threads`)
- **User Goal:** Manage sub-streams inside a complex Workspace independently.
- **Layout:** Vertical Thread Stack with reorder handles, collapse toggles, and per-Thread header controls.
- **Components:** Thread Card (Name, Color dot, Tab count, Thread Mini-Note, `Resume Just This Thread` button, `Promote to Standalone Workspace` action, `Merge Into...` menu).
- **Hierarchy:** Clear separation between sibling Threads; collapsed summary shows favicon strip (`+N`).
- **Actions:** Reorder Threads, restore one Thread, edit thread note, move tabs across Threads, promote Thread to Workspace.
- **Empty / Loading / Error States:** Single-thread Workspace offers 1-click *"Split by topic/domain"* helper suggestion.

### 12. Context Map (`#/workspaces/:id/map`)
- **User Goal:** Visually understand how tabs, opener chains, Threads, and saved Context connect across a Workspace without reading long URLs.
- **Layout:** Full-bleed Canvas Card inside Workspace view + Floating Top-Left Filter Bar (`Filter by Thread`, `Show Opener Links`, `Show Live Overlap`, `Zoom +/- / Fit`) + Bottom-Right Mini-Inspector Card.
- **Components:** Interactive SVG/HTML Canvas Graph: Workspace Core Hub -> Thread Cluster Nodes -> Grouped Tab Nodes (with faint dashed curved edges for `openerTabId` lineage & live-open green pulse dot for tabs open right now). Keyboard-accessible **Accessible List Toggle** button on toolbar.
- **Hierarchy:** Threads visually anchor clusters; edges remain low-contrast (`15–25%` opacity) until hovered/selected so graph never looks like spaghetti.
- **Actions:** Click node to inspect metadata or open tab, hover Thread node to highlight its links, toggle between Spatial Map and Accessible Tree View.
- **Empty / Loading / Error States:** Workspaces with `< 2` tabs show clean centered single node + hint *"Add more tabs or Threads to visualize links"*; honors `prefers-reduced-motion` by placing nodes statically without physics bounce.

### 13. Checkpoint History & Diff Comparison View (`#/workspaces/:id/checkpoints`)
- **User Goal:** Inspect how a Workspace evolved over time, compare two points, and restore or fork an earlier snapshot safely.
- **Layout:** Two-pane Chronological Inspector: Left (`32%`) = Timeline of Checkpoints (Manual / Auto / Pre-Restore badges, Pin star, Label) | Right (`68%`) = Selected Checkpoint Snapshot + **Compare Mode** Side-by-Side Diff (`Added +`, `Removed -`, `Note Changes`).
- **Components:** Timeline nodes, Filter (`All` | `Manual & Pinned`), Diff Summary Banner (`+4 added · -2 removed · Next step edited`), `Create Checkpoint Now`, `Restore This Version` (takes pre-restore checkpoint automatically!), `Restore as New Workspace`.
- **Hierarchy:** What changed (*Diff Banner* & *Note Diff*) precedes detailed tab lists.
- **Actions:** Pin important checkpoint (exempt from pruning), compare any checkpoint against Current Workspace or another checkpoint, rollback/fork.
- **Empty / Loading / Error States:** Brand-new Workspace shows initial Save Checkpoint cleanly; Diff with 0 differences explicitly states *"Identical to current workspace state"*.

### 14. Restore Confirmation & Resume Brief Modal
- **User Goal:** Regain immediate mental context (*"Where I left off"*, *"Next step"*) and choose how tabs open without crashing Chrome.
- **Layout:** Tactile `540px` Dialog featuring the Resumption Brief cleanly at the top, followed by exact Restoration Options below.
- **Components:** Highlighted **Resumption Brief Card**, Target Choice Radio Cards (`New Window [Recommended]`, `Current Window`, `Missing Tabs Only [Skips N already open]`), `Lazy-load inactive tabs` toggle, `Open tabs with Chrome native group` optional toggle, Batch Progress Bar (for >10 tabs), Primary `Open N Tabs` CTA.
- **Hierarchy:** Mental context (*Brief*) -> Safe target choice -> Execute CTA.
- **Actions:** Copy *"Next step"* or tweak option, launch restore, cancel safely.
- **Empty / Loading / Error States:** If all tabs are already open in browser, offers `"Focus Existing Window"` instead of opening duplicates! If any URLs fail creation, shows crisp summary with `Copy Failed URLs` button.

### 15. Global Search & Command Palette (`Cmd/Ctrl+K`)
- **User Goal:** Instantly jump to any open tab, auto group, saved Workspace, Thread, *"Next step"* note, or action via keyboard.
- **Layout:** Centered `640px` floating command overlay with `backdrop` scrim.
- **Components:** Autofocused search input, Scope Filter Pills (`All`, `Live Tabs`, `Workspaces`, `Notes`, `Actions`), Grouped Results List with matched substring highlighting, Bottom Keyboard Shortcut Legend (`↑↓ Navigate · ↵ Open/Focus · ⌘↵ Resume`).
- **Hierarchy:** Top match highlighted with active accent border; quick command actions (`Pause Discovery`, `Switch Theme`, `Open Recovery`) surfaced on empty query or `>`.
- **Actions:** Focus live Chrome tab (`chrome.tabs.update(id, { active: true })` + focus window), navigate to Workspace/Thread, trigger quick action.
- **Empty / Loading / Error States:** Zero matches shows suggestions (*Try searching a domain or keyword from notes*) + 1-click switch scope.

### 16. Recovery & Local Backup Center (`#/recovery`)
- **User Goal:** Recover tabs lost in an unexpected Chrome crash, undo accidental Workspace/Thread deletions, and verify local storage health.
- **Layout:** Left Rail -> Single-column Timeline & Vault Cards (`860px` max-width): Storage Health Summary Banner -> **Soft-Deleted Items (30-Day Bin)** -> **Pre-Restore & Crash Recovery Snapshots** -> **Recent Activity Log** -> **Export / Import Full Backup**.
- **Components:** Storage Quota Bar (`Used X MB · Persistent Storage: Granted`), Recovery Record Card (`timestamp`, tab count, preview accordion, `Restore to New Workspace` / `Open Missing Tabs` / `Undo Delete`), Portable `.context-backup.json` Dropzone & Exporter.
- **Hierarchy:** Urgent Crash / Recent Deletion cards highlighted at top; routine Activity Events subtle below.
- **Actions:** Restore deleted workspace, inspect snapshot tabs before opening, purge trash item, export/import validated JSON backup.
- **Empty / Loading / Error States:** Clean state celebrates *"All workspaces safe — Rolling crash protection active"*; corrupt import shows clear line/schema error without modifying existing data.

### 17. Settings & Theme Showcase (`#/settings`)
- **User Goal:** Customize visual personality, tune privacy & discovery rules, manage backups, and inspect local data usage cleanly.
- **Layout:** Sectioned Settings Page with sticky Anchor Sub-Nav (`Appearance & Themes | Discovery & Grouping | Privacy & Incognito | Restoration & Chrome Groups | Backup & Danger Zone`).
- **Components:** **Live 4-Theme Showcase Grid** (interactive mini preview cards for `Studio`, `Orbit`, `Greenhouse`, `Archive` + `Light / Dark / System` segmented control + `Motion Intensity`), Discovery Pause & Context-Tab-Visibility toggles, Excluded Domain tag editor, Incognito opt-in card (live status check against `chrome://extensions` setting), Auto-checkpoint policy sliders/selects, `Delete All Local Data` guarded modal.
- **Hierarchy:** Interactive Visual Theme Showcase at top for immediate delight; Privacy & Danger Zone separated with clear semantic dividers.
- **Actions:** Switch themes live, manage exclusions, trigger backup export/import, reset preferences, wipe local storage.
- **Empty / Loading / Error States:** Excluded domains empty state shows common examples (`mail.google.com`, `calendar.google.com`); Incognito enabled in Context but off in Chrome shows step-by-step `"How to flip Allow in Incognito in Chrome"` instructions.

---

## D. Motion & Interaction System (`motion/react`)

All motion obeys one rule: **Physics convey spatial cause-and-effect, never delay user intent.** Animations run exclusively on GPU-composited properties (`transform`, `opacity`) + `layoutId` projection with zero blocking input locks.

| # | Interaction / Transition | Motion Behaviour | Duration & Curve / Spring | Interruption & Reduced Motion |
| :--- | :--- | :--- | :--- | :--- |
| 1 | **Tab Arrival & Live Discovery** | New live tab row fades + slides cleanly from `y: 8, opacity: 0` into its group or Unsorted. | `180ms` ease-out (`[0.22, 1, 0.36, 1]`) | Cancelled/settled immediately if tab closes or moves; instant opacity fade in Reduced Motion. |
| 2 | **Auto Group Expansion & Clustering** | Shared `layoutId` smoothly glides tabs between groups after 350ms debounce; accordion body height animates smoothly. | Spring `stiffness: 360, damping: 32, mass: 0.9` | Interruption-safe (`AnimatePresence` + Motion layout projection); Reduced Motion snaps layout instantly without sliding. |
| 3 | **Moving Tabs Between Groups** | Dragged card lifts (`scale: 1.02`, soft shadow elevation) and settles crisply into target cluster with brief target border flash. | Lift `120ms`; settle spring `400 / 30` | Esc key cancels drag and springs back cleanly; keyboard move triggers `150ms` highlight pulse. |
| 4 | **Opening & Closing Drawers / Modals** | Backdrop scrim fades while modal rises (`y: 12 -> 0`, `scale: 0.98 -> 1`); side drawers slide cleanly from `x: 24 -> 0`. | Enter `200ms`, Exit `150ms`, ease `[0.22, 1, 0.36, 1]` | Clicking scrim mid-open reverses immediately; Reduced Motion uses pure `100ms` cross-fade. |
| 5 | **Saving Workspace & Checkpoint** | Live cluster pill folds inward toward Workspace target + subtle tactile Ribbon Seal stamp pulse + toast confirmation. | `280ms` sequence (fold `160ms` + seal spring `320/24`) | Non-blocking toast; user can keep working immediately. Reduced Motion shows static toast + badge update. |
| 6 | **Restoring a Workspace** | Gentle horizontal progress ribbon wave across Resume Brief card showing batch progress (`Opening 5/24...`). | Smooth linear-interpolated progress `150ms` | Closing modal never cancels already-queued safe tab creation unless user clicks `Stop`. |
| 7 | **Theme Switching** | Brief `180ms` CSS custom property transition on `background-color`, `border-color`, `color` across canvas & cards. | `180ms ease-out` (disabled during initial boot to prevent FOUC) | Instant snap in Reduced Motion. |
| 8 | **Hover, Focus & Selection Micro-Interactions** | Button press tactile dip (`scale: 0.98`), card subtle `1px` border brightening, crisp 2px focus ring expansion. | `110ms` ease-out | Zero layout shift; strict `scale <= 1.02`. |
| 9 | **Context Map Node Movement & Filtering** | Filtered-out nodes dim (`opacity: 0.18, scale: 0.94`) while matching Thread clusters focus cleanly without jarring re-layout unless user clicks `Reset Layout`. | `220ms` ease-out | Pan/zoom dampened; Reduced Motion skips node drift animations entirely. |
| 10 | **Ambient Depth Without Distraction** | Only subtle idle paper/orbital shimmer on Onboarding hero & Empty State illustrations (`<= 0.04` opacity drift over `12s` loop). Never active over dense reading lists. | `12s` gentle sine drift (Onboarding/Empty only) | Completely disabled in `prefers-reduced-motion` and `Motion: Minimal`. |
| 11 | **Full Reduced-Motion Support** | Honors `@media (prefers-reduced-motion: reduce)` AND Context's Settings `motionMode: 'reduced' \| 'system' \| 'full'` via `<MotionConfig reducedMotion="...">`. | Converts spatial transforms to `0ms–120ms` opacity fades; disables infinite ambient loops and layout glides. | Guaranteed zero motion sickness triggers across all 17 screens. |

---

## E. Design System Deliverables & Engineering Tokens

### 1. Typography Scale
- **Display Hero (`Onboarding / Empty Studio`):** `32px–40px` (`2rem–2.5rem`), weight `500–600`, line-height `1.12`, letter-spacing `-0.02em`, font `var(--font-display)`.
- **Page Heading (`h1`):** `24px` (`1.5rem`), weight `600`, line-height `1.2`, font `var(--font-display)` / `var(--font-sans)`.
- **Section / Card Title (`h2` / `h3`):** `16px–18px`, weight `600`, line-height `1.3`.
- **Body / Tab Title:** `13.5px–14px`, weight `500`, line-height `1.45`.
- **Metadata / URL Path / Counts:** `12px`, `var(--font-mono)` for counts/paths, `tabular-nums`, line-height `1.35`.

### 2. Spacing, Radius & Elevation Scale
- **Spacing Rhythm (`4px` base):** `4`, `8`, `12`, `16`, `20`, `24`, `32`, `48`.
- **Card Padding:** Popup `12px`, Side Panel `14px`, Full App Cards `20px`.
- **Surface Radii:** Controlled dynamically per theme (`--radius-card`, `--radius-control`, `--radius-pill`) so `Archive` feels editorial (`6px`) while `Greenhouse` feels botanical (`18px`) without changing component JSX.

### 3. Layout Grids
- **Full App (`index.html`):** `228px` fixed Left Rail (`64px` collapsed narrow tablet) + Fluid Main Canvas (`max-width: 1040px`, centered, `28px–40px` outer gutter; Context Map & Studio can expand to `1280px`).
- **Side Panel (`sidepanel.html`):** `100%` fluid width (`320px–420px`), `14px` horizontal padding, zero horizontal overflow.
- **Popup (`popup.html`):** Fixed `400px` width × `560px` max-height (`overflow-y: auto` cleanly inside body while header/footer stay sticky).

### 4. Accessibility & Contrast Compliance Criteria
- **Contrast:** Every Light and Dark token pair in `Studio`, `Orbit`, `Greenhouse`, and `Archive` enforces minimum `4.5:1` contrast for normal text and `3.0:1` for interactive outlines/large headings.
- **Keyboard Operability:** Full Tab/Shift+Tab navigation, visible `2px solid var(--color-accent)` focus-visible ring (`outline-offset: 2px`), Escape closes top-most modal/drawer returning focus to trigger, Arrow keys navigate Command Palette & Tab lists, keyboard shortcut `?` opens shortcut reference and `Move Tab to Group` menu offers keyboard alternative to drag-and-drop.
- **Screen Readers:** Live discovery updates announce gently via debounced `aria-live="polite"` status summary (*"Grouped 12 tabs into 3 clusters"*) rather than spamming every `onUpdated` millisecond event.
