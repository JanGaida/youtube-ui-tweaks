# Architecture: Autosave

> Debounced persistence for the settings panel: every edit is written ~1–5 s after the last
> change, invalid input pauses the write instead of poisoning storage, closing flushes (or asks
> before discarding), the header status line reports pending/paused/applied, refresh is a footer
> utility row, the session-undo chip lives in the header, the footer keeps the autosave speed
> control, and another tab's write is adopted while this tab is clean. Diagrams depict
> relationships, structure, and boundaries — no implementation details.

## Component Structure

```mermaid
flowchart TB
  subgraph Boot["main.ts"]
    Sync["startRemoteSync()<br/>registerUnloadFlush()"]
  end

  subgraph Stores["stores/"]
    AS["autosave.svelte.ts<br/>phase machine · gate · session snapshot · refresh"]
    Store["settings.svelte.ts<br/>$state · persist() · savedSnapshot · savedSettings"]
  end

  subgraph Core["core/"]
    Setts["settings.ts<br/>loadSettingsResult · sanitizeAutosaveDelay"]
    Reg["registry.ts<br/>validateSettings()"]
    Layers["system-layers.ts<br/>applySystemLayers()"]
    Diff["settings-diff.ts<br/>countChanges()"]
  end

  subgraph GUI["gui/"]
    App["App.svelte<br/>schedule effect · close/undo/refresh guards"]
    Speed["components/AutosaveButton.svelte<br/>speed cycle + current label"]
    Bar["shell/StatusBar.svelte<br/>refresh · data/info · inline confirmations"]
    Head["shell/HeaderStatus.svelte<br/>ready · autosave state · conflict"]
    Ind["components/AutosaveIndicator.svelte<br/>ring / check"]
    Sys["tabs/SystemTab.svelte<br/>card reset + toast undo"]
  end

  GM["GM storage<br/>ytTweaksSettings"]
  Other["another YouTube tab"]

  App -->|"settingsJson → schedule()"| AS
  App -->|"flush() on close"| AS
  App -->|"refreshFromStorage()"| AS
  App -->|"restoreSession() on undo"| AS
  Speed -->|"setByPath gui.autosaveDelayMs"| Store
  Head -->|"countChanges(savedSettings, settings)"| Diff
  Head -->|"autosave.phase / lastAppliedAt"| AS
  Ind -->|"autosave.phase / pendingSeq"| AS
  Sys -->|"setByPath defaults + toast undo"| Store
  AS -->|"persist()"| Store
  AS -->|"validateSettings()"| Reg
  Store -->|"loadSettingsResult()"| Setts
  Store -->|"GM_setValue"| GM
  Other -->|"GM_addValueChangeListener"| AS
  AS -->|"adoptRemote() + applySystemLayers()"| Store
  AS -->|"applySystemLayers()"| Layers
  Sync -->|"listener + beforeunload"| AS
```

**Layering rule:** `src/lib/stores/autosave.svelte.ts` imports the store and core modules; the store
never imports autosave (no cycle). The GUI coordinates both.

## Debounce and Phase Machine

```mermaid
stateDiagram-v2
  [*] --> idle
  idle --> pending: settings change (schedule)
  pending --> pending: change re-arms (new pendingSeq)
  pending --> idle: timer fires · clean store
  pending --> idle: commit persisted (lastAppliedAt updated)
  pending --> paused: gate blocks (invalid / write / read)
  paused --> pending: next change
  paused --> idle: commit succeeds
  idle --> idle: flush on a clean store
```

- The debounce reads `gui.autosaveDelayMs` on every arm; changing the speed re-arms with the new
  value. Range 250–30000 ms, canonical steps 1000/2000/5000, junk values fall back to 2000 ms.
- `pendingSeq` increments per arm and keys the status-line ring so it restarts on every keystroke.
- Scheduling runs untracked from the panel effect — the autosave module writes reactive state and
  must not become its own dependency. The first effect run (panel open) is skipped.
- The applied timestamp (`lastAppliedAt`) persists in the header status line until the next pending
  or paused state; a fresh boot without an apply shows "saved". The timestamp renders as a
  locale-independent 24-hour `HH:MM` clock.

