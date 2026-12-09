# Architecture: Preview-Delay Feature

> Delays YouTube's inline hover-preview player (`#video-preview`) by a configurable
> duration added on top of YT's native ~86ms hover→video delay. The first JS-listener
> feature in the codebase: per-item `pointerenter` timers control a dedicated CSS gate.
> Active on home, subscriptions, and channel grid pages. Diagrams depict relationships,
> structure, and boundaries — no implementation details.

## Component Structure

```mermaid
flowchart TB
  subgraph GUI["gui/"]
    Tab["model/catalog.ts (section thumbnail)"]
    Nav["categories.ts (+video-item)"]
  end

  subgraph Store["stores/"]
    S["settings store"]
    V["validation store"]
  end

  subgraph Core["core/ (framework-free)"]
    FEAT["preview-delay.ts feature"]
    FEAT -->|validate: preset enum + customMs range| V
    FEAT -->|css: constant attribute-keyed gate rule| Registry["registry css aggregation"]
    FEAT -->|run: arm pointerenter listeners| DOM["ytd-rich-item-renderer items"]
    FEAT -->|restore: markers, listeners, timers, gate| DOM
    Gate["data-yt-tweaks-preview-gate<br/>on documentElement"]
    FEAT -->|applyGate / liftGate| Gate
    Registry -->|html[data-yt-tweaks-preview-gate] #video-preview| Preview["#video-preview"]
  end

  Tab -->|setByPath| S
  S -->|settings via ctx| FEAT
  Nav --> Tab
```

**Why an attribute-driven gate**: the gate state is `data-yt-tweaks-preview-gate` on
`document.documentElement`; `css()` emits the constant rule
`html[data-yt-tweaks-preview-gate] #video-preview { visibility: hidden !important; }`.
The attribute survives stylesheet regeneration, so the registry can re-emit the constant rule
on every throttled observer pass without clobbering the gate. `restore()` removes the
attribute explicitly (it lives outside `#yt-tweaks-css`).

## Hover Gate Mechanism

```mermaid
sequenceDiagram
  participant User as pointer
  participant Item as ytd-rich-item-renderer<br/>(marker data-yt-tweaks-preview)
  participant Gate as gate attribute
  participant Timer as setTimeout(delayMs)

  Note over Item: run() armed the item (capture-phase pointerenter)
  User->>Item: pointerenter
  Item->>Timer: clear ALL pending timers (global gate)
  Item->>Gate: applyGate (set data-yt-tweaks-preview-gate)
  Item->>Item: marker → pending
  Item->>Timer: start setTimeout(delayMs)
  Timer->>Gate: liftGate (remove the attribute — preview becomes visible)
  Item->>Item: marker → shown
  Note over Gate: no pointerleave re-arm — the preview overlay intercepts pointer events. A leave handler would re-hide the just-shown preview → stuck
  User->>Item: pointerenter from inside the SAME card (nested boundary) or from #video-preview
  Item->>Item: ignored — pending delay / visible preview keeps running
  User->>Item: next pointerenter from outside / another card
  Item->>Gate: re-apply gate, restart delay
```

**Why `visibility: hidden` instead of `display: none`**: the preview stays in the render
tree while gated — YT's `<video>` can buffer during the delay, so the preview appears
instantly when the gate lifts.

