# Architecture: Segmented Control

> The v12 selection control for every select-like field in the settings panel: native radios on
> one horizontally scrollable row, an arrow pair on overflow and a stacked suffix line. Field-level
> booleans use the same module with `bool` coercion and the shared `Sichtbar`/`Verborgen` or
> `Aktiv`/`Inaktiv` option sets. The setting description is rendered by the surrounding
> `Field.svelte`, before the control; option descriptions are search metadata only (see
> [field-model.md](field-model.md)). Chip color fields add a decorative swatch before each
> option label; fields with a shape axis add a decorative curve glyph before the label. Replaces
> the custom dropdown entirely. Diagrams depict relationships,
> structure, and boundaries — no implementation details.

## Component Structure

```mermaid
flowchart LR
  Field["FieldRenderer.svelte"] -->|"kind: select / segmented"| Seg["Segmented.svelte"]
  Field -->|"label, desc, variant"| FieldBox["Field.svelte"]
  Seg -->|"read getByPath"| Store["stores/settings.svelte.ts"]
  Seg -->|"write setByPath + optional onChange"| Store
  Seg -->|"labels"| I18n["gui/i18n-translations.ts"]
  Seg -->|"locale/log-level options"| Options["getLocaleOptions() / LOG_LEVEL_LABELS"]
  Seg -->|"plain option list"| Catalog["gui/model/catalog.ts"]
  Seg -->|"option.icon paths"| Icons["gui/icons.ts<br/>CURVE_ICONS"]
  Field -->|"swatchRole + live hex"| Swatch["gui/model/chip-swatch.ts"]
  Swatch -->|"OptionSwatch per option"| Seg
  Swatch -->|"presets + hex check"| Colors["core/features/chip-colors.ts"]
  Seg -->|"reveal-only scroll math"| Reveal["shell/chip-reveal.ts"]
  Seg -->|"reduced-motion scroll behavior"| Motion["shell/motion.ts"]
  FieldBox -->|"full-width field variant"| CSS["panel.css (.yt-tweaks-field--select)"]
```

## Selection Flow

```mermaid
sequenceDiagram
  participant User
  participant Radio as native radio (in label)
  participant Seg as Segmented.svelte
  participant Store as settings store
  participant Effect as effect (logLevel)

  User->>Radio: click / arrow key
  Radio->>Seg: change(option)
  Seg->>Store: setByPath(path, value[, num])
  Store-->>Seg: reactive currentValue
  Seg-->>User: checked option
  Seg->>Effect: onChange(value) when provided
```

- Every option is rendered at once inside a `role="radiogroup"`; native radios provide
  keyboard arrow navigation and checked semantics.
- The group name is unique per component instance (`$props.id()`), so multiple controls on one
  page never share radio state.
- **Roving tab stop.** The selected option is the single tab stop. If the stored value matches
  no option (older settings, imported data), the first option becomes the tab stop so the
  group never drops out of the keyboard order.
- The field description is owned by `Field.svelte` and referenced by the group's
  `aria-describedby` through the `FIELD_DESC_ID` context getter. The control renders no
  description node of its own; option `descKey`s stay in the catalog as palette search metadata
  (see [field-model.md](field-model.md)).
- `num` stores the selected value as a number; `bool` stores it as a boolean
  (`option.value === "true"`) and wins if both flags are set. `onChange` runs after the store
  write (used by the log-level, kill-switch and anonymize effects). A `bool` control coerces
  the stored value through `Boolean(...)`, so an absent dynamic map entry (`guide.entries.*`,
  default `{}`) renders the off option instead of an unchecked group.
- Disabled is a native `disabled` on every radio plus the group's `aria-disabled`; the field
  label is dimmed by `Field.svelte` and the pills switch to the muted text color. The section
  body supplies the only additional dim level — pills never apply their own opacity. The arrow
  pair stays operable: dimming blocks value changes, not navigation.
- **Drag rows use the same control.** The guide group-order/entry rows and the masthead
  custom-button rows render `Segmented` inside `DraggableRow`, which sits inside a `DragList`
  boundary; the control column stays outside the grip/label drag zone, so pill clicks and pan
  gestures never start a row drag. The list boundary owns the preview order and the insertion
  math: while dragging, the row stays fully rendered in its prospective slot at 40 % opacity
  and a full-row clone (including this control) follows the pointer; the other rows reflow
  with FLIP. There is no drop line and no empty placeholder. The row is single-line at every
  panel width: the control fills the right half of the row (50 : 50 with the label zone), and
  a long label truncates instead of wrapping. The list starts with the same 6 px gap it uses
  between rows (`--yt-tweaks-dnd-gap`).