## Gate

```mermaid
flowchart TB
  Fire["debounce fires / flush"] --> Dirty{"store.dirty?"}
  Dirty -->|"no"| Idle["idle — nothing to write"]
  Dirty -->|"yes"| Read{"initialReadOk?"}
  Read -->|"no"| PausedRead["paused: read"]
  Read -->|"yes"| Valid{"validateSettings<br/>returns errors?"}
  Valid -->|"yes"| PausedInvalid["paused: invalid"]
  Valid -->|"no"| Write{"store.persist()"}
  Write -->|"false"| PausedWrite["paused: write"]
  Write -->|"true"| Applied["idle + lastAppliedAt"]
```

- The gate is evaluated when the timer fires, never per keystroke — typing `#f` into a hex field
  re-arms the timer instead of flashing the paused state.
- A paused state never retries on its own; the next change, a flush, or a successful refresh
  retries. The reason drives the status-line indicator colour and the tooltip/aria-live text.
- The immediate writers (`store.save()` — kill-switch and anonymize toggles) share the same
  gate: an invalid tree is never persisted through them either (STA-1). `commit()` also bails
  on a clean store, so an arm/fire race cannot emit a redundant GM write (KOR-2).

## Status Line

```mermaid
flowchart LR
  Store["store.savedSettings<br/>store.settings"] --> Diff["countChanges()"]
  Diff --> Pending["pending: saving N change(s)…"]
  AS["autosave.phase / pausedReason"] --> Paused["paused: read / invalid / write"]
  AS --> Applied["idle + lastAppliedAt<br/>saved at HH:MM"]
  AS --> Remote["remoteConflict hint"]
  Pending --> Head["HeaderStatus.svelte"]
  Paused --> Head
  Applied --> Head
  Remote --> Head
```

- The header status line (left, after the title) always shows a ready marker; the autosave
  segment shows exactly one of pending (ring + count), paused (full ring + reason), applied
  (Material Symbols Outlined `save` glyph + 24-hour timestamp) or the boot "saved" label. The
  save glyph is grey while nothing was written this session and turns green after the first
  successful write. The catalog shape counter is not rendered.
- The pending count uses leaf-path granularity: each changed/added/removed setting leaf counts 1;
  arrays count as one unit. The footer speed control carries no progress animation — speed and
  progress are deliberately separate signals.
- `remoteConflict` appends a hint while a dirty tab keeps its edits; it clears on the next
  successful write.

## Refresh

```mermaid
sequenceDiagram
  participant User
  participant Bar as StatusBar.svelte
  participant App as App.svelte
  participant AS as autosave
  participant Store as settings store

  User->>Bar: Refresh
  alt store dirty
    App->>Bar: inline confirmation
    User->>App: confirm
  end
  App->>AS: refreshFromStorage()
  AS->>Store: loadSettingsResult()
  alt read failed
    AS->>AS: paused("read") — state untouched
  else read ok
    AS->>Store: adoptRemote(stored)
    AS->>AS: applySystemLayers + idle
  end
```

- Refresh asks only while the working state is dirty; a clean store reloads directly.
- Both reload paths run through `runRefresh()`, which arms the footer feedback (one autorenew
  turn plus the hover layer, 600 ms) before calling `refreshFromStorage()`; the feedback does not
  depend on the read outcome ([gui-navigation.md](gui-navigation.md) — footer refresh feedback).
- A failed read never reloads and never writes: the current state stays, autosave pauses with
  `read`, and intact storage is left untouched.
- The session snapshot is not recaptured (only recovered when it was missing after a failed boot
  read), so undo still restores the state from panel open.

## Close and Unload Contract

```mermaid
sequenceDiagram
  participant User
  participant App as App.svelte
  participant AS as autosave
  participant Store as settings store
  participant Bar as StatusBar.svelte

  User->>App: close (X / backdrop / ESC)
  App->>App: blur + persistUi()
  App->>AS: flush()
  alt gate allows
    AS->>Store: persist()
    AS-->>App: true
    App->>App: unmount panel
  else gate blocks
    AS-->>App: false
    App->>Bar: confirmMode = close
    User->>Bar: Discard
    Bar->>App: confirmCurrent()
    App->>Store: restoreSnapshot(savedSettings)
    App->>App: unmount panel
  end
  Note over User,AS: beforeunload → flush(); browser prompt only when still dirty
```

