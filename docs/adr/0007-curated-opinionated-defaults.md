# ADR 0007: Curated opinionated defaults over YT-native opt-in defaults

- Status: accepted (2026-10-25; amended 2026-11-18, 2026-11-20, 2026-11-23, 2026-12-07,
  2026-12-08 — baseline values live in `DEFAULT_SETTINGS`; the enumerated 2026-10-25 list is
  retired)
- Deciders: human + agent session
- Applies to: `src/lib/core/settings.ts` (`DEFAULT_SETTINGS`), `src/lib/core/log.ts` (silent
  level), `src/lib/gui/tabs/SystemTab.svelte`, `src/lib/gui/i18n-translations.ts` (visible UI
  text), `src/lib/gui/model/catalog-utils.ts` (validation messages), `npm test` (text
  contract gate)

## Context

`DEFAULT_SETTINGS` shipped a YT-native, opt-in baseline: every visual/behavioral tweak off,
native layout values, `logLevel: info`. The author's actual daily setup diverged from the
defaults on ~50 fields — every fresh install (and every "Zurücksetzen"/reset) had to
re-configure the same curated set by hand, and the defaults showed none of the script's
capabilities.

The panel's `deepMergeSettings` semantics already guarantee that saved values win over
defaults, so changing defaults can never silently re-style an existing installation — the
change is scoped to fresh installs and resets by construction.

Along the way, the desired config contained two latent defects that defaults alone cannot
express and that hurt every user with a hand-edited settings import:

1. `styling.titleMaxLines` saved as a number (`3`) — the field is a STRING enum
   (`"1".."4"`, `"99"`); a number breaks the strict-equality check in `grid-styling.ts`
   and matches no GUI option (display ≠ effect).
2. `feedChips.layout: "stack"` — the home chip bar was believed to have no `stack` support
   by type (`Exclude<ChipLayout, "stack">`; the home bar was modelled as a 0-height overlay
   whose wrapped chips overlap the grid). That premise was false and `stack` is supported
   again (2026-11-23 amendment); the saved-value migration was removed with it.

## Decision

1. **`DEFAULT_SETTINGS` is the author's curated setup, and it is the single source of truth
   for the values.** The policy is: fresh installs and resets start from the curated
   experience (visual/behavioral tweaks on, native vendor baseline not reproduced), while
   saved settings always win through the deep-merge in `loadSettings`. The concrete
   baseline lives in `DEFAULT_SETTINGS` (`src/lib/core/settings.ts`); per-feature docs
   describe the mechanics. Panel geometry is not part of that baseline — it lives only in
   `PanelUiState` ([design-contracts.md](../architecture/design-contracts.md)). One
   deliberate exception: the `*Hex` custom-color
   seed values keep their neutral legacy values — they are inert while the color mode is a
   preset and are not part of the curated look. **Do not enumerate the values here again**:
   the original list drifted, and a duplicated baseline is not a contract.

2. **Logging is silent by default**: a new `silent` severity (4, above `error`) is added
   to the log-level enum; `debug.logLevel` defaults to `silent`. End users get a clean
   console; developers set the log level to `debug` in the System tab.
3. **Invalid saved values are normalized by migration, not by defaults**: `loadSettings`
   runs the shared payload migrations before the merge, once and idempotently — a saved
   numeric `titleMaxLines` becomes its string, legacy typography names/rem keys map to the
   numeric model, and the legacy preview-delay pair maps to the preset model. The former
   `feedChips.layout: "stack"` → `"collapse"` migration was removed when home `stack`
   became supported (2026-11-23 amendment).

**Rule of thumb:** defaults describe the intended experience, not the vendor's status quo;
saved settings always win; malformed saved values get a one-time migration instead of
silently doing nothing.

> **Amendment 2026-11-18 — meta row and hover reveal**
>
> The meta-row default changed from `split` to `mixed` (adaptive single line) — see
> `docs/architecture/grid-styling.md`. The hover-reveal part of the dim-watched baseline is no
> longer configurable: the setting was removed and the reveal is always on — see
> `docs/architecture/dim-watched.md`. The curated baseline itself is unchanged.

