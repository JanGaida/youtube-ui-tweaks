# Architecture: Stepper

> The numeric cell row `− [value] unit +` for every dimension and count field: the segmented
> control's material on its own stacked field row, a value cell that owns the focus ring, and a
> decorative unit cell or a click-to-cycle unit cell (rem ↔ px display notation; px → rem → vw
> storage units). Diagrams depict relationships, structure, and boundaries — no implementation
> details.

## Component Structure

```mermaid
flowchart LR
  Renderer["FieldRenderer.svelte"] -->|"kind: stepper + unitPath/unitAlternatives/units"| Stepper["Stepper.svelte"]
  Renderer -->|"label, desc, variant: select"| Field["Field.svelte"]
  Stepper -->|"read value"| Store["stores/settings.svelte.ts"]
  Stepper -->|"write value (canonical or active unit)"| Store
  Stepper -->|"read/write active unit"| Store
  Stepper -->|"resolve display unit + convert display"| Units["gui/model/stepper-units.ts"]
  Stepper -->|"storage switch: convertUnitValue"| Units
  Stepper -->|"round steps"| Math["gui/model/stepper-math.ts"]
  Stepper -->|"read validator error"| Validation["stores/validation.svelte.ts"]
  Stepper -->|"aria labels"| I18n["gui/i18n-translations.ts"]
  Stepper -->|"add/remove glyphs"| Icons["gui/icons.ts"]
  Field -->|"full-width stacked variant"| CSS["panel.css (.yt-tweaks-field--select)"]
  CSS -->|"border, radius, cells, states, focus"| Stepper
  Tab["tabs/MenubarTab.svelte"] -->|"four hand-written spacing rows"| Stepper
```

## Row Anatomy and Material

```mermaid
flowchart TB
  Row["Field.svelte variant: select"] -->|"label / desc / control areas"| Box["panel.css .yt-tweaks-stepper"]
  Box -->|"3 px gutter, 9 px radius, sidebar surface"| Cells["40 px cells, 6 px radius"]
  Cells -->|"step cells"| Step["panel.css .yt-tweaks-step-btn"]
  Cells -->|"permanent selected layer + focus-within ring"| Value["panel.css .yt-tweaks-stepper-val"]
  Cells -->|"decorative span or toggle button"| Unit["panel.css .yt-tweaks-stepper-unit"]
```

- Every stepper renders on the full-width stacked field row (`variant: "select"`), so the
  label → description → control order matches segmented fields (see
  [field-model.md](field-model.md), [panel-theme.md](panel-theme.md)).
- The control mirrors `.yt-tweaks-segfield`: 1 px `--yt-tweaks-border`, 9 px radius,
  `--yt-tweaks-sidebar` surface, 3 px padding and 40 px cells. With the same border math a
  stepper row and a segmented row share one control height, so rows line up across a section.
- The control is capped at 280 px and left-aligned — it is a control, not a three-option
  choice list, and wide `−`/`+` targets far from the value would hurt more than help.
- `−`/`+` are 40 px cells with the Material `remove`/`add` glyphs and the segmented option
  states: hover 10 %, pressed 20 %, `--yt-tweaks-text-3` when disabled (at min/max or
  dependency-disabled). They stay operable while the section body is dimmed.
- The value cell carries the segmented "checked" layer permanently (14 % white + 1 px 20 %
  edge, white semibold text) because the stored value is the current selection.
- The unit cell is either a plain decorative span (single-unit fields, no hover, no focus
  stop — includes the custom gap px steppers), a toggle button (the seven rem fields: title/meta
  size + meta spacing + the four spacing fields, rem ↔ px), or a cycling button
  (storage-unit fields such as the secondary-column width and the scroll-toast custom chip
  height, px → rem → vw → px). A field
  without a unit (`startpage.customColumns`) renders no unit cell at all.
- Disabled fields keep the selected layer and dim only the text; the section body supplies
  the single additional dim level.

## Value, Focus and Stepping