- **Invariant:** panel closed ⇒ in-memory state equals the last persisted state, unless the user
  explicitly imported.
- Discard restores `savedSettings` (the storage value), not the session snapshot: "discard" means
  the persisted state wins. A snapshot restore performs the full restore pass and re-applies the
  kill-switch and anonymize layers.
- The confirmation is the status bar's inline surface (design adaptation); ESC cancels it before
  closing.
- `beforeunload` flushes synchronously; the browser prompt is only requested when the gate still
  blocks the write (invalid value, failed storage). SPA navigation does not unload — no prompt.

## Session Snapshot and Multi-Tab Adoption

```mermaid
sequenceDiagram
  participant Open as panel open
  participant AS as autosave
  participant Store as settings store
  participant Other as other tab
  participant GM as GM storage

  Open->>AS: captureSessionSnapshot()
  AS->>Store: snapshot = settingsJson (only when initialReadOk)
  Other->>GM: GM_setValue
  GM-->>AS: listener(newValue, remote=true)
  alt local store clean
    AS->>Store: adoptRemote(raw) — clean by construction
    AS->>AS: applySystemLayers + recapture snapshot
  else local store dirty
    AS->>AS: remoteConflict = true (toast once + tooltip)
  end
  AS->>GM: next local persist wins
```

- The session snapshot is the state at panel open. Undo writes it back immediately and then
  reports success/pause like any other commit. Without a trusted baseline (failed initial read)
  there is no snapshot and the undo button stays disabled.
- Remote adoption re-applies the DOM because the store drives the page, not just the panel.
  Adopting resets the session snapshot: nothing was changed locally, so there is nothing to undo.
- Import and the System card reset are whole-tree-equivalent changes too, so they re-apply the
  kill-switch and anonymize layers (import from the data surface, card reset from `SystemTab`).
- A dirty tab never adopts; it keeps its edits and raises the conflict hint, which clears on the
  next successful write (last write wins).

## Reset Surface

- The only reset affordance is the per-card reset in the three configurable System cards
  (`tweaks`, `panel`, `logging`). The button is disabled while the card equals its shipped
  defaults.
- A card reset writes each card path through `store.setByPath(default)` and re-applies the system
  layers; it does **not** persist immediately — autosave shows pending, then the applied timestamp
  (same UX as the reference project).
- The toast offers one-step undo that writes the previous values back. There is no global reset,
  no per-section reset elsewhere, and no reset action in the command palette.

## Two Dirty Semantics

| Comparison                        | Consumer                                    | Meaning                          |
| --------------------------------- | ------------------------------------------- | -------------------------------- |
| Working state vs `savedSnapshot`  | Autosave, close guard, pending change count | "not yet persisted"              |
| Working state vs session snapshot | Header session-undo chip                    | "changed since the panel opened" |

The defaults comparison is no longer a global counter: it exists only inside `SystemTab` to decide
whether a card-reset button is disabled. The two persistence semantics stay intentionally
separate: a change can be persisted (autosave done) and still differ from the state at open, or be
reverted to the opening state and still need a write.

## Scope Boundaries

```mermaid
flowchart TB
  subgraph Supported["Supported"]
    S1[Debounced autosave 1 s / 2 s / 5 s, persisted delay]
    S2[Gate: read lock, validation errors, write failures]
    S3[Status line: ready, pending count, pause reason, applied time]
    S4[Manual refresh with inline confirmation while dirty]
    S5[Session undo with inline confirmation; hidden when unchanged]
    S6[Close flush + footer discard confirmation]
    S7[Multi-tab adoption while clean; conflict hint while dirty]
    S8[Unload flush with conditional browser prompt]
    S9[System card reset with toast undo]
  end
  subgraph NotSupported["Deliberately not supported"]
    N1[Manual save button or explicit save mode]
    N2[Per-field or multi-step undo history]
    N3[Three-way merge of concurrent tab edits]
    N4[Background retry/backoff for failed writes]
    N5[Persistence outside GM storage (no localStorage fallback)]
    N6[Global reset, per-section reset outside System, palette reset]
  end
```

