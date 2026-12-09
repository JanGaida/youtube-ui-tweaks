# Architecture: Settings Field Model

> Declarative catalog that drives the v12 settings shell: start page, section chips, command
> palette, dependency hints and import validation. Diagrams depict relationships, structure,
> and boundaries — no implementation details.

## Component Structure

```mermaid
flowchart TB
  subgraph Model["gui/model/"]
    Types["field.types.ts<br/>FieldDef / SectionDef / Catalog"]
    Catalog["catalog.ts<br/>CATALOG: Record<CategoryId, CatalogSection[]>"]
    Utils["catalog-utils.ts<br/>dependencies, description keys, import validation"]
  end

  subgraph Consumers["Consumers"]
    List["components/SectionList.svelte"]
    Field["components/FieldRenderer.svelte"]
    Palette["shell/Palette.svelte"]
    Section["components/Section.svelte"]
    Shell["shell/StartPage.svelte / CategoryPage.svelte"]
    Data["shell/DataSurface.svelte"]
  end

  subgraph Sources["Sources of truth"]
    Settings["core/settings.ts<br/>DEFAULT_SETTINGS + Settings types"]
    Cats["navigation/categories.ts<br/>category + section labels"]
    I18n["gui/i18n-translations.ts<br/>label/option/description keys"]
    Guide["core/features/guide-groups.ts<br/>GUIDE_GROUPS"]
  end

  Catalog --> Types
  Catalog --> Cats
  Catalog --> Guide
  Utils --> Catalog
  Utils --> Settings
  List --> Catalog
  List --> Utils
  Field --> Types
  Palette --> Catalog
  Palette --> I18n
  Section --> Utils
  Shell --> Utils
  Data --> Utils
  List --> I18n
```

## Field and Section Model

| Element                                             | Purpose                                                                                                                                                                                              |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `FieldDef.path`                                     | Settings dot-path (`styling.titleSize`, `guide.entries.hidden.home`, …)                                                                                                                              |
| `FieldDef.kind`                                     | `select`, `segmented`, `text`, `stepper`, `slider`, `custom`                                                                                                                                         |
| `FieldDef.descKey`                                  | Optional description override; otherwise `fielddesc.<path>` (mandatory for non-drag rows)                                                                                                            |
| `FieldDef.options`                                  | Value + i18n label/description keys; `optionSource` for dynamic locale/log-level lists                                                                                                               |
| `FieldDef.swatchRole`                               | Optional `active`/`inactive` role for decorative chip-color swatches; colors come from `src/lib/core/features/chip-colors.ts` (swatch anatomy in [segmented-control.md](segmented-control.md))       |
| `FieldDef.num`                                      | Store a select/segmented option as a number (e.g. the autosave delay steps)                                                                                                                          |
| `FieldDef.bool`                                     | Store a segmented option as a boolean (`"true"` / `"false"`); mutually exclusive with `num`                                                                                                          |
| `FieldDef.pluralPath`                               | Second text path of a paired input (singular + optional plural); counts as a covered leaf                                                                                                            |
| `FieldDef.unitPath`                                 | Settings path storing a stepper's active unit (display or storage); counts as a covered leaf (notation in [panel-theme.md](panel-theme.md), width units in [watch-secondary.md](watch-secondary.md)) |
| `FieldDef.unitAlternatives`                         | Display-only units a stepper may switch to (`{ unit, factor }`); storage stays canonical (see [panel-theme.md](panel-theme.md))                                                                      |
| `FieldDef.unitMode` / `units`                       | `storage` steppers store the number in the active unit and cycle through the real `units` list (e.g. px/rem/vw) — see [watch-secondary.md](watch-secondary.md)                                       |
| `FieldDef.visibleWhen` / `disabledBy` / `dependsOn` | Declarative render/block/inactive rules — `disabledBy` blocks when matched, `dependsOn` inactivates when unmatched (ADR 0048)                                                                        |
| `FieldDef.effect`                                   | Immediate side effect (`tweaks`, `anonymize`, `logLevel`)                                                                                                                                            |
| `SectionDef.toggleKey`                              | Section enable switch (header) — must be a real, feature-consumed boolean                                                                                                                            |
| `SectionDef.toggleKey` (`zones.*`)                  | Zone switch of a `video-item` card area; one per section, defaults `true`                                                                                                                            |
| `SectionDef.toggleInverted`                         | Switch ON = stored `false` (e.g. `guide.entries.groups.hidden.<id>` → group visible)                                                                                                                 |
| `SectionDef.toggleLabelKey`                         | i18n key for the switch's accessible name (fallback: section title)                                                                                                                                  |
| `SectionDef.disabledBy`                             | Group super-switch / master gate: body disabled while the rule matches (ADR 0048)                                                                                                                    |
| `SectionDef.visibleWhen`                            | Section is only rendered while the rule matches — hidden cards also disappear from the chip index, scroll spy, start-page count and palette                                                          |
| `SectionDef.extraPaths`                             | Order arrays and other non-field paths (import-validation special cases)                                                                                                                             |
| `SectionDef.customId`                               | Reserved for bespoke section renderers (currently unused)                                                                                                                                            |

