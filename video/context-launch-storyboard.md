# Context — LinkedIn Launch Video Storyboard

**Creative Direction:** Architectural Calm  
**Target Duration:** ~74–82 seconds (paced by natural speech; never rushed to hit a fixed clock)  
**Format:** `16:9` (`1920x1080`), 30 fps — native LinkedIn feed upload  
**Title-Safe Zone:** Center 85% horizontally, top/bottom kept clear of the LinkedIn player scrubber (bottom ~14%)  

**Visual Tokens (aligned with `src/app/styles/tokens.css` & prompt spec):**
- **Primary Dark Canvas:** `#131513` (near-black)
- **Elevated Dark Card:** `#1B1E1B` with subtle `#58B388` border hairline
- **Light UI Contrast Surfaces (authentic extension UI):** `#F7F5F0` / `#FFFFFF`
- **Primary Text:** `#F2EFE9` (off-white)
- **Accent:** `#58B388` (signature mint green) / `#2B684E` (forest ink)
- **Typography:** Clean geometric sans-serif (`Manrope` / `Geist` / `Inter`) for scannable overlays and labels; `Instrument Serif` reserved sparingly for hero opening/closing emphasis
- **Motion Style:** Smooth gentle eases, purposeful zoom-ins onto readable UI text (min 24px visual legibility on mobile), crisp fades/cross-dissolves. Zero flash transitions, neon glow, or particle spam.

---

## Non-Clickable Interactive Moments (LinkedIn-Native)

LinkedIn video does not support clickable in-player buttons. Visual options are clearly styled as **typographic tally cards / reflection prompts**—never clickable-looking buttons—and connect seamlessly to the LinkedIn caption and pinned comment:

1. **Moment 1 (Scene 1):** *"How many tabs are open right now?"* -> `1–10` · `10–30` · `30–50` · `I've lost count.`
2. **Moment 2 (Scene 2 -> 3):** *"What do you actually lose when you switch between projects?"* -> `Where I left off.` · `Why I opened that tab.` · `What I was supposed to do next.`
3. **Moment 3 (Scene 8 Closing + Caption):** *"What's the hardest part of returning to unfinished work?"*

---

## Scene-by-Scene Breakdown

### Scene 1 — Stop the Scroll (`0:00 – 0:06`)
- **Purpose:** Pattern interrupt in the silent/auto-playing LinkedIn feed before Context appears.
- **Narration:**  
  > *"Be honest. How many browser tabs do you have open right now?"*
- **On-Screen Text:**  
  - Main prompt: `How many tabs are open right now?`  
  - Subtle counting pill animating up: `12 -> 27 -> 44`
  - Four clean visual choice cards appearing sequentially on dark `#131513` canvas:  
    `1–10` | `10–30` | `30–50` | `I've lost count.`
- **Visual & Motion Plan:**  
  - Clean abstract browser window silhouette in `#1B1E1B`—miniature tab pills multiply smoothly across the top tab strip without looking cluttered.
  - **No Context logo** anywhere in Scene 1.
  - Choice cards use soft matte borders (`rgba(88, 179, 136, 0.28)`), styled explicitly as minimal editorial poll tiles rather than interactive buttons.
- **Audio & SFX:** Crisp sparse ambient electronic pulse begins softly; quiet soft pop ticks synced to tab accumulation.
- **Asset Status:** **Ready (Motion Graphics)** — built directly with vector/motion frames.

---

### Scene 2 — Make the Problem Relatable (`0:06 – 0:16`)
- **Purpose:** Connect multi-window clutter directly to cognitive friction (Moment 2 engagement beat).
- **Narration:**  
  > *"We've all been there. Multiple projects, dozens of open tabs, different browser windows... and somehow, everything feels connected until you need to find where you left off."*
- **On-Screen Text:**  
  - Top cue: `Too many tabs. Too many unfinished tasks.`
  - Transitioning directly into **Engagement Moment 2** visual prompt card:  
    `What do you actually lose when you switch between projects?`  
    - `Where I left off.`  
    - `Why I opened that tab.`  
    - `What I was supposed to do next.`
- **Visual & Motion Plan:**  
  - Three overlapping dark browser window frames (Window 1, Window 2, Window 3) drift gently in shallow 2.5D depth, showing realistic favicons (GitHub, Docs, search tabs) scattered across windows.
  - Smooth horizontal highlight sweeps briefly over the three Moment 2 loss statements as the narrator finishes *"...find where you left off."*
  - Authentic browser-inspired visuals only—**no fake Context UI**.
- **Audio & SFX:** Calm conversational narration; soft tactile whoosh as windows stack; subtle low tick as Moment 2 options settle.
- **Asset Status:** **Ready (Motion Graphics)**.