```mermaid
sequenceDiagram
  participant User
  participant Num as input .yt-tweaks-stepper-num
  participant Cell as label .yt-tweaks-stepper-val
  participant Stepper as Stepper.svelte
  participant Units as stepper-units.ts
  participant Store as settings store

  User->>Cell: click anywhere in the cell
  Cell->>Num: native label focus
  Note over Cell: 2 px neutral ring via :focus-within
  User->>Num: type a number
  Num->>Stepper: oninput
  alt display-unit mode
    Stepper->>Units: toCanonicalValue(display, factor)
    Stepper->>Store: setByPath(path, canonical) — live, unclamped
  else storage-unit mode
    Stepper->>Store: setByPath(path, value in active unit) — live, unclamped
  end
  User->>Num: blur / Enter / ArrowUp / ArrowDown
  Stepper->>Stepper: clamp to min (and max when set) + roundToStep
  Stepper->>Store: setByPath(path, clamped)
  User->>Stepper: pointer-down on −/+
  Stepper->>Store: stepBy (display step, long-press acceleration)
```

- Focus lives on the value cell: `.yt-tweaks-stepper-val:focus-within` draws the 2 px neutral
  outline (`outline-offset: 0`, inside the 3 px gutter). The number input suppresses the
  panel-wide `:focus-visible` outline, so there is exactly one ring and it spans the whole
  input area instead of the 5ch text box.
- The value cell is a `<label>` around the input; clicking the padding or the visible number
  focuses the field natively (no click handler).
- Typing writes live but unclamped (clamping mid-type would truncate multi-digit entry); the
  value is clamped to the display range on blur/Enter and forced out on panel close (App
  force-blurs before the autosave flush). `NaN`/`Infinity` are never written. Arrow keys step ±1
  step. A plain focus/blur without editing does not rewrite the store, so a higher-precision
  converted value survives the rounded display.
- `max` is optional: bounded fields disable `+` at the upper bound; fields without `max`
  (secondary-column width) keep `+` active and clamp only at the lower bound.
- Pointer-down on `−`/`+` steps immediately and then auto-repeats after 450 ms with growing
  increments; the repeat chain is torn down on unmount, so a category switch or panel close
  cannot leave a detached timer running. Touch and pen capture the pointer, so a small finger
  drift does not kill the chain; `pointerleave` only stops mouse/pen, touch/pen end on
  pointerup/pointercancel/lostpointercapture, and window blur tears the chain down.
- `−`/`+` are ordinary buttons: keyboard Enter/Space arrives as a click and steps exactly once.
  The pointer path steps on pointerdown and suppresses the compatibility click that follows the
  same press; the guard survives the delayed touch click (cleared by the click or after 500 ms)
  and is cleared on Enter/Space keydown, so no activation path can double-step.
- Coarse pointers widen the `−`/`+` hit box to 44 px through a pseudo-element while the cells
  stay 40 px, preserving the shared 48 px control height. The `touch-action: manipulation`
  rule removes the double-tap zoom delay. `e2e/tests/touch.spec.ts` pins tap = exactly one step,
  long-press = multiple steps and the suppressed click on Chromium touch.

## Unit Resolution and Notation

```mermaid
flowchart LR
  Catalog["catalog.ts unit + unitPath + unitAlternatives / units"] --> Resolve["stepper-units.ts resolveStepperUnit()"]
  Pref["settings *Unit leaf"] --> Resolve
  Resolve -->|"display mode: active unit + factor"| Display["toDisplayValue / scaleStepperRange"]
  Display -->|"rendered value, min, max, step"| Stepper["Stepper.svelte"]
  Stepper -->|"typed display value"| Canon["toCanonicalValue"]
  Canon -->|"canonical number"| Store["settings store"]
  Toggle["unit cell button"] -->|"display mode: setByPath(unitPath, next)"| Store
  Toggle -->|"storage mode: convertUnitValue + write width + unit"| Store
```

