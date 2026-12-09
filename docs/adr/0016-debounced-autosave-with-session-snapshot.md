# ADR 0016: Debounced autosave with session snapshot and read guard

- Status: accepted (2026-11-15; amended 2026-11-18 — storage UX: status line, footer refresh,
  per-card reset and undo, now documented in `docs/architecture/autosave.md`); speed control
  moved from the header to the status bar (2026-11-15)
- Deciders: human + agent session
- Applies to: `src/lib/stores/autosave.svelte.ts`, `src/lib/stores/settings.svelte.ts`,
  `src/lib/core/settings.ts`, `src/lib/core/system-layers.ts`, `src/lib/gui/App.svelte`,
  `src/lib/gui/components/AutosaveButton.svelte`, `src/lib/gui/shell/StatusBar.svelte`,
  `src/lib/gui/shell/Palette.svelte`, `src/main.ts`, `vite.config.ts`
- **Related:** `docs/architecture/gui-navigation.md` (shell and status placement),
  `docs/architecture/panel-theme.md` (surfaces and state layers)

## Context

The panel persisted settings only in `closePanel()` (X, backdrop, ESC). That model had four
problems:

1. **Invisible persistence.** There was no save affordance and no save state; the footer count
   compared against `DEFAULT_SETTINGS`, not against the stored value, so "1 Änderung" said nothing
   about whether anything was saved.
2. **Data loss on reload.** A reload or crash with the panel open dropped every edit. System
   toggles (kill-switch, anonymize) already persisted immediately — an inconsistent model.
3. **Invalid values reached storage.** Except for `rem` inputs, validation did not gate the
   write, so a half-typed hex value could be persisted and applied.
4. **Silent overwrite risk.** `loadSettings()` swallowed read failures and served defaults; the
   next close would then overwrite intact (or transiently unreadable) storage with defaults.

A second project (`redirect-rules`) already runs a debounced autosave with a pause gate, a
session snapshot and cross-tab adoption. Its behaviour is the reference; its code is not
reusable (row-based rule diff, different icon system, tokens and i18n shape).

## Decision

1. Persist automatically ~1–5 s after the last change (`gui.autosaveDelayMs`, default 2000 ms,
   canonical steps 1000/2000/5000, valid range 250–30000). Speed is editable in System → Panel and
   cycled by the status-bar speed control.
2. Track persistence with a **saved snapshot** (JSON of the last persisted state) next to the
   existing defaults-based dirty counting. Both semantics stay separate and documented.
3. Evaluate the gate **when the debounce fires**, never per keystroke: read lock → validation
   errors → write result. Paused states never retry on their own.
4. Close flushes first; when the gate blocks, the status bar switches to a discard confirmation.
   Discard restores the last **persisted** state, keeping the invariant _panel closed ⇒ memory ==
   storage_ (unless the user explicitly imported or reset).
5. A **failed initial read** blocks all automatic writes (autosave, close flush, toggle saves).
   Explicit import and global reset are the documented recovery paths and clear the lock on a
   successful write. Section reset and snapshot restore never clear it.
6. Keep a **session snapshot** (state at panel open) for a one-step undo in the footer and the
   command palette. No history stack.
7. Adopt another tab's write only while the local state is clean (and re-apply the DOM); while
   dirty, keep local edits, raise a one-shot conflict hint, and let the next write win.
8. Flush on `beforeunload`; request the browser prompt only when the gate still blocks the write.

## Consequences

- **Positive:** edits survive reloads and crashes; the save state is visible and honest; invalid
  input can no longer be persisted; unreadable storage is no longer overwritten silently;
  multiple YouTube tabs converge instead of silently clobbering each other.
- **Negative / risks:** closing can now ask a question (a modal-ish footer state) — mitigated by
  keeping it in the existing confirmation surface and by ESC cancel; a paused state blocks
  persistence until the value is fixed or an explicit import/reset happens; the delay lives in
  the settings JSON and therefore counts as a normal change in the footer.
- **Compatibility:** the new field is deep-merged over defaults (old profiles get 2000 ms).
  The GM grant list gains `GM_addValueChangeListener`; a missing listener is tolerated and only
  disables cross-tab adoption.
- **Not extracted:** the pattern stays a local module. A shared package (or submodule) for
  ~150 lines of timer/phase code with domain-specific gates was rejected — the coupling and
  versioning cost outweighs the duplication. Revisit with a third consumer.

## References

- Autosave: `src/lib/stores/autosave.svelte.ts`, `src/lib/gui/model/autosave-speed.ts`
- Store: `src/lib/stores/settings.svelte.ts`, `src/lib/core/settings.ts`
- Docs: [autosave.md](../architecture/autosave.md),
  [gui-navigation.md](../architecture/gui-navigation.md),
  [field-model.md](../architecture/field-model.md)