- **Drag handle and preview.** The grip is a focusable button; ArrowUp/ArrowDown reorder the
  row, and its hover/focus state only lifts the icon color. A drag preview stays local until
  drop and commits only through `onReorder`; a full-row ghost follows the pointer, FLIP reflow
  uses midpoint hysteresis with a 4 px tolerance, and sessions are scoped to `listId`.

## Option Swatches

```mermaid
flowchart LR
  Role["FieldDef.swatchRole<br/>active | inactive"] --> Resolver["gui/model/chip-swatch.ts<br/>buildChipSwatch()"]
  Hex["live custom hex<br/>from the setting's Hex leaf"] --> Resolver
  Colors["core/features/chip-colors.ts<br/>presets + hex check"] --> Resolver
  Resolver -->|"default"| Striped["data-swatch='striped'"]
  Resolver -->|"preset"| Solid["data-swatch='solid'<br/>inline background color"]
  Resolver -->|"custom"| Custom["data-swatch='custom'<br/>valid hex or black fallback"]
```

- Only the chip color fields (`feedChips`/`historyChips`/`watchChips`/`channelChips` ×
  active/inactive plus `chipSettings.uniform`) declare `swatchRole`; every other field renders no
  swatch. The catalog declares the role, never a color, so the GUI reads the same preset maps the
  chip features apply.
- A swatch is a 14 px `aria-hidden` circle before the label. Presets use the role-resolved
  color, `default` uses gray/black diagonal stripes (the panel is dark-only), and `custom`
  shows the live valid `${path}Hex` with a white/gray ring (black while empty or invalid).
- `FieldRenderer` reads the custom hex through the store inside its `$derived.by` option list,
  so typing in the hex field updates the swatch immediately.
- The label keeps its two-line text/suffix stack; the swatch only switches the label to a row.
  The 40 px option height, single-row overflow, arrows, drag panning and disabled dimming are
  unchanged.

## Option Icons

```mermaid
flowchart LR
  Field["FieldOption.icon"] --> Catalog["gui/model/catalog.ts<br/>dimWatched.stepIntensity"]
  Catalog --> Paths["gui/icons.ts<br/>CURVE_ICONS.linear / .root / .cbrt"]
  Paths -->|"single path string per option"| Seg["Segmented.svelte<br/>.yt-tweaks-segopt-icon"]
```

- `FieldOption.icon` is an optional single-path stroke glyph rendered before the label. The
  wrapper is `aria-hidden`, so the visible label stays the accessible option text and palette
  search keeps matching the label/description copy.
- The icon switches the label to the same row layout as a swatch (`has-icon`, 6 px gap); the
  text stack stays centered and the 40 px option height, single-row overflow and option states
  are unchanged.
- Only `dimWatched.stepIntensity` declares icons today: the three `CURVE_ICONS` entries are
  schematic L-axes plus the option's real curve — linear, square root, cube root (the exponents
  are owned by the feature). The curves are exaggerated so the shapes separate at 18 px.

## Row Scrolling

```mermaid
flowchart LR
  Track[".yt-tweaks-segtrack<br/>scroll container, radiogroup"] -->|"scrollWidth > clientWidth + 1"| Measure["Segmented.svelte updateScrollState()"]
  Measure -->|"1 px end thresholds"| Arrows["panel.css .yt-tweaks-segarrow<br/>data-act seg-prev / seg-next"]
  Arrows -->|"max(120, 0.8 × clientWidth)"| Track
  Store["settings store"] -->|"checked value"| Reveal["Segmented.svelte revealOption()"]
  Reveal -->|"chipRevealTarget, pad 8"| Track
```

- **Single row, never wrapped.** The options live in `.yt-tweaks-seginner`
  (`width: max-content; min-width: 100%`); each option is `flex: 1 1 0` with
  `min-width: max-content` and a non-wrapping label. While the labels fit, the free space is
  split equally (equal columns, no dead gutter); once they do not fit, every pill keeps its
  content width and the track overflows.
- **Overflow is the only arrow trigger.** The scroll container is measured after every DOM
  update and by two `ResizeObserver` instances (container width, content width); the arrow
  pair renders only while `scrollWidth > clientWidth + 1`, disables at the respective 1 px end
  and pages by `max(120, 0.8 × clientWidth)` with reduced-motion-aware behavior.