## Render Pipeline

```mermaid
sequenceDiagram
  participant List as SectionList.svelte
  participant Catalog as CATALOG
  participant Utils as catalog-utils.ts
  participant Field as FieldRenderer.svelte
  participant Control as Switch/Segmented/Stepper/Slider/TextInput
  participant Store as settings store

  List->>Catalog: sections for category
  List->>Utils: visibleSections(catId, settings)
  List->>Utils: isSectionBodyDisabled(section, settings)
  List->>Field: field + disabled
  Field->>Utils: getFieldDescKey(field.path)
  Field->>Field: visibleWhen / dependsOn / effect
  Field->>Control: kind mapping + labels/options
  Control->>Store: getByPath(path) / setByPath(path, value)
  Store-->>List: reactive settings
```

- Standard categories (`video-item`, `feed-chips`, `startpage`, `watch-page`,
  `ads-promotions`) render exclusively from the catalog.
- Bespoke categories (`menubar`, `guide-sidebar`, `system`) keep their dedicated tab
  components for drag lists/debug tools; their paths are still cataloged for palette search and
  import validation. The guide group sections are generated from `GUIDE_GROUPS` (single source
  for entry/group ids).
- Section toggles (toggle-1) are **real gates only**: `toggleKey` must be a
  persisted boolean that the segment's feature actually consumes. No switch is declared for
  visual symmetry; `system` and `about` sections carry none, and guide sections without their
  own gate depend on `guide.enabled` via `disabledBy`. `toggleInverted` flips the switch for
  hide-semantics gates (guide groups); `toggleLabelKey` supplies the switch's accessible name.
  The palette indexes `toggleKey` and `toggleLabelKey` alongside the fields.
- The `video-item` sections are **card zones**: `zones.{thumbnail,badges,metaRow,stats}`
  plus the existing `styling.enabled` for typography. A zone switch gates several feature
  slices at once; the former per-feature booleans render as `Aktiv/Inaktiv` rows inside the
  zone. `Feature.areaKey` (registry skip) covers single-purpose features; the two shared
  features (`text-shorten`, `grid-styling`) gate their zones in code.
- Section visibility (`SectionDef.visibleWhen`) is a **render gate**, not a disable gate: a
  hidden card is not rendered and is also dropped from the category chip index, the scroll spy
  and the palette, so every navigation surface lists exactly the
  cards that exist. It drives the Filter-Chips scope switch (four per-surface cards vs. one
  uniform card, see [feed-chips.md](feed-chips.md)). `toggleKey` + `visibleWhen` combine: the switch lives in the card
  header and only exists while the card is rendered.
