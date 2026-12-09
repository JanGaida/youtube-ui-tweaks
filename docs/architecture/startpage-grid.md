# Architecture: Startpage Grid Columns

> Overrides the number of video columns on YouTube's grid pages (home, subscriptions,
> channel) via the CSS variable `--ytd-rich-grid-items-per-row` on
> `ytd-rich-grid-renderer`, plus an inline JS pass so Polymer re-layouts reliably.
> The count is either fixed (static) or follows the window width (dynamic).
> Diagrams depict relationships, structure, and boundaries — no implementation details.

## Component Structure

```mermaid
flowchart TB
  subgraph GUI["gui/"]
    Cat["CategoryPage.svelte"]
    List["SectionList.svelte"]
    Renderer["FieldRenderer.svelte"]
    Seg["Segmented.svelte"]
    Step["Stepper.svelte"]
    Nav["categories.ts"]
  end

  subgraph Store["stores/"]
    S["settings store"]
    V["validation store"]
  end

  subgraph Core["core/ (framework-free)"]
    SG["startpage-grid.ts feature"]
    MIG["loadSettings() preset migration"]
  end

  subgraph DOM["YouTube grid pages"]
    Grid["ytd-rich-grid-renderer"]
    Skeleton["#home-container-media > .rich-grid-media-skeleton"]
  end

  Nav --> Cat
  Cat --> List
  List --> Renderer
  Renderer --> Seg
  Renderer --> Step
  Seg -->|setByPath startpage.columnsPreset| S
  Seg -->|setByPath startpage.columnMode| S
  Step -->|setByPath startpage.customColumns| S
  Step -->|setByPath startpage.baseWidth| S
  S -->|settings via ctx| SG
  S -->|revalidate| V
  SG -->|validate| V
  SG -->|css: grid variable + skeleton grid| DOM
  SG -->|run: inline setProperty| Grid
  SG -->|restore: removeProperty + marker| Grid
  MIG -->|saved startpage slice| S
```

## Column Count Resolution (Preset, Custom, Mode)

```mermaid
flowchart LR
  Preset["startpage.columnsPreset (enum)"]
  Mode["startpage.columnMode (static | dynamic)"]
  Preset -->|default| Native["no override (YT-native responsive)"]
  Preset -->|"1"–"10"| Fixed["base count via PRESET_COLUMNS map"]
  Preset -->|custom| Custom["customColumns, clamped [1,10]"]
  Custom -->|validator| Err["validation error when non-integer or outside [1,10]"]
  Mode -->|static| CSS["--ytd-rich-grid-items-per-row: N"]
  Mode -->|dynamic| Stairs["dynamicColumnRanges(baseN, baseWidth)"]
  Fixed --> CSS
  Fixed --> Stairs
  Custom --> CSS
  Custom --> Stairs
  CSS --> Inline["run(): inline style on ytd-rich-grid-renderer + marker"]
  Stairs -->|one media range per stair| MediaCSS["generated @media rules (grid + skeleton)"]
  Stairs --> Inline
  Inline -->|debounced resize| Inline
```

Why the inline pass exists alongside the stylesheet: YouTube's Polymer reads the grid
column count from the element's inline custom property, not from the computed
stylesheet value. A global `<style>` rule with `!important` does not reliably reach
Polymer's scoped property resolution, so SPA page switches and preset changes would
not re-layout. The inline `setProperty` triggers Polymer's property observer; the
MutationObserver (observer.ts) re-applies it on lazy-loaded grids and re-renders.
The write is idempotent: `applyColumnsInline` only touches the custom property and the
restore marker when the value actually differs, so observer re-runs do not invalidate
style/attribute state on an unchanged grid. The restore also detaches the debounced resize
listener (KON-3) — the kill-switch promises a clean state, so no inert listener stays behind;
the next active run re-attaches it.

## Dynamic Column Mapping (Item Size Stays Roughly Constant)

An item's width is `grid width / columns`; the thumbnail is 16:9, so the item height
follows the item width plus a roughly constant metadata block. A constant item size
therefore requires `columns` proportional to the width:

- Formula: `N(W) = clamp(round(baseN * W / baseWidth), 1, baseN)`.
- Derived step: one column less per `baseWidth / baseN` px below the reference width.
- Example 8 columns at 1920 px: 8 at 1800 px and above, 7 for 1560–1799, 6 for 1320–1559,
  5 for 1080–1319, 4 for 840–1079, 3 for 600–839, 2 for 360–599, 1 below 359.
- `baseWidth` is the window width at which the configured count applies — it is a setting,
  because a fixed reference would hide the chosen count on narrower windows.
- Floor is 1 column; the count never exceeds the configured base.
- Basis is the viewport width (media queries cannot observe an element). With the guide
  sidebar visible the grid is ~240 px narrower than the viewport, so every stair is
  offset by roughly one step. Known limitation, not a defect.
- `startpage.baseWidth` defaults to 1920 px. The generated `@media` ranges and the inline
  `--ytd-rich-grid-items-per-row` pass derive from the same helpers, so stylesheet and
  inline value cannot disagree.