- **Reveal-only, not re-centering.** A checked option that is already inside the 8 px padded
  viewport stays put. The mount reveal is instant; a later value change (keyboard, import,
  reset) animates. `chipRevealTarget` is the same pure helper the section-chip bar uses.
- **The scrollbar is hidden** (`scrollbar-width: none`, `::-webkit-scrollbar` off); a
  partially visible pill plus the arrow pair carry the affordance. Wheel and trackpad
  scrolling are native; touch keeps the native horizontal swipe. A vertical-dominant touch
  swipe that starts on a pill is forwarded to the panel content scroller by `pan-scroll.ts`,
  because Chromium binds it to the nested track and never chains it; the non-passive fallback
  also swallows the click that follows the scroll. The track edge contains horizontal
  overscroll (`overscroll-behavior-x: contain`), so a swipe at the end cannot trigger a
  browser back gesture. The control never translates wheel events.
- **Left-button drag pans the row.** `src/lib/gui/shell/pan-scroll.ts` arms a pan for mouse
  and pen pointers (touch stays native horizontally); after a 4 px threshold the track takes
  pointer capture and follows the pointer 1:1, with snapping suspended and a `grabbing`
  cursor. Pointer capture is deliberately taken _after_ the threshold, so a plain click still
  lands on its pill; the click that follows a pan is swallowed once in the capture phase, so
  panning never changes the selection. The same helper pans the section-chip track and owns
  the vertical touch fallback.
- **Role placement.** The scroll container owns `role="radiogroup"` (a radiogroup must not own
  `<button>`s); the arrows sit beside it inside the border and reference it with
  `aria-controls`. `chipRevealTarget` uses `scrollLeft` math only, so no DOM state is read
  outside the component.
- Native radio Arrow/Home/End navigation moves the selection and the browser scrolls the
  focused radio into view, so keyboard reach never depends on the arrows.
- The panel-interaction suite asserts the one-row geometry (equal top edges, control height
  under 48 px), the overflow arrows and their end states, the reveal on open and on keyboard
  change, and that a left-button pan moves `scrollLeft` without changing the selection while
  the next plain click still selects; the wide-panel case asserts that no arrow pair is
  rendered when the options fit. The Chromium touch suite (`e2e/tests/touch.spec.ts`) asserts
  tap selection, the native horizontal swipe, the vertical fallback on a pill and ≥ 44 px
  coarse targets.

## Layout and Styling

```mermaid
flowchart TB
  Field["Field.svelte<br/>variant: select"] -->|"grid-template-areas: label / desc / control"| Grid["panel.css .yt-tweaks-field--select"]
  Grid -->|"control border, 9px radius"| Box["panel.css .yt-tweaks-segfield"]
  Box -->|"only on overflow"| Arrow["panel.css .yt-tweaks-segarrow"]
  Box -->|"3px gutter as padding, snap proximity"| Track["panel.css .yt-tweaks-segtrack"]
  Track -->|"max-content row, 3px gap"| Inner["panel.css .yt-tweaks-seginner"]
  Inner -->|"equal-width flex, nowrap labels"| Opt["panel.css .yt-tweaks-segopt"]
  Opt -->|"stacked label + suffix, neutral selection"| State["panel.css hover / selected / pressed / focus-visible"]
  Opt -->|"has-swatch row + 14 px circle"| Swatch["panel.css .yt-tweaks-segopt-swatch<br/>striped / solid / custom ring"]
```

- The control is full field width because the v12 field variant stacks label, description and
  control on separate rows (label → description → control). Boolean fields use the same
  `variant="select"` layout.
- **One control height.** Every option label has a 40 px `min-height` and labels never wrap, so
  controls with a suffix line (≈39 px of content) and single-line controls share one 46 px
  control height (40 px row + 3 px gutter above and below). The text stays vertically centered;
  the rows line up across the whole panel.
- **Suffix on its own line.** A size/spacing/unit `labelSuffix` renders as a dim second line under
  the label and stays on one line; only the row scrolls. `labelSuffixMs` / `labelSuffixKey` /
  `labelSuffixPath` render the same line from a numeric or localized source — fixed presets from
  milliseconds, localized copy through `t()` (`optsuffix.*`, e.g. `(eine Zeile)`), the custom
  preview-delay option from the live settings path (locale-formatted seconds, e.g. `(0,5s)`).
  Precedence: path → ms → key → literal.
- **Swatch row.** A color option's label switches from a column to a row (`has-swatch`,
  6 px gap); the text/suffix stack stays centered and the 14 px swatch is vertically centered
  before it. The 40 px `min-height` is unchanged, so swatch controls keep the same height as
  all other controls.
