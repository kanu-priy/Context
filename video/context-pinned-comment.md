# Context — LinkedIn Pinned First Comment

```text
If you want to inspect how it works or try it directly:

→ Source code & technical architecture: https://github.com/kanu-priy/Context
→ Chrome Web Store listing: [Add live Chrome Web Store URL before posting]
→ Privacy & local-first architecture notes: [Add live landing/privacy URL if hosted]

A few engineering choices behind Context v1.0:
- Tab discovery & clustering run locally via deterministic multi-signal rules (no hidden remote tracking or mandatory signup).
- Live Desk is deliberately kept separate from Saved Workspaces so auto-discovered tabs don't turn into permanent clutter.
- All persistence lives locally in Chrome extension storage + IndexedDB (`ContextVaultDB`) with JSON export/import and rolling crash snapshots.
- Any cloud AI assistance stays off by default and requires explicit user opt-in.

If you manage multiple projects across Chrome windows daily (or are migrating workflows after Arc's sunset), I'd genuinely value hearing what breaks first when you try resuming old work.
```