---

### Scene 3 — Reveal the Real Problem (`0:16 – 0:23`)
- **Purpose:** Reframe the category (context preservation, not tab hoarding) and trigger the audio reveal beat.
- **Narration:**  
  > *"The problem isn't just managing tabs. It's losing the context behind the work."*
- **On-Screen Text:**  
  - `Your tabs are saved.` *(soft secondary muted text)*  
  - `Your context isn't.` *(off-white + subtle mint underline fade-in)*
- **Visual & Motion Plan:**  
  - Visual clutter fades back cleanly to matte near-black `#131513` (~70% empty space, Linear/Raycast restraint).
  - Scattered browser silhouettes collapse smoothly into calm negative space leaving only the two-line statement centered cleanly.
- **Audio & SFX:** **Intentional 0.8s music dip / pull-back** right on *"losing the context behind the work."* Let silence create weight before Scene 4 enters.
- **Asset Status:** **Ready (Motion Graphics)**.

---

### Scene 4 — Introduce Context Early (`0:23 – 0:39`)
- **Purpose:** Reveal Context's real UI early with high-zoom readability on automatic grouping, topic clarity, and cross-window awareness.
- **Narration:**  
  > *"That's why I built Context. It discovers related tabs across browser windows and helps organize them around the work you're actually doing."*
- **On-Screen Text:**  
  - First 3s: `Meet Context.`  
  - Followed cleanly by: `Understand. Organize. Continue.`
- **Visual & Motion Plan:**  
  - Smooth cross-dissolve onto real **Live Desk** footage framed over dark `#131513` backdrop with subtle `#58B388` rim glow.
  - **Beat 4a (23–29s):** Wide-to-medium crop showing automatic tab discovery across windows (`Live Desk`).
  - **Beat 4b (29–35s):** Purposeful slow zoom (1.0x -> 1.35x) into the genuine **Context Development** topic group and **Why grouped** explanation chips (`High confidence`, shared keywords/repo path).
  - **Beat 4c (35–39s):** Crisp pan/highlight over real cross-window badges (`Win 1`, `Win 2`) plus visible `Unsorted` strip proving ambiguous tabs aren't forcibly misgrouped.
- **Audio & SFX:** Music returns smoothly with warm rhythmic pulse; subtle mechanical click as inspector/group explanation comes into focus.
- **Asset Status:** **Footage Refresh Needed (Recommended)** — `d:\Context\public\screenshots\v2-01-live-desk.png` currently depicts `Oauth Eng` test fixtures (`127.0.0.1`). Needs genuine screen recording/capture showing real-looking **Context Development** tabs across 2+ Chrome windows without synthetic test URLs (see `video/context-missing-footage-checklist.md`, **Shot A**).

---

### Scene 5 — Preserve Unfinished Work (`0:39 – 0:52`)
- **Purpose:** Show **Park Task** with user context (`Where I left off` + `Next step`) cleanly separating live clutter from saved workspaces.
- **Narration:**  
  > *"When you're ready to switch tasks, park your work. Save where you left off, what needs to happen next, and the browser context around it."*
- **On-Screen Text:**  
  - `Park unfinished work.` -> `Keep the reason behind it.`
- **Visual & Motion Plan (Strict Product Accuracy):**  
  - Genuine uninterrupted recording showing: clicking Park / Save workspace flow -> typing or confirming **Where I left off** and **Next step** notes -> clicking Park -> confirmation state showing the task safely preserved in **My Workspaces** alongside **Undo Park** availability (unrelated windows untouched).
  - **Never** animate a button click onto a static screenshot to fake completion.
- **Audio & SFX:** Soft latch/bookmark click when work is parked safely; narration continues calmly over clean screen motion.
- **Asset Status:** **MISSING GENUINE VIDEO FOOTAGE (Required)** — No `.mp4`/`.webm` screen recording exists in `d:\Context`. Must capture **Shot B** per `video/context-missing-footage-checklist.md`. If building an internal preview cut before capture, mark visibly as `[PENDING CAPTURE: Park Task Live Flow]`.

---

### Scene 6 — Understand Changes (`0:52 – 1:04`)
- **Purpose:** Show that Context tracks evolution over time cleanly (drift / added tabs / saved checkpoint awareness).
- **Narration:**  
  > *"As your work evolves, Context helps identify changes in your saved task, so you can understand what's different."*
- **On-Screen Text:**  
  - `Work evolves. Context keeps track.`
- **Visual & Motion Plan (Strict Product Accuracy):**  
  - Tight readable zoom onto real **drift / change awareness** (`+N new related` / `Add related tabs` / checkpoint diff view showing what changed since the previous checkpoint).
  - Existing checkpoint screenshots show saved checkpoints only and **must not** be stretched or mislabeled as live drift detection.