- **Icon row.** An option with `icon` uses the same row layout (`has-icon`, 6 px gap); the
  18 px axis glyph sits before the text stack and inherits the pill's text color. The 40 px
  `min-height` and the single-row geometry are unchanged.
- **No option subtitle.** The control ends with its bordered pill row; the mandatory field
  description sits above it (see [field-model.md](field-model.md)). Removing the conditional
  subtitle means the control height no longer depends on the selected option, and the layout
  never shifts on selection.
- **States.** Hover 10 % white-alpha, selected 14 % plus a 1 px 20 % edge, pressed 20 %;
  focus is the 2 px neutral `--yt-tweaks-focus` (`#f1f1f1`) ring, which hugs the pill
  (`outline-offset: 0`) so the scrollport's 3 px padding never clips it (see
  [panel-theme.md](panel-theme.md)). Arrow buttons reuse the neutral hover layer and dim to
  40 % at the ends. The stepper renders the same material (border, radius, gutter, 40 px cells,
  states) — see [panel-theme.md](panel-theme.md).
- Container queries stay panel-width based; the 419 px query stacks ordinary `Field` rows
  but never drag rows — those keep the single-line card anatomy. The panel no longer needs to
  avoid `container-type`. The former segmented-only 659/479 px option queries are gone with
  the wrapping rows.

## Scope Boundaries

```mermaid
flowchart TB
  subgraph Supported["Supported"]
    S1[All select / segmented catalog fields]
    S2[Locale and log-level dynamic option sources]
    S3[Option descriptions as palette search metadata<br/>numeric coercion, onChange effect]
    S4[Disabled/dependency states via native radios]
    S5[Keyboard + screen-reader operation]
    S6[Single-row horizontal scrolling with an arrow pair on overflow]
    S7[Reveal-only scroll of the checked option]
    S8[Left-button drag panning (mouse/pen) without changing the selection]
    S9[Boolean fields via bool + VISIBILITY_OPTIONS / STATE_OPTIONS]
    S10[Drag-row controls for guide groups and entries<br/>outside the draggable zone]
    S11[Decorative color swatches before chip color options]
    S12[Decorative option icons before labels (dim-watched curve) - label stays the text]
    S13[Vertical-dominant touch swipe on a pill forwarded to the panel content scroll]
  end
  subgraph NotSupported["Deliberately not supported"]
    N1[Custom dropdown / popout / portal]
    N2[Async or remote option loading]
    N3[Multi-select]
    N4[Free-form values outside the option list]
    N5[Multi-row wrapping of options]
    N6[Custom scrollbar, wheel-to-horizontal translation]
    N7[Arrows when the row fits - no reserved gutter]
  end
```

## References

- Component: `src/lib/gui/components/Segmented.svelte`
- Field integration: `src/lib/gui/components/Field.svelte`,
  `src/lib/gui/components/FieldRenderer.svelte`
- Model: `src/lib/gui/model/field.types.ts`, `src/lib/gui/model/catalog.ts`,
  `src/lib/gui/model/boolean-options.ts`, `src/lib/gui/model/chip-swatch.ts`
- Shared chip colors: `src/lib/core/features/chip-colors.ts`
- Store: `src/lib/stores/settings.svelte.ts`
- Labels: `src/lib/gui/i18n-translations.ts`
- Icons: `src/lib/gui/icons.ts` (`CURVE_ICONS`)
- Shared scroll math: `src/lib/gui/shell/chip-reveal.ts`, `src/lib/gui/shell/motion.ts`
- Styles: `src/lib/gui/panel.css`
- Design rules: [design-contracts.md](design-contracts.md)
- Tests: `src/lib/gui/model/__tests__/catalog.test.ts`,
  `src/lib/gui/model/__tests__/delay-suffix.test.ts`,
  `src/lib/gui/model/__tests__/chip-swatch.test.ts`,
  `e2e/tests/panel-interaction.spec.ts`, `e2e/tests/shell-navigation.spec.ts`,
  `e2e/tests/field-descriptions.spec.ts`, `e2e/tests/chip-swatches.spec.ts`,
  `e2e/tests/curve-icons.spec.ts`, `e2e/tests/touch.spec.ts`