- Multi-state group gates (e.g. `ads.<group>.mode`) are **enum segmented fields**, not
  `toggleKey`: an all-mode hides the dependent rows through `FieldDef.visibleWhen` (render gate),
  never by disabling the body. The stored per-item flags remain the granular state; the feature
  resolves the effective value (`adsHides`) — virtual overwrite, see [ads-hide.md](ads-hide.md).
- Control mapping rule (v12): **every** select-like field (`kind: select` and
  `kind: segmented`) renders as a single-row segmented control with native radios that scrolls
  horizontally with an arrow pair on overflow (single-row segmented anatomy in
  [segmented-control.md](segmented-control.md)). Unit-bearing numeric values are
  `kind: stepper` with `min`/`max`/`step`/`unit` (e.g. `styling.avatar.margin` in rem,
  `textShorten.icons.sizeEm` in em, `styling.masthead.searchWidthPct` in vw,
  `watchSecondary.width` and `scrollToast.sizeCustom` in px/rem/vw); `max` may be omitted for
  an unbounded field; stepper rows
  stack label → description → control like select rows and use the segmented material
  (stepper material in [panel-theme.md](panel-theme.md)). Counts without a unit keep the Stepper without `unit`
  (`startpage.customColumns`); continuous ranges → Slider
  (e.g. `system.anonymizeBlur`, `gui.backdropOpacity`). Semantic presets (spacing steps, size
  graduation, opacity/animation/delay steps) stay segmented so the named
  step keeps its meaning (ADR 0006). Field-level booleans are `kind: segmented` with
  `bool: true` (`Sichtbar`/`Verborgen` or `Aktiv`/`Inaktiv`) and use the same full-width
  stacked control. The guide drag-row entries use the same segmented visibility control inside
  their card rows ([segmented-control.md](segmented-control.md)); the group-order row has no
  control — the section header switch owns that gate (see [guide-sidebar.md](guide-sidebar.md)).
  Boolean copy: labels are nouns, descriptions name both states of the setting.
  Panel position/size is UI state, not a catalog field (see [gui-navigation.md](gui-navigation.md)).
- The `debug.report` row is the only `kind: "custom"` field rendered by the bespoke System tab:
  a secondary `--sm` button with the Material `contentCopy` glyph; ok/empty/failure feedback is
  delivered through the panel toast instead of an inline status line.
- Field descriptions: every non-drag row renders exactly one description via `Field.svelte`
  (label → description → control, in DOM and visual order). `catalog-utils.getFieldDescKey(path)`
  resolves an explicit `descKey` override or the deterministic `fielddesc.<path>` key; the
  catalog test requires a unique, translated key per non-drag field. Drag-list rows (masthead
  custom buttons, guide entries) are the documented exception.
- Option metadata: `labelSuffix` is the pill's secondary line (size, spacing or unit hints).
  Three further sources feed that line: `labelSuffixMs` for a fixed millisecond value formatted
  as localized seconds (`(0,5s)` / `(0.5s)`, used by the preview-delay presets and System
  autosave), `labelSuffixKey` for localized copy (`optsuffix.*`, e.g. `(eine Zeile)`), and
  `labelSuffixPath` for a LIVE numeric settings value (the custom preview-delay option, which
  updates with the stepper). Precedence: path → ms → key → literal.
  `descKey` is **search metadata only**: the segmented control no longer renders an option
  subtitle, and the palette indexes the text together with section and field descriptions. Option
  suffix and description coverage stays homogeneous per field (guarded by the catalog test). `icon` is an
  optional decorative single-path glyph rendered before the label (`aria-hidden`; the label stays
  the option text). Only `dimWatched.stepIntensity` declares icons today — `CURVE_ICONS` from
  `src/lib/gui/icons.ts` ([segmented-control.md](segmented-control.md)).
- Chip color swatches: `swatchRole` marks the four chip color fields. `FieldRenderer` resolves
  each option through `src/lib/gui/model/chip-swatch.ts`, which reads the shared preset maps plus the
  live `${path}Hex` value; `Segmented` renders the result as a decorative `aria-hidden` circle
  before the label (swatch anatomy in [segmented-control.md](segmented-control.md)). Other fields render no swatch.