- **Display mode** (the four spacing fields): storage is canonical in rem; the `*Unit`
  leaf only records the panel notation (`"rem"` default, sanitized on load/import/remote
  adopt/snapshot restore). Switching the unit rewrites no spacing value and changes no
  generated CSS. Factor 10 is YouTube's 10 px root font size; `min`/`max`/`step` scale with
  it, so `0–5 / 0.1 rem` becomes `0–50 / 1 px`. Conversions round to four decimals.
- `unitAlternatives` declares the alternate px unit with factor 10. The same rem migration
  (`1 rem = 10 px`, invalid units dropped) runs on load, import, remote adopt and preview.
- **Storage mode** (`unitMode: "storage"`, e.g. `watchSecondary.width`,
  `scrollToast.sizeCustom`): the number is
  stored in the active unit; the unit cell cycles through the declared `units` list. A
  switch converts the number with `convertUnitValue` so the rendered width stays the same
  at that moment (px↔rem factor 10; px↔vw with `window.innerWidth`). Conversions keep six
  decimals internally; the panel displays four. The converted value is then clamped into the
  active unit's `[min,max]` before it is written — the bounds apply numerically per unit, so
  e.g. `96vw` at 1920 px may exceed the `1..96` custom-height bound after converting to px.
  After the switch, the value follows the new unit's CSS semantics (`vw` becomes responsive).
- Both modes show the active unit in the cell. With exactly two choices the cycle behaves
  like the old rem ↔ px toggle (click twice returns to the canonical unit). The unit cell is
  a normal button, so it is keyboard-reachable and announces the next unit in its aria-label.
- Single-unit fields (`vw`, `em`, `px`) render the same cell shape but decorative — this keeps
  the control geometry identical without implying a choice.
- An unknown persisted unit resolves to the canonical one (display) or `px` fallback
  (storage), so a hand-edited settings file can never render an unknown unit cell.

## Scope Boundaries

```mermaid
flowchart TB
  subgraph Supported["Supported"]
    S1[Dimension, width, count and spacing steppers from the catalog<br/>incl. the unbounded watchSecondary px/rem/vw stepper]
    S2[Four hand-written masthead spacing rows]
    S3[Display-unit toggle rem ↔ px on the seven rem fields]
    S4[Storage-unit cycle px → rem → vw with value conversion<br/>and active-unit clamp]
    S5[Decorative unit cell for single-unit fields]
    S6[Typed entry, arrow keys, pointer long-press acceleration]
    S7[Clamp on blur/Enter and on panel close]
    S8[Min-only clamp when max is omitted]
    S9[Min/max disabling, dependency disabling, keyboard focus ring]
  end
  subgraph NotSupported["Deliberately not supported"]
    N1[Automatic unit systems beyond the declared storage list<br/>no em, %, ch or computed conversions]
    N2[Free-form units or a unit dropdown]
    N3[Locale decimal separators in the number field<br/>Number accepts only a dot]
    N4[Inline validator messages<br/>only the title attribute carries the validator text]
    N5[Full-width steppers<br/>the control stays capped at 280 px]
    N6[Wheel or swipe stepping]
  end
```

## References

- Component: `src/lib/gui/components/Stepper.svelte`
- Field integration: `src/lib/gui/components/FieldRenderer.svelte`,
  `src/lib/gui/components/Field.svelte`, `src/lib/gui/tabs/MenubarTab.svelte`
- Model: `src/lib/gui/model/field.types.ts`, `src/lib/gui/model/catalog.ts`,
  `src/lib/gui/model/stepper-units.ts`, `src/lib/gui/model/stepper-math.ts`
