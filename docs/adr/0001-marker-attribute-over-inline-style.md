# ADR 0001: Marker attribute over inline style for DOM mutations

- Status: accepted (2026-08-23, re-verified 2026-09-09)
- Deciders: human + agent session
- Applies to: `watch-page` (share/save hiding), `ads-hide` (member-only), all `run` behaviors

## Context

YouTube's SPA is built on Polymer. Re-renders of a custom element re-apply Polymer's style
bindings and **clobber inline styles** set by external scripts: `el.style.display = "none"`
disappears on the next re-render, and the MutationObserver only re-hides it after its
throttle window — a visible flicker, or worse, dead state if the observer missed the mutation.

DOM mutations made by our `run` behaviors must survive arbitrary Polymer re-renders.

## Decision

Never hide or mark elements via inline styles. Instead:

1. The `run` pass sets a **marker attribute** on the matching element
   (e.g. `data-yt-tweaks-watch-hidden` on the `yt-button-view-model`, `data-yt-tweaks-hidden`
   on ads, `data-yt-tweaks-processed="1"` on text-shortened nodes).
2. A **CSS attribute-selector rule** (injected via `#yt-tweaks-css`) produces the visual
   effect: `yt-button-view-model[data-yt-tweaks-watch-hidden] { display: none }`.
3. `restore()` removes the marker attributes — the DOM returns to YouTube's original state.

## Consequences

**Positive:**

- Polymer re-renders preserve attributes; the visual effect is re-applied by pure CSS
  without any observer involvement. Flicker-free.
- Restore is trivial, global, and verifiable: "are there any `data-yt-tweaks-*` attributes
  left?" is a single `querySelectorAll` — the kill-switch relies on this (see
  `restoreAll` in the registry).
- Marker attributes double as debugging anchors in DevTools.

**Negative:**

- Two artifacts per mutation (attribute + CSS rule) instead of one inline style — slightly
  more code per feature.
- Attribute names are a shared namespace; new markers must follow the `data-yt-tweaks-*`
  convention and be unique per feature.

> **Amendment 2026-11-23 — measured lengths**
>
> The attribute rule covers hide/mark state. A **measured length** cannot travel in an attribute:
> `title-inset` already uses inline custom properties (`--yt-tweaks-inset-*`), and `feed-chips`
> now adds `--yt-tweaks-chip-bar-h` for the home chip-bar height. The marker attribute on the same
> element only mirrors the raw measurement (debug + restore discovery); the visual effect itself
> stays in CSS (`height: var(--yt-tweaks-chip-bar-h, 56px)`). A clobbered property degrades to the
> feature's documented fallback and is re-measured by the next `run` pass.
>
> One **state** exception is also documented here: `feed-chips`'s `hide` layout pins
> `ytd-masthead #frosted-glass` with an inline `height: <masthead>px !important`
> (`data-yt-tweaks-glass-h` marker). Reason: YouTube sizes that fixed backdrop via an
> attribute-scoped `!important` rule (`frosted-glass-mode="with-chipbar"`) that out-specifies any
> external stylesheet selector; without the inline pin the glass keeps painting over the first
> grid row. The run pass re-pins it, so a Polymer style clobber self-heals.

> **Amendment 2026-11-29 — one marker prefix**
>
> The former singular "tweaked" marker is renamed to `data-yt-tweaks-processed` (text-shorten's
> idempotency marker) and its original-text backup to `data-yt-tweaks-original`. Every marker
> now follows the single `data-yt-tweaks-*` prefix, so the restore/kill-switch discovery and
> debugging selectors share one namespace. No behavior changes: the CSS attribute selectors
> and `restoreText` were renamed with the attributes.

## References

- Pattern usage: `src/lib/core/features/watch-page.ts`, `src/lib/core/ads.ts`,
  `src/lib/core/title-inset.ts` (measured-length exception),
  `src/lib/core/features/feed-chips.ts` (measured chip-bar height)
- Architecture docs: [watch-page.md](../architecture/watch-page.md),
  [ads-hide.md](../architecture/ads-hide.md), [feature-registry.md](../architecture/feature-registry.md)