- Paired text fields (`kind: "text"` + `pluralPath`): one row owns two leaves (singular =
  `path`, optional plural = `pluralPath`), rendered as two inputs by `FieldRenderer`. The
  catalog test counts both paths as covered leaves and import validation resolves the plural
  path to the same field metadata. Date abbreviations use this for `dateFormats.*` +
  `dateFormats.*Plural` (see [text-shorten.md](text-shorten.md)).

## Dependencies and Import Validation

```mermaid
flowchart LR
  Catalog["CATALOG<br/>visibleWhen / disabledBy / dependsOn"] --> Rule["ruleMatches()"]
  Settings["Settings object"] --> Rule
  Rule --> Renderer["SectionList / FieldRenderer<br/>disabled + hint"]
  Import["DataSurface import preview"] --> Validate["validateFieldValue<br/>(options, min/max, hex)"]
  Validate --> Merge["deepMergeSettings(DEFAULT_SETTINGS, parsed)"]
  Merge --> Store["store.importJson<br/>(full restore pass + save)"]
```

- Dependencies are declarative and evaluated against the live settings object; the catalog
  never owns persistence state.
- `ruleMatches()` is the single evaluator. `visibleWhen` renders when it matches, `dependsOn`
  allows/inactivates when it matches (hint otherwise), and `disabledBy` blocks when it matches.
  Consumers must not negate the result again (ADR 0048 — the inverted negation left every affected
  section permanently inert; originally observed on the ads cards). Section bodies resolve through
  `catalog-utils.isSectionBodyDisabled(section, settings)`, which combines the header switch
  (`toggleKey`, honoring `toggleInverted`) with `disabledBy`.
- Dependencies compose with `anyOf`: a list under `anyOf` matches when ANY branch matches (OR
  composition), never by negating an AND. Use it where a hint legitimately applies to
  alternative settings.
- Bespoke tabs mirror their catalog rules: `SystemTab.svelte` renders `system.anonymizeBlur`
  only while `system.anonymize` is on (`visibleWhen` with `truthy`) and `debug.report` only at
  `debug.logLevel === "debug"` (`visibleWhen` with `equals`). Hidden rows keep their palette
  index; a jump falls back to the section anchor (see [gui-navigation.md](gui-navigation.md)).
- Import validates each leaf before applying: invalid leaves fall back to defaults, unknown
  keys are ignored and explained in the preview. Type rules mirror storage: text-valued
  `select`/`segmented` accept strings only; numeric (`num`) selects/segments accept finite
  numbers only; `kind: "custom"` widgets are UI-only and report `unknownKey` when the path has
  no `DEFAULT_SETTINGS` leaf (the merge would drop it). `store.importJson()` then revalidates,
  performs the full restore pass and re-applies the kill-switch/anonymize layers.
- The catalog no longer powers dirty dots/counters or section resets. The persistence UX
  (status line, refresh, session undo) and the System card reset live in `gui/` and are
  documented in [autosave.md](autosave.md) and [gui-navigation.md](gui-navigation.md).

## Parity Contract

- Every `DEFAULT_SETTINGS` leaf must be reachable through exactly one field (incl. a paired
  `pluralPath`), section toggle or `extraPath` (dynamic maps and custom fields are documented
  exceptions).
- Every field label, description (explicit `descKey` or derived `fielddesc.<path>`), option
  label/description and group key must exist in both `de` and `en` dictionaries.
- Every non-drag field must have exactly one description key; drag-list paths are the explicit
  exception.
- Every static boolean field is `kind: "segmented"` with `bool: true` and exactly the option
  values `false`/`true`; the guide visibility rows use the same model, and `kind: "switch"` no
  longer exists ([segmented-control.md](segmented-control.md)).