> **Amendment 2026-11-20 — UI/UX text policy**
>
> The policy also governs the language of the interface, not only values.
>
> 1. All visible text comes from one source (`src/lib/gui/i18n-translations.ts`); DE and EN are
>    both complete.
> 2. One term per concept. The canon lives in
>    [`design-contracts.md`](../architecture/design-contracts.md) and is the only place where a
>    term may change.
> 3. Number + unit follows `<number><unit>`: no space (`80%`, `1px`, `0,5s`), no thousands
>    separator (`10000ms`), decimal separator per locale (`0,5` / `0.5`).
> 4. One sentence pattern per text type; no internal names in the interface (`GM-Speicher`,
>    `Verbosity`, `Locale`, `Observer`, formulas such as `0 = ausblenden`).
> 5. `npm test` enforces 1–4 and fails on violations.
>
> Tone and style stay in `design-contracts.md`; this amendment governs source, terminology,
> notation and enforcement, not taste.

> **Amendment 2026-11-23 — home `stack` is supported again**
>
> The premise in Context 2 ("the home bar is a 0-height overlay whose wrapped chips overlap the
> grid") is false: the bar is an in-flow host (native 56 px) for a `position:fixed` wrapper.
> `stack` on the home page is supported again; the bar height is mirrored as a measured inline
> custom property (`--yt-tweaks-chip-bar-h`, ADR 0001 measured-length exception). The
> `feedChips.layout: "stack"` → `"collapse"` migration mentioned in the original Decision 3 no
> longer exists (removed with the re-approval). Details: `docs/architecture/feed-chips.md`.

> **Amendment 2026-12-07 — `styling.menuButton.size` default flips to native**
>
> The curated `menuButton.size` default changes from `large` (32px) to `default` (YouTube's
> native 36px, no size rule). Explicit user request; existing saved sizes stay untouched, so only
> fresh installs and reset see the new baseline. Full axes and invariants:
> `docs/architecture/grid-styling.md`.

> **Amendment 2026-12-08 — baseline is a link, not a list**
>
> Decision 1 no longer enumerates the curated values. The original list (meta `split`,
> `1250ms` preview, `#b30024`/`#4e0010` chips, hidden guide, settings-owned panel geometry)
> drifted from `DEFAULT_SETTINGS` and is retired; the source of truth is `DEFAULT_SETTINGS`
> plus the per-feature docs. Decision 3 now names the migrations that actually exist
> (`titleMaxLines`, typography, preview delay); the removed `stack` migration stays removed.

## Consequences

**Positive:**

- Fresh installs show the full curated experience immediately; reset restores the
  author's intended baseline instead of a blank slate.
- Console silence out of the box (no info noise for end users).
- The numeric `titleMaxLines` corruption class is fixed for every affected install; the
  former `stack` normalization is gone because home `stack` is supported.

**Negative:**

- New users who expect a native YouTube first-run experience see a heavily re-styled
  one; the kill-switch (`system.tweaksEnabled`) and per-feature toggles are the escape
  hatch, but the first impression is opinionated.
- Default-coupled tests must state their assumptions explicitly (neutralize the curated
  slice) instead of relying on the old native baseline — done in one pass for
  `feed-chips`/`watch-chips`/`dim-watched`/`grid-styling`/`ads-hide`/migration suites.
- Any future "default flip" discussion must weigh every affected feature at once (this
  ADR is the single record of the why — feature docs link here, no per-doc rationale).
- The baseline is a link, not an enumerated list: changing `DEFAULT_SETTINGS` does not
  require an ADR, but changing the policy (curated vs native, saved-settings precedence,
  migration behavior) does.

## References

- Current baseline: `src/lib/core/settings.ts` (`DEFAULT_SETTINGS`; `titleMaxLines`
  number→string migration; typography and preview-delay migrations) — the values are the
  source, this ADR is the policy
- Implementation: `src/lib/core/log.ts` (`silent` severity),
  `src/lib/gui/tabs/SystemTab.svelte` (log-level option),
  `src/lib/gui/i18n.svelte.ts` (`optdesc.logSilent`)
- Test baseline: `src/lib/core/__tests__/feed-chips.test.ts`, `watch-chips.test.ts`,
  `dim-watched.test.ts`, `grid-styling.test.ts`, `ads-hide.test.ts`,
  `video-item-migration.test.ts`, `guide-migration.test.ts`,
  `masthead-migration.test.ts`, `meta-split.test.ts` (curated-default assertions)
- Prior ADR: [ADR 0006](0006-preset-enums-over-freeform-css-inputs.md) — the coupled-value
  rule (presets plus the numeric typography exception) this baseline follows