**Why no `pointerleave`**: the inline preview runs as a separate overlay that intercepts
pointer events once visible (same overlay rationale as dim-watched's always-on hover reveal). A
leave handler would fire the instant the overlay shows → gate re-applied → preview
vanishes → permanently stuck. The gate is re-armed only on the next `pointerenter`.

**Same-card re-entry guard**: the item's capture-phase listener receives `pointerenter` for
every nested boundary crossing too (thumbnail → title → metadata), and the preview overlay sits
outside the item subtree, so leaving the overlay for the same card also fires a fresh enter.
Neither is a real card change. The enter handler ignores a `relatedTarget` inside the item in
any phase, and a `relatedTarget` inside `#video-preview` while the gate is lifted for that item.
The pending delay or visible preview keeps running. Only an arrival from outside the card
(genuine re-hover) or from another card restarts the delay; `activeItem` keeps that distinction
per card.

**Why `run()` reconciles instead of gating blindly**: the throttled MutationObserver calls
`run()` on every scroll/lazy-load batch. Applying the gate there would re-hide a preview that
is currently showing after its timer fired, so an idle pass (no pending timer, not lifted)
only removes a stale attribute. `off` calls `restorePreviewDelay()` and returns, so disabling
the feature actively tears down markers, listeners, timers and the gate.

**Why every enter clears ALL timers**: the gate is a single global attribute. Hovering item
A, then moving to B: A's remaining timer would lift the gate mid-delay and show B's
preview early. Clearing the whole timer map on each enter restarts the delay cleanly.

## Delay Presets

```mermaid
flowchart LR
  Preset["previewDelay.preset"] -->|off| Off["off - native behavior, no gate, no listeners"]
  Preset -->|short / normal / long| Map["PREVIEW_DELAY_PRESET_MS:<br/>500 / 1000 / 2000 ms"]
  Preset -->|custom| Custom["previewDelay.customMs<br/>100-10000 ms, step 100"]
  Map -->|validated| Gate2["gate duration added ON TOP of native ~86ms"]
  Custom -->|validated| Gate2
```

Preset values over free-form input — layout-invariant decision, see
[ADR 0006](../adr/0006-preset-enums-over-freeform-css-inputs.md). The five-state row replaces
the old `enabled` + flat numeric enum pair; the custom stepper is rendered only while
`preset` is `custom`. The delay can only ADD to the native delay; it cannot make the preview
appear faster than native.

The shipped default is `normal` (1000 ms). Migration runs before the styling guard and is
shared by load, import and remote adopt: `enabled: false` or `delayMs: 0` becomes `off`, a
preset delay number becomes that preset, any other finite number becomes `custom` with the
clamped value, and `enabled`/`delayMs` are deleted.

## Scope Boundaries

```mermaid
flowchart TB
  subgraph Supported["Supported (home, subscriptions, channel)"]
    A1[Configurable hover delay - presets plus custom 100-10000 ms]
    A2[Preview stays buffered while gated - visibility hidden]
    A3[Idempotent arming - marker data-yt-tweaks-preview]
    A4[Full restore - markers, listeners, timers, gate attribute]
    A5[Overlay re-entry guard - thumbnail ↔ title keeps the preview]
  end

  subgraph NotSupported["Deliberately not supported"]
    B1[Preview faster than native - impossible, delay only adds]
    B2[Per-item delay - single global gate element]
    B3[Search page / shorts shelves - page scope limited to the pages map]
    B4[Disabling the preview entirely - hide-elements scope, not a delay]
    B5[Keyboard-focus delay - pointerenter only, no focus triggers]
  end
```

## References

- Feature: `src/lib/core/features/preview-delay.ts`
- Settings: `src/lib/core/settings.ts` (`PreviewDelaySettings`: preset, customMs — PREVIEW_DELAY_PRESET_MS)
- Overlay rationale sibling: `src/lib/core/features/dim-watched.ts` (always-on hover reveal)
- GUI: `src/lib/gui/model/catalog.ts`
- Design rules: [design-contracts.md](design-contracts.md)
- Tests: `src/lib/core/__tests__/preview-delay.test.ts` (preset table, resolver, validate, CSS contract, metadata)
- DOM guard test: `src/lib/core/__tests__/preview-delay.dom.test.ts` (overlay re-entry, restart on genuine re-hover)
- E2E: `e2e/tests/preview-delay.spec.ts` (real pointer path thumbnail → title)
- Migration test: `src/lib/core/__tests__/preview-delay-migration.test.ts`

Verified: 2026-11-29 — S1 restore contract: the gate is now the document attribute
`data-yt-tweaks-preview-gate` plus a constant attribute-keyed rule from `css()` (no
`<style id="yt-tweaks-preview-gate">`); `run()` reconciles (`off` restores, an idle on-pass
drops a stale attribute, the gate applies on hover only); `restorePreviewDelay()` removes the
attribute. The E2E starts the hover on the title (the visible overlay covers the thumbnail while
no gate is active) and then re-enters the card from the overlay. Earlier: 2026-11-22 — added the overlay re-entry guard (`activeItem` + `relatedTarget` inside `#video-preview`), the option value suffixes (`labelSuffixMs` / live `labelSuffixPath`), and the DOM/E2E coverage. Earlier: 2026-11-18 — against `src/lib/core/features/preview-delay.ts`, `src/lib/core/settings.ts`, `src/lib/gui/model/catalog.ts` @ working tree (re-checked 2026-10-25 after the wording pass: VideoItemTab field wiring unchanged — only i18n label strings elsewhere; re-checked 2026-10-25 after the ADR 0007 defaults change: defaults are curated — gate/lifter logic + VALID_DELAYS unchanged; settings.ts comment-only re-pass, no behavior change; re-verified 2026-11-18 for the video-item zone hierarchy: section `thumbnail`, `areaKey: zones.thumbnail`; 2026-11-18: hover-reveal sibling wording updated, gate logic unchanged; 2026-11-18: replaced enabled/delayMs with preset + customMs — preset row and conditional stepper verified, gate/timer logic untouched; 2026-11-18 — ADR consolidation (links repointed, rules moved to design-contracts.md)