- Unit-bearing dimension values are stored as numbers and rendered by `kind: "stepper"` with a
  `unit`; the feature appends the unit when building CSS/inline styles. The seven rem
  steppers (three typography fields + four spacing fields) also declare `unitPath` +
  `unitAlternatives` (`px`, factor 10): only the panel notation switches, storage stays rem
  ([panel-theme.md](panel-theme.md), [grid-styling.md](grid-styling.md)). The custom unit-gap
  steppers (`viewsGapPx`/`dateGapPx`) are plain single-unit `px` steppers rendered via
  `visibleWhen` directly below their gap enum.
- Shared rem migration: stored rem strings convert at `1 rem = 10 px`, values carrying an
  invalid unit are dropped, and the same migration path runs for load, import, remote adopt
  and preview.
- Storage-unit steppers declare `unitMode: "storage"`, a `units` list and `unitPath`: the
  number is stored in the active unit, and a unit switch converts it through px/viewport
  (see [watch-secondary.md](watch-secondary.md),
  [scroll-toast.md](scroll-toast.md)). `unitMode` defaults to `display`, so existing fields
  need no opt-in. Two fields use it: `watchSecondary.width` (px/rem/vw, unbounded, `0` hides
  the column) and `scrollToast.sizeCustom` (px/rem/vw, 1–96 in the active unit).
- Every `unitPath` resolves to a persisted string leaf, exists only together with
  `unitAlternatives` or a storage `units` list, and counts as a covered settings leaf.
- No duplicate setting paths; every catalog section must match `categories.ts` order.
- Every section `toggleKey` must resolve to a persisted boolean in `DEFAULT_SETTINGS`, must
  not also appear as a field of the same section, and must be a gate its feature consumes.
  `system` and `about` declare no section toggles; every `guide-sidebar` section
  either owns a toggle or depends on `guide.enabled`.
- Enforced by `src/lib/gui/model/__tests__/catalog.test.ts` (runs in `npm test`).

## Scope Boundaries

```mermaid
flowchart TB
  subgraph Supported["Supported"]
    S1[All existing settings paths exposed]
    S2[Palette search over labels, descriptions, options and settings keys]
    S3[Dependency disable/visibility hints]
    S4[Import validation with per-key reasons]
  end
  subgraph NotSupported["Deliberately not supported"]
    N1[Search over settings values or page text]
    N2[Free-form field definition at runtime]
    N3[Per-field undo history]
    N4[Schema changes without DEFAULT_SETTINGS + validator + i18n]
  end
```

## References

- Model: `src/lib/gui/model/field.types.ts`, `src/lib/gui/model/catalog.ts`,
  `src/lib/gui/model/boolean-options.ts`, `src/lib/gui/model/catalog-utils.ts`,
  `src/lib/gui/model/option-sources.ts`, `src/lib/gui/model/chip-swatch.ts`
- Shared chip colors: `src/lib/core/features/chip-colors.ts`
- Sources: `src/lib/core/settings.ts`, `src/lib/gui/navigation/categories.ts`,
  `src/lib/gui/i18n-translations.ts`, `src/lib/core/features/guide-groups.ts`
- Consumers: `src/lib/gui/components/SectionList.svelte`,
  `src/lib/gui/components/FieldRenderer.svelte`, `src/lib/gui/components/Section.svelte`,
  `src/lib/gui/components/Field.svelte`, `src/lib/gui/components/field-desc-context.ts`,
  `src/lib/gui/shell/Palette.svelte`, `src/lib/gui/shell/DataSurface.svelte`,
  `src/lib/gui/shell/StatusBar.svelte`
- Tests: `src/lib/gui/model/__tests__/catalog.test.ts`,
  `e2e/tests/shell-navigation.spec.ts`, `e2e/tests/field-descriptions.spec.ts`
- Decisions: [ADR 0006 — preset enums](../adr/0006-preset-enums-over-freeform-css-inputs.md),
  [ADR 0016 — debounced autosave with session snapshot](../adr/0016-debounced-autosave-with-session-snapshot.md)
- Design rules: [design-contracts.md](design-contracts.md)