```mermaid
flowchart TB
  Start["window resize or run pass"]
  Start --> Mode{"columnMode"}
  Mode -->|static| Base["resolveBaseColumns(s)"]
  Mode -->|dynamic| Width["viewport width W"]
  Width --> Calc["resolveDynamicColumns(baseN, baseWidth, W)"]
  Calc --> Apply["applyColumnsInline(n)"]
  Base --> Apply
  Apply --> Grid["--ytd-rich-grid-items-per-row inline + marker"]
  Ranges["dynamicColumnRanges(baseN, baseWidth)"] -->|css generation| Media["@media ranges for grid + skeleton"]
  Media -->|paint on resize| View["instant stair change"]
```

Integer quantization leaves a residual wobble of about `1/n` per stair (the item width
jumps up when a column drops), which is the intended "constant height, occasional item
drop-out" behavior. There is no hysteresis: a 1 px wiggle at a stair boundary flips the
count.

## Skeleton Sync (No Reflow on Load)

```mermaid
flowchart TB
  Rules["startpageGridCss() rules"]
  GridVar["ytd-rich-grid-renderer { --ytd-rich-grid-items-per-row: N }"]
  SkelGrid["#home-container-media { display:grid, repeat(N, minmax(0,1fr)) }"]
  SkelItem[".rich-grid-media-skeleton { width:auto, flex:none }"]
  Rules --> GridVar
  Rules --> SkelGrid
  Rules --> SkelItem
  SkelGrid -->|"placeholder cards match the loaded grid's column count"| NoJump["no size jump when content loads"]
```

In dynamic mode both the grid-variable rule and the skeleton-grid rule are wrapped in
the same `@media` ranges (one pair per stair); only the skeleton-card width override
stays outside the media blocks.

## Preset Migration (loadSettings)

Saved adjective presets from the earlier iteration (`small`/`large`/`xlarge`) map to
their numeric equivalents (`"2"`/`"4"`/`"5"`) once on load; `"default"`, `"custom"`,
and `customColumns` pass through untouched. `columnMode` and `baseWidth` need no
migration: the schema-driven merge fills them from `DEFAULT_SETTINGS` (`static` / `1920`),
so existing installs keep their fixed count.

## Scope Boundaries

```mermaid
flowchart TB
  subgraph Supported["Supported"]
    A1[home / subscriptions / channel pages]
    A2[Fixed column count 1-10 via preset]
    A3[Custom numeric column count 1-10]
    A4[Skeleton placeholder column sync]
    A5[Migration of legacy adjective presets]
    A6[Dynamic column scaling from a reference width]
    A7[Static/dynamic mode per install]
  end

  subgraph Deliberately["Deliberately not supported"]
    B1[Per-preset hardcoded breakpoint tables - the formula expresses the same stairs]
    B2[Configurable minimum column count - floor is 1, the formula's natural bound]
    B3[Stateful hysteresis at stair boundaries - media ranges cannot be stateful]
    B4[Container-query or grid-element-width basis - viewport basis keeps CSS and JS in sync]
    B5[Item width/height fixing - fixHeightByColumns removed, did not behave as desired]
    B6[Shelf items - only real video lockups are affected by the grid variable]
    B7[Watch page - different layout, no rich grid]
  end

  subgraph Kept["Kept by explicit human decision"]
    C1[customColumns stepper - visible only while the preset is custom]
  end
```

## References

- Feature: `src/lib/core/features/startpage-grid.ts`
- Settings: `src/lib/core/settings.ts`
- GUI: `src/lib/gui/model/catalog.ts`
- Design rules: [design-contracts.md](design-contracts.md)
- Tests: `src/lib/core/__tests__/startpage-grid.test.ts`, `src/lib/core/__tests__/startpage-migration.test.ts`
- Related docs: `docs/architecture/feature-registry.md`, `docs/architecture/gui-navigation.md`,
  [stepper.md](stepper.md)

Verified: 2026-12-07 — the resize listener is detached in the restore (KON-3). Still valid as
of 2026-11-29 — S6: `applyColumnsInline` is idempotent (writes only on a value change).
Earlier: 2026-11-17 — against `src/lib/core/features/startpage-grid.ts`
(`resolveBaseColumns`, `resolveDynamicColumns`, `dynamicColumnRanges`, media-range CSS,
debounced inline resize sync, `baseWidth` validation), `src/lib/core/settings.ts`
(`GridColumnMode`, `columnMode`/`baseWidth` defaults, preset migration unchanged),
`src/lib/gui/model/catalog.ts` (custom stepper `visibleWhen`, mode/baseWidth fields; the
`customColumns` stepper renders no unit cell, `baseWidth` keeps a decorative `px` cell —
see [panel-theme.md](panel-theme.md)), `src/lib/gui/components/FieldRenderer.svelte`,
`src/lib/gui/components/Stepper.svelte` @ working tree; 2026-11-18 — ADR consolidation
(links repointed, rules moved to design-contracts.md)
