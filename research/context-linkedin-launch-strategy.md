# Context — LinkedIn Launch Strategy & Creative Direction

**Prepared for:** Context Chrome Extension (`d:\Context`)  
**Tagline:** *Come back to your work, not just your tabs.*  
**Platform:** LinkedIn Feed Video (Native Upload) + Caption + Pinned Comment  

---

## 1. Strategic Questions Answered

### Q1. What makes a first product launch post worth watching?
Most first launch posts fail because they open like an announcement (*"Thrilled to launch..."*) and proceed into a feature tour of buttons nobody cares about yet. A watch-worthy first launch post:
- Earns the first **3 seconds** by naming an exact, slightly uncomfortable everyday habit the viewer is probably doing right at that moment.
- Refuses to perform fake urgency, hype adjectives, or over-produced trailer tropes.
- Shows a **single coherent transformation**: *chaotic scattered browser tabs -> quiet, explainable workspaces -> safe return without wrecking what else is open*.
- Feels unmistakably like the software's own personality—calm, readable, local-first, and built with care.

### Q2. What can make viewers relate before they know the product?
**The universal "morning-after browser" tension.** Almost every developer, researcher, founder, student, or product manager has 25–60 tabs open across multiple windows and avoids closing them—not because they love hoarding links, but because closing a window feels like erasing **why** those pages were open together.

Opening on *"Be honest. How many browser tabs do you have open right now?"* creates instant self-recognition before the viewer even reads the word **Context**.

### Q3. How can we make the video interactive even though LinkedIn video overlays aren't clickable?
LinkedIn natively strips interactive hotspots from uploaded video overlays. Pretending visual chips are clickable damages credibility. Instead, we turn **non-clickable visual choices into social participation cues**:
1. **Pause-and-self-tally choices (0–5s):** Four crisp visual answer pills (`1–10`, `10–30`, `30–50`, `I've lost count`) appear as a clean editorial poll card—giving viewers an obvious number to drop in the comments without begging for engagement.
2. **Mental prediction beat (18–26s):** Showing scattered tabs across Chrome windows before Context clusters them prompts viewers to notice their *own* browser pattern (*"same repo across two windows + unsortable distraction tab stayed separate"*).
3. **Direct mirror-check ending (end beat + caption + pinned comment):** Asking *"Which open window of tabs are you most afraid to close right now?"* gives viewers something concrete to reply with rather than generic *"Congrats!"* comments.

### Q4. What makes a product demonstration credible?
Four discipline rules drawn directly from our competitor audit of Linear, Cursor, Notion, Raycast, and Session Buddy:
1. **No fake success animations:** Never animate a click to imply a workflow ran if the recording doesn't actually show it completing.
2. **Readable zoom over tiny full-screen flexes:** LinkedIn viewers watch on laptops in feed panes and mobile screens. Tight crops onto *Group Explanations*, *Cross-window badges (`W1`, `W2`)*, *Unsorted tabs*, and *Saved Workspace checkpoints* let viewers actually read why Context grouped two tabs.
3. **Honest naming & zero exaggerated AI claims:** Explicitly calling out *"deterministic rules, your data stays local, optional AI stays off by default"* distinguishes Context immediately in a feed flooded with vague *"AI-powered"* chrome extensions.
4. **Realistic non-fixture tabs in final capture:** Showing believable daily browser tasks (e.g., an engineering issue + PR + docs alongside an unrelated article that stays in *Unsorted*) proves real utility without leaking synthetic test labels (`127.0.0.1` / `Fixture`).

### Q5. How can the video encourage genuine comments instead of generic engagement?
- End the story on a calm, specific reflection rather than a begging CTA (*"Drop your tab count + what project you're switching between today—especially if Chrome is holding 40 tabs hostage."*).
- Place **one grounded builder note** in the pinned comment explaining *why* Context separates Live Desk from Saved Workspaces and why nothing leaves the machine by default—inviting real technical peers (developers, productivity nerds, Arc/OneTab/Session Buddy users) to weigh in on real workflow edge cases.