Verified: 2026-11-29 — against `src/lib/gui/model/field.types.ts` (`pluralPath` pair,
`unitPath`/`unitAlternatives`/`unitMode`/`units`),
`src/lib/gui/model/catalog.ts`, `src/lib/gui/model/catalog-utils.ts`,
`src/lib/gui/model/stepper-math.ts`, `src/lib/gui/model/stepper-units.ts`, `src/lib/gui/model/option-sources.ts`,
`src/lib/core/settings.ts` (`DEFAULT_SETTINGS`, `GuideSettings`, `WatchChipsSettings`,
`WatchSecondarySettings`, `ChipColorMode`, `autosaveDelayMs`, spacing migration),
`src/lib/gui/navigation/categories.ts`,
`src/lib/gui/i18n-translations.ts`, `src/lib/gui/components/SectionList.svelte`,
`src/lib/gui/components/FieldRenderer.svelte`, `src/lib/gui/components/Field.svelte`,
`src/lib/gui/components/Stepper.svelte`, `src/lib/gui/components/TextInput.svelte`,
`src/lib/gui/components/field-desc-context.ts`,
`src/lib/gui/components/Section.svelte`, `src/lib/gui/shell/Palette.svelte`,
`src/lib/gui/shell/palette-search.ts`, `src/lib/gui/shell/DataSurface.svelte` @ working tree (parity tests green; all leaves covered
incl. the numeric autosave-delay segmented field; all select-like fields render segmented;
unit-bearing dimensions — title/meta size + meta spacing (rem), avatar margin + three masthead
spacings (rem), the meta-icon size (em), search width (vw), grid base width (px), secondary-column
width (px/rem/vw, unbounded, `0` hides), custom gap px — are numeric steppers
with a visible unit cell, while
semantic presets stay segmented; the secondary-column width stores its active unit
and cycles px → rem → vw with converted values (see [watch-secondary.md](watch-secondary.md)); the seven rem steppers declare
`unitPath`/`unitAlternatives` (px, factor 10) and the catalog test pins them as the only ones,
with `unitPath` counted as a covered leaf — the panel notation switches while storage stays rem
— see [panel-theme.md](panel-theme.md);
static booleans render as `bool` segments (`VISIBILITY_OPTIONS` = Sichtbar/Verborgen for
hide-semantics paths, `SHOW_OPTIONS` = Sichtbar/Verborgen for positive `show*`/`*Icon` paths,
`STATE_OPTIONS` = Aktiv/Inaktiv) — including the guide drag-row entries;
a positive field bound to `VISIBILITY_OPTIONS` displays and writes the inverted state
(see [guide-sidebar.md](guide-sidebar.md)); the views icon is a three-state enum (`standard`/`auge`/`hidden`,
`VIEWS_ICON_MODES`) instead of a boolean so native passthrough and full suppression stay
distinct — ADR 0006;
`kind: "switch"` no longer exists ([segmented-control.md](segmented-control.md));
every non-drag field has one description resolved by `getFieldDescKey` — explicit `descKey` or
`fielddesc.<path>` — and the catalog test enforces uniqueness and de/en coverage; option
`labelSuffix`/`labelSuffixKey`/`descKey` coverage is homogeneous per field, option descriptions
are search-only;
the catalog is persistence-agnostic — no dirty counters or section resets; panel
geometry is UI state, not a catalog field (see [gui-navigation.md](gui-navigation.md)); select-like controls render single-row
with scroll arrows on overflow ([segmented-control.md](segmented-control.md)); section toggles are declared only for real,
feature-consumed gates (`toggleInverted` for hide-semantics, `toggleLabelKey` for the
accessible name), `system`/`about` stay toggle-free and every guide section owns a gate or
depends on `guide.enabled`; `disabledBy` blocks when the rule matches (single
`ruleMatches` evaluator, section bodies via `isSectionBodyDisabled`; consumers never negate) —
ADR 0048; the five menubar cards own the per-segment masthead
gates (see [masthead.md](masthead.md)); the System status section was removed from the catalog and category list
when live diagnostics moved to the About surface — the catalog/section sync test covers the
removal ([gui-navigation.md](gui-navigation.md)); date units are paired text fields (`pluralPath`, [text-shorten.md](text-shorten.md)) and both unit
gaps render as segmented controls; `swatchRole` on the four chip color fields drives decorative
`OptionSwatch`es via `src/lib/gui/model/chip-swatch.ts`, sourced from the shared
`src/lib/core/features/chip-colors.ts` maps and the live `${path}Hex` leaf (swatch anatomy in
[segmented-control.md](segmented-control.md));
positive presence booleans (`guide.showFooter`/`showMoreButton`,
`textShorten.icons.dateIcon`) use `SHOW_OPTIONS` (true = visible) while hide-semantics
paths keep `VISIBILITY_OPTIONS`, pinned by `src/lib/gui/__tests__/catalog-boolean-options.test.ts`
(see [guide-sidebar.md](guide-sidebar.md)); the views icon is a tri-state enum (`standard`/`auge`/`hidden`) pinned by the
same test; verified 2026-11-18
against `src/lib/gui/model/boolean-options.ts`, `src/lib/core/settings.ts` (`VIEWS_ICON_MODES`))
— the three chip-icon em steppers were removed (see [auto-sync-badge.md](auto-sync-badge.md)); `textShorten.icons.sizeEm` is the only
remaining em stepper; the two badge mode selects are the only badge fields; 2026-11-18 — ADR
consolidation (links repointed, rules moved to design-contracts.md); 2026-11-22: `FieldOption.icon`
renders as a decorative `aria-hidden` glyph through `Segmented.svelte`, and
`dimWatched.stepIntensity` declares the three `CURVE_ICONS` paths (`src/lib/gui/icons.ts`);
2026-11-22: the field controls expose `data-field={path}` as the palette jump anchor
(`Segmented`, `Stepper`, `Slider`, `TextInput`; the custom `debug.report` button carries its
own attribute, drag rows resolve to `.yt-tweaks-dnd-row`) — see [gui-navigation.md](gui-navigation.md);
2026-11-22: `labelSuffixKey` resolves localized option addenda through `t()` (`optsuffix.*`),
precedence path → ms → key → literal, used by meta line layout and the decimals off option;
2026-11-22: the ads group gates are enum `mode` fields (`show`/`hide`/`granular`) with dependent
rows hidden through `visibleWhen` and effective flags resolved by `adsHides` (virtual overwrite; no
`toggleKey`/`disabledBy`) — see [ads-hide.md](ads-hide.md); 2026-11-22: `system.anonymizeBlur`
uses `visibleWhen` on `system.anonymize` (was `disabledBy`) and `debug.report` is debug-only
(`visibleWhen` on `debug.logLevel`); the report button is a `--sm` secondary action with a
`contentCopy` icon and toast feedback (the `logging.debugHint` key was removed); 2026-11-22:
the palette searches field keys (`path`/`pluralPath`/`unitPath`) and resolves an exact key or
a catalog-wide unique leaf to the owning field row (see [gui-navigation.md](gui-navigation.md));
2026-11-28: `scrollToast.sizeCustom` added as the second storage-unit stepper (px/rem/vw,
1–96 in the active unit, `unitPath` = `scrollToast.sizeCustomUnit`) — see
[scroll-toast.md](scroll-toast.md); 2026-11-28: three elevation `segmented` fields added —
`scrollToast.surface`, `scrollToast.shadow` and `scrollToast.shadowSize`; `color`/`colorHex`
are hidden via `visibleWhen` while `surface` is `off`, and `shadowSize` is hidden while
`shadow` is `off` — see [scroll-toast.md](scroll-toast.md); 2026-11-29: import validation
mirrors the stored types (text selects reject numbers, numeric selects reject strings/non-
finite values, UI-only `custom` widgets without a default leaf report `unknownKey`); unit
tests cover the number/string/custom cases.
