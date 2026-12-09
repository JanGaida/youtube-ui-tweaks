# ADR 0006: Preset enums over free-form CSS inputs for coupled layout values

- Status: accepted (2026-09-12; amended 2026-12-08 — typography is a numeric rem model with
  derived line-height, not a preset enum; the preset rule remains for the other coupled values)
- Deciders: human + agent session
- Applies to: `src/lib/core/settings.ts` (styling typography, textShorten.viewsText),
  `src/lib/core/features/grid-styling.ts`, `src/lib/core/features/meta-icons.ts`, GUI
  `src/lib/gui/model/catalog.ts`

## Context

The video-item styling settings started as free-form CSS inputs: `titleFontSize`,
`titleLineHeight`, `metaFontSize`, `metaLineHeight`, `metaPaddingTop` (rem strings),
`titleMarginLeft/Right` (arbitrary CSS lengths), and `textShorten.viewsText` (free text).
Three failure classes traced back to that shape:

1. **Broken layout invariants.** `font-size` and `line-height` are not independent —
   `-webkit-line-clamp` reserves `line-height × maxLines`, and `forceEqualHeight` computes
   `min-height: calc(lineHeight * maxLines)`. A user pairing a large font-size with a small
   line-height clipped text vertically (the "text size looks broken" reports). Free-form
   input made pathological pairs the default state space.
2. **Asymmetric margins.** Separate left/right margin inputs broke the visual symmetry of
   centered titles (`titleAlign: center` centered within a container that was itself
   asymmetrically indented — "alignment looks off" reports).
3. **Ambiguous word replacement.** `viewsText` free text duplicated what the locale already
   knows ("Aufrufe" / "views") and could hold arbitrary strings that shift the meta row
   layout per item.

Meanwhile the codebase already had a proven counter-pattern: `avatar.size`, `menuButton.size`,
`guide.width` are enum presets with fixed, tested value maps — none of them ever produced a
layout break.

## Decision

1. **Coupled values are expressed by one source, never by independent free-form fields.**
   Semantic presets with fixed, tested value maps remain the rule for values whose identity
   is a set of named options (`avatar.size`, `menuButton.size`, `guide.width`, dim
   `progressSteps`). Typography is the documented numeric exception:
   `titleSize`/`metaSize` are numeric rem steppers, and the line-height is **derived** from
   the size (title ×1.37, meta ×1.0) instead of being a second free-form field. The
   invariant (`lineHeight ≥ fontSize`) is enforced by the derivation and the numeric range
   validators, not by a preset map.
2. **Margins that YouTube positions natively are removed as settings** (`titleMargin*`), not
   preset-ized. The same rule already removed `menuButton.margin` in the V1 menu rework.
3. **Locale-owned text comes from `LOCALE_PATTERNS`, not settings** — `viewsText` is replaced
   by a `viewsWordMode` enum (`none | locale`); the word itself is per-locale data.
4. **Migration is never throwing**: `loadSettings` maps the legacy typography preset names
   (`xsmall`…`xlarge`) onto their numeric rem values, renames the old free-form rem keys
   (`titleFontSize` → `titleSize`, `metaFontSize` → `metaSize`) and deletes the legacy keys
   once. Unknown values or units fall back to the numeric default. The mapping lives in the
   migration block in `settings.ts`, not as a runtime size map.
5. New visual capabilities follow the same pattern: meta icons (eye/clock) expose a numeric
   `sizeEm` stepper and boolean gates; the dim graduation exposes a `progressSteps` enum
   (step counts 1–10) whose buckets are computed, never free-form.

**Rule of thumb:** a CSS value that participates in a layout invariant (clamp, min-height,
symmetry, native positioning) is either a preset enum with a tested value map, or a single
numeric source whose counterpart is derived (typography line-height) — or it is not a
setting at all.

## Consequences

**Positive:**

- The pathological pair class is structurally impossible: the line-height is derived from
  the size, validators check type and range, and the `forceEqualHeight` calc consumes the
  same derived value as the CSS rule (single source of truth in `grid-styling.ts`).
- GUI fields use numeric steppers with a fixed unit; semantic enums stay selects, so
  misconfiguration becomes out-of-range or un-selectable.
- Enum-based features (icons, dim steps) get bucket-wise CSS emission with exact-match
  marker selectors — no float formatting in selectors.

**Negative:**

- Users cannot tune font-size and line-height independently; the derived line-height is
  the contract. Accepted trade-off (the failure class outweighs the tuning freedom).
- The derivations and preset maps need tests asserting the invariants (range, coupling,
  ascending order) — added to `grid-styling.test.ts`.
- Adding a numeric step or a preset option touches the range/map + GUI labels + migration
  snapshot.

## References

- Implementation: `src/lib/core/settings.ts` (migration, numeric typography defaults and
  ranges), `src/lib/core/features/grid-styling.ts` (`TITLE_SIZE_MIN/MAX`,
  `META_SIZE_MIN/MAX`, `titleLineHeightRem`, `metaLineHeightRem`), `src/lib/core/locale.ts`
  (`viewsWord`), `src/lib/core/features/meta-icons.ts` (`ICON_*` constants)
- Architecture docs: [grid-styling.md](../architecture/grid-styling.md),
  [text-shorten.md](../architecture/text-shorten.md), [dim-watched.md](../architecture/dim-watched.md)
- Prior art in-repo: `AVATAR_SIZE_MAP`/`MENU_BUTTON_SIZE_MAP` (grid-styling.ts),
  `GuideWidthPreset` (settings.ts)