## References

- Autosave: `src/lib/stores/autosave.svelte.ts`, `src/lib/gui/model/autosave-speed.ts`
- Store: `src/lib/stores/settings.svelte.ts`
- Core: `src/lib/core/settings.ts`, `src/lib/core/settings-diff.ts`,
  `src/lib/core/registry.ts`, `src/lib/core/system-layers.ts`, `src/lib/core/system-toggle.ts`,
  `src/lib/core/anonymize.ts`
- GUI: `src/lib/gui/App.svelte`, `src/lib/gui/components/AutosaveButton.svelte`,
  `src/lib/gui/components/AutosaveIndicator.svelte`, `src/lib/gui/shell/StatusBar.svelte`,
  `src/lib/gui/shell/HeaderStatus.svelte`, `src/lib/gui/panel.css`, `src/lib/gui/icons.ts`,
  `src/lib/gui/tabs/SystemTab.svelte`
- Boot: `src/main.ts`
- Tests: `src/lib/core/__tests__/settings-diff.test.ts`,
  `src/lib/stores/__tests__/autosave.test.ts`,
  `src/lib/stores/__tests__/settings-store.test.ts`,
  `src/lib/gui/model/__tests__/autosave-speed.test.ts`,
  `src/lib/core/__tests__/settings.test.ts`, `e2e/tests/panel-interaction.spec.ts`,
  `e2e/tests/shell-navigation.spec.ts`
- Related docs: [gui-navigation.md](gui-navigation.md), [field-model.md](field-model.md),
  [system-toggles.md](system-toggles.md)
- Decisions: [ADR 0016 — debounced autosave with session snapshot](../adr/0016-debounced-autosave-with-session-snapshot.md)
- Design rules: [design-contracts.md](design-contracts.md)

Verified: 2026-12-07 — `store.save()` shares the read/validation gate (STA-1), `commit()`
bails on a clean store (KOR-2), `configuredDelay()` delegates to `sanitizeAutosaveDelay`, and
the payload migrations run on every entry path via `migrateStoredPayload` (STA-2). Still valid
as of 2026-11-29 — against `src/lib/stores/autosave.svelte.ts`,
`src/lib/stores/settings.svelte.ts`, `src/lib/core/settings.ts`,
`src/lib/core/settings-diff.ts`, `src/lib/core/system-layers.ts`,
`src/lib/core/system-toggle.ts`, `src/lib/core/anonymize.ts`,
`src/lib/gui/components/AutosaveButton.svelte`,
`src/lib/gui/components/AutosaveIndicator.svelte`, `src/lib/gui/shell/HeaderStatus.svelte`,
`src/lib/gui/App.svelte`, `src/lib/gui/shell/StatusBar.svelte`,
`src/lib/gui/tabs/SystemTab.svelte`, `src/lib/gui/shell/DataSurface.svelte`,
`src/main.ts` @ working tree
(header status line replaces the dirty-vs-defaults counter and no longer shows the catalog shape;
the footer keeps the labeled, left-aligned speed row plus the refresh utility row
([gui-navigation.md](gui-navigation.md)), no hover tooltip; the session-undo chip is hidden while
the session is clean; refresh pauses with `read` on failed reads, card reset relies on autosave,
session snapshot is reactive and recaptured after clean remote adoption; the System status section
was removed without touching the card reset/autosave path, and the shell-navigation suite still
covers refresh/undo; 2026-11-18 — ADR consolidation (links repointed, rules moved to
design-contracts.md); 2026-11-22: the System autosave option pills show the delay on the dimmed
second line via `labelSuffixMs`, while the footer speed row keeps the bare name; 2026-11-22: the
applied status uses the Material Symbols Outlined `save` glyph and a locale-independent 24-hour
`HH:MM` clock, grey before the first write of the session and green afterwards; 2026-11-29:
the store's `getByPath` returns `undefined` for missing paths and null/primitive intermediates
instead of throwing (store unit test added)