### Q6. What should be communicated in the video vs. the LinkedIn caption?

| Communicate **in the Video** | Put **in the LinkedIn Caption + Pinned Comment** |
| :--- | :--- |
| The relatable question & emotional tension (tabs = open train of thought) | The 2-line origin story (*why other tab savers turn into link graveyards*) |
| Why losing tabs hurts (*context loss*, not memory usage) | Install / GitHub / release links (clickable URLs live here, not on video) |
| Visual proof of Live Desk automatic cross-window grouping + explanations + Unsorted separation | Exact prompt for genuine comments (*tab count + which project you won't close*) |
| Clean Workspace saving, Checkpoints, and honest Resume promise | Architecture facts: Manifest V3, deterministic clustering, IndexedDB local-first storage, zero mandatory account, optional AI |

---

## 2. The Recommended Creative Direction: **"Architectural Calm"**

Do not blend competing directions. Commit to **one unified creative direction** directly rooted in Context's own Studio design system (`src/app/styles/tokens.css`):

- **Aesthetic & Palette:** High-contrast dark-editorial framing (`#131513` obsidian canvas paired briefly with `#F7F5F0` warm paper UI cards) anchored by Context's signature mint-forest green (`#58B388` dark accent / `#2B684E` light accent).
- **Typography:** Crisp geometric sans-serif (`Geist` / `Inter`) for punchy 2–5 word visual punctuation and UI captions, accented sparingly by Context's editorial serif (`Instrument Serif`) for the hero question and closing tagline lockup—visually mirroring the extension itself.
- **Pacing & Audio Identity:**
  - Opens in crisp kinetic rhythm (0–18s): tab accumulation motion + 4 visual tally pills + the sharp refrain *"That's not a tab problem. That's a context problem."*
  - **One intentional music dip right at ~18s** as scattered browser clutter gives way to Context's calm dark/paper Live Desk interface (adapted from Raycast & Linear's reveal timing).
  - Calm, conversational founder/narrator voice (~2.3–2.5 words/sec, dry mix, zero hype-trailer voice) leaving short breathing room between sentences so viewers read what happens on screen.
  - Tactile, subtle micro-SFX (crisp tab pop, soft latch snap when locking/saving a workspace) kept low beneath voiceover.
- **Duration & Aspect Ratio:**
  - **Target runtime:** ~70–80 seconds (governed strictly by natural narration cadence, never sped up to hit an arbitrary number).
  - **Recommended LinkedIn format:** `16:9` (`1920x1080`) for maximum legibility of multi-window extension cards and side-by-side workspace detail, keeping crisp text strictly inside the **center 85% title-safe zone** and clear of the bottom ~15% player scrubber bar. *(Optional post-launch derivative: a 15–20s 4:5 or 1:1 teaser spotlighting the 4-pill hook + Live Desk cluster reveal.)*

---

## 3. Competitive Guardrails (What We Explicitly Reject)

1. **No fake *"AI magic"* framing:** Context uses transparent deterministic grouping rules locally by default; optional AI summaries stay opt-in and off. State that proudly—never wrap deterministic clustering in glowing sci-fi AI sparkles.
2. **No competitor bashing:** Position cleanly against *the pain of static bookmark dumps and link graveyards*, not by attacking Session Buddy, OneTab, Workona, or Arc by name in the launch video.
3. **No unverified UI simulation:** Because Park Task execution, live drift detection, and complete Chrome Tab Group restoration are not yet verified in continuous genuine Chrome recordings, we spotlight what is cleanly verified (**Live Desk, Topic Groups + Why Grouped, Cross-Window labels, Saved Workspaces, Checkpoints**) and clearly flag missing footage in `video/context-missing-footage-checklist.md` rather than fabricating animations.