- Settings: `src/lib/core/settings.ts`, `src/lib/stores/settings.svelte.ts`
- Labels and icons: `src/lib/gui/i18n-translations.ts`, `src/lib/gui/icons.ts`
- Styles: `src/lib/gui/panel.css`
- Tests: `src/lib/gui/model/__tests__/stepper-units.test.ts`,
  `src/lib/gui/model/__tests__/stepper-math.test.ts`,
  `src/lib/gui/model/__tests__/catalog.test.ts`, `src/lib/core/__tests__/settings.test.ts`,
  `src/lib/stores/__tests__/settings-store.test.ts`, `e2e/tests/stepper.spec.ts`,
  `e2e/tests/watch-secondary.spec.ts`, `e2e/tests/panel-interaction.spec.ts`,
  `e2e/tests/touch.spec.ts`
- Design rules: [design-contracts.md](design-contracts.md)
- Related docs: [segmented-control.md](segmented-control.md), [field-model.md](field-model.md),
  [panel-theme.md](panel-theme.md)

Verified: 2026-12-10 — touch hardening re-verified against
`src/lib/gui/components/Stepper.svelte`, `src/lib/gui/panel.css` and
`e2e/tests/touch.spec.ts` (touch/pen pointer capture, up/cancel/lostpointercapture and
window-blur teardown, 500 ms compatibility-click guard cleared by the click or Enter/Space
keydown, 44 px coarse pseudo hit area with unchanged 40 px cells); earlier 2026-11-29 —
against `src/lib/gui/components/Stepper.svelte`,
`src/lib/gui/components/FieldRenderer.svelte`, `src/lib/gui/components/Field.svelte`,
`src/lib/gui/tabs/MenubarTab.svelte`, `src/lib/gui/model/stepper-units.ts`,
`src/lib/gui/model/stepper-math.ts`, `src/lib/gui/model/catalog.ts`,
`src/lib/gui/model/field.types.ts`, `src/lib/core/settings.ts`,
`src/lib/stores/settings.svelte.ts`, `src/lib/gui/panel.css` @ working tree (stacked
`variant: select` row for every stepper; 9 px radius, 3 px gutter, 40 px cells and the
segmented state layers so stepper and segmented rows share one control height; the control is
capped at 280 px and `−`/`+` render the Material remove/add glyphs; the value cell keeps the
selected layer and owns the 2 px neutral `:focus-within` ring while the input suppresses its
own outline; display-unit fields keep canonical storage and rem ↔ px notation; storage-unit
fields cycle px → rem → vw and convert with `convertUnitValue` (six-decimal precision,
four-decimal display) — `watchSecondary.width` is the first such field, unbounded and with
`0` as the hide value (see [watch-secondary.md](watch-secondary.md));
`scrollToast.sizeCustom` is the second (bounded 1–96, `unitPath`
`scrollToast.sizeCustomUnit`, see [scroll-toast.md](scroll-toast.md)); `max` is optional so
the plus button can stay active;
unknown persisted units fall back to the canonical unit or px; the seven rem steppers
(title/meta size + meta spacing + four spacing fields) declare `unitPath`/`unitAlternatives`
(px, factor 10) and are pinned as the only display-unit fields; the custom gap px steppers are
single-unit and rendered via `visibleWhen` — see [panel-theme.md](panel-theme.md),
[text-shorten.md](text-shorten.md); 2026-11-18 — ADR consolidation (links repointed, rules
moved to design-contracts.md); 2026-11-28 — `scrollToast.sizeCustom` added as the second
storage-unit field (px/rem/vw, 1–96, bounded range applies numerically in the active unit);
2026-11-29 — `−`/`+` carry a click handler for keyboard Enter/Space and suppress the
compatibility click after a pointer press, so every activation path steps exactly once;
2026-11-29 — a storage-unit switch clamps the converted number into the active unit's
`[min,max]` before writing (e.g. `96vw → px` stays within the custom-height bound); the pure
clamp lives in `stepper-math.ts` and is unit-tested. 2026-12-10 — touch long-press is robust
across finger drift (capture) and the delayed compatibility click can no longer double-step;
the coarse hit box is 44 px without changing the 48 px row geometry, so the stepper/segmented
height parity stays green; pinned by the Chromium touch suite.