- **Audio & SFX:** Subtle dual-tone chime on checkpoint diff / detected change highlight.
- **Asset Status:** **MISSING GENUINE VIDEO FOOTAGE (Required)** — Must capture **Shot C** showing real drift detection (`Add related tabs` / diff view across checkpoints) on non-fixture URLs.

---

### Scene 7 — Resume Work (`1:04 – 1:17`)
- **Purpose:** Deliver the emotional payoff—resuming safely into a dedicated window without harming current browser work.
- **Narration:**  
  > *"And when it's time to return, bring your working context back instead of rebuilding everything from scratch."*
- **On-Screen Text:**  
  - `Pick up cleanly.` · `Other windows stay untouched.`
- **Visual & Motion Plan (Strict Product Accuracy):**  
  - Must show the complete **end-to-end outcome**:  
    1. **Resume Preflight** modal (`Ready to pick up where you left off?`, notes + thread selection).  
    2. Clicking `Resume task` and watching **a clean new Chrome window open** with restored tabs inside **named, colored Chrome Tab Groups**.  
    3. Verification state (`Thread & Tab Group Verification Report`) while existing Chrome windows visibly stay intact.
  - Clicking a checkpoint Restore button alone is **explicitly prohibited** as proof of this flow.
- **Audio & SFX:** Crisp gentle resolve chord as the clean Chrome window opens and tabs land inside native Tab Groups.
- **Asset Status:** **PARTIAL STILLS ONLY / MISSING LIVE VIDEO (Required)** — `v2-05-resume-preflight.png` and `v2-06-resume-verification.png` exist as test-fixture stills, but there is **no video recording** showing the browser actually opening the restored window with native Chrome Tab Groups. Must capture **Shot D**.

---

### Scene 8 — Closing & Prompt (`1:17 – 1:24`)
- **Purpose:** Memorable minimalist brand lockup held cleanly for reading + Engagement Moment 3 reflection cue.
- **Narration:**  
  > *"Context. Come back to your work, not just your tabs."*
- **On-Screen Text:**  
  - Beat 8a (hold ~2.5s before lockup or quiet corner sub-cue):  
    `What's the hardest part of returning to unfinished work?` *(Moment 3 soft prompt transitioning cleanly into the brand lockup)*  
  - Beat 8b (Final Lockup — hold cleanly for 3.5–4s):  
    Original **Context** mint-green leaf/bookmark mark  
    **CONTEXT**  
    *Come back to your work, not just your tabs.*
- **Visual & Motion Plan:**  
  - Smooth fade to clean obsidian `#131513` background.
  - Restrained mint-green (`#58B388`) fade-in of original Context icon mark from `public/icons/icon-128.png` + bold `CONTEXT` + `Come back to your work, not just your tabs.`
  - Hold final lockup motionless and crisp for ~3.5 seconds so LinkedIn thumbnail/loop viewers can read cleanly.
- **Audio & SFX:** Music bed resolves gently on a sustained warm electronic note and fades to clean silence over 1.2s.
- **Asset Status:** **Ready** (`public/icons/icon-128.png` + motion typography).

---

## Asset Mapping Summary

| Scene | Core Role | Current Repo Asset Status | Action Required Before Final Render |
| :--- | :--- | :--- | :--- |
| Scene 1 | Scroll-stop poll + tabs motion | Ready (generate/render motion graphics) | Build motion graphic scene (`16:9` `#131513` + `#58B388`) |
| Scene 2 | Multi-window clutter + Moment 2 | Ready (generate/render motion graphics) | Build motion graphic scene |
| Scene 3 | Context loss refrain + audio dip | Ready (generate/render typography) | Build minimal kinetic transition |
| Scene 4 | Live Desk + Context Development | Static fixture still (`v2-01` shows `127.0.0.1`) | **Record Shot A:** Real Live Desk (`Context Development` across 2 windows) |
| Scene 5 | Park Task + Intent Notes | **Missing** (no video file in repo) | **Record Shot B:** Real Park flow + notes + confirmation |
| Scene 6 | Drift / Evolution Awareness | **Missing** (only static checkpoint modal in snapshots) | **Record Shot C:** Real drift/related tab + checkpoint diff |
| Scene 7 | Full Resume Task outcome | Static fixture stills (`v2-05`, `v2-06` only) | **Record Shot D:** Preflight -> Resume -> New Chrome window w/ Tab Groups |
| Scene 8 | Moment 3 + Context Lockup | Ready (`public/icons/icon-128.png`) | Build clean dark brand lockup hold |