Verified: 2026-12-10 — touch hardening re-verified against
`src/lib/gui/shell/pan-scroll.ts`, `src/lib/gui/panel.css`, `src/lib/gui/shell/shell.css` and
`e2e/tests/touch.spec.ts`; earlier 2026-11-28 — chip color fields re-checked against
`src/lib/gui/model/catalog.ts` (four slices + uniform → ten `swatchRole` fields;
`e2e/tests/chip-swatches.spec.ts` expects eight controls); earlier verification 2026-11-17 —
against `src/lib/gui/components/Segmented.svelte`,
`src/lib/gui/components/DragList.svelte`,
`src/lib/gui/components/dnd-list-context.ts`, `src/lib/gui/components/DraggableRow.svelte`,
`src/lib/gui/shell/dnd-session.svelte.ts`, `src/lib/gui/shell/dnd-drop.ts`,
`src/lib/gui/shell/dnd-ghost.ts`,
`src/lib/gui/components/FieldRenderer.svelte`, `src/lib/gui/components/Field.svelte`,
`src/lib/gui/components/field-desc-context.ts`, `src/lib/gui/panel.css`,
`src/lib/gui/shell/shell.css`,
`src/lib/gui/shell/pan-scroll.ts`, `src/lib/gui/model/catalog.ts`, `src/lib/gui/model/boolean-options.ts`,
`src/lib/gui/model/catalog-utils.ts`, `src/lib/stores/settings.svelte.ts` @ working tree (all
select-like fields render segmented; static booleans render as `bool` segments with the
Sichtbar/Verborgen or Aktiv/Inaktiv option sets and boolean import validation; the
same control is used by the guide drag rows and masthead custom-button rows, whose control
column sits outside the drag zone and whose list reflows through `DragList.svelte` while a
full-row ghost follows the pointer (the slot row stays at 40 %, no drop line); `bool` coerces absent dynamic-map values to the off option; no
Select component exists; single non-wrapping row —
inner `max-content` row with a `min-width: 100%` floor so options split free space equally while
they fit; overflow scrolls the `role="radiogroup"` track with hidden scrollbar and snap
proximity; the arrow pair exists only while `scrollWidth > clientWidth + 1`, pages by
`max(120, 0.8 × clientWidth)` and disables at 1 px ends; a left-button drag pans the track 1:1
after a 4 px threshold with pointer capture taken post-threshold, snap suspended while dragging
and a one-shot capture-phase click guard, so panning never selects — the shared
`src/lib/gui/shell/pan-scroll.ts` helper (mouse/pen drag; touch keeps native horizontal
scrolling and forwards a vertical-dominant swipe to the content scroller) also drives the
section-chip track; checked option reveals via
`chipRevealTarget` with an 8 px pad, instant on mount and animated afterwards; stacked
`labelSuffix` / numeric suffix line; uniform 40 px option min-height so suffix and single-line controls match
(the panel-interaction suite compares a suffix field against a plain field); no option subtitle
node — the mandatory field description lives in `Field.svelte` before the control and is wired
to the group's `aria-describedby` through the `FIELD_DESC_ID` context getter; option `descKey`s
are palette search metadata (see [field-model.md](field-model.md));
roving tab stop falls back to the first option; checked option uses the
`--yt-tweaks-state-selected` neutral 14 % layer plus a 1 px state edge, hover 10 %, pressed
20 %, focus ring `#f1f1f1` hugging the pill inside the 3 px gutter; the suffix dims to 80 %
opacity so 12 px hints stay at ~5:1 on the track; chip color fields declare
`swatchRole`, and `FieldRenderer` resolves an `OptionSwatch` through
`src/lib/gui/model/chip-swatch.ts` from the shared `src/lib/core/features/chip-colors.ts` presets plus the live
Hex leaf; `Segmented` renders it as a 14 px `aria-hidden` circle before the label with
striped (default), solid (preset) and custom-ring (live hex / black fallback) variants;
drag rows keep the control on the label line at every panel width — the control
column is the right half of the row (50 : 50), the label truncates instead, and the list
starts with the same 6 px gap it uses between rows; the drag list is a `DragList`
boundary that renders the post-drop preview order, keeps the dragged row at 40 % in its slot,
and follows the pointer with a full-row clone (control included); the clone strips the radio
group name so its checked state cannot couple with the live control; 2026-11-18 — ADR consolidation (links repointed, rules moved to design-contracts.md); 2026-11-22: `option.icon` renders a decorative 18 px stroke glyph before the label (`aria-hidden`, `has-icon` row layout), and only `dimWatched.stepIntensity` declares `CURVE_ICONS` (linear / root / cbrt); 2026-11-22: `labelSuffixKey` renders localized addenda through `t()` (precedence path → ms → key → literal) and unit addenda are literal `labelSuffix` values
