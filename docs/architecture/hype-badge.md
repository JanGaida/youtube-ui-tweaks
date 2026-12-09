# Architecture: Hype-Ranking-Badge Feature

> Grid-item "Platz N im Hype-Ranking" badge handling: keep it native, hide it, or clone its
> icon into the thumbnail duration chip (row hidden). Active on home, subscriptions, channel,
> search results and watch recommendations (same lockup structure).
> Diagrams depict relationships, structure, and boundaries — no implementation details.

## Component Structure

```mermaid
flowchart TB
  subgraph GUI["gui/"]
    Cat["model/catalog.ts (section badges)"]
    List["components/SectionList.svelte"]
  end

  subgraph Store["stores/"]
    S["settings.svelte.ts"]
  end

  subgraph Core["core/ (framework-free)"]
    FEAT["features/hype-badge.ts feature"]
    Mod["hype-badge.ts (glyph, DOM move, CSS)"]
    DChip["duration-chip.ts (shared chip lookup)"]
    FEAT -->|"run: processHypeBadge"| Mod
    FEAT -->|"restore: restoreHypeBadge"| Mod
    FEAT -->|"css: chip gap + white em-sized icon"| YTStyle["&lt;style&gt; (registry-driven)"]
    Mod -->|"getDurationChip / getItemHost"| DChip
    Mod -->|"glyph lookup: two verified path prefixes"| ROW["metadata badge row"]
    Mod -->|"clone .ytBadgeShapeIcon before .ytBadgeShapeText"| DOM["thumbnail duration chip"]
    Mod -->|"inline display:none on the badge row"| ROW
  end

  List -->|"setByPath"| S
  S -->|"settings via ctx"| FEAT
  Cat --> List
```

## Mode Resolution

```mermaid
flowchart LR
  Mode["hypeBadge.mode"] -->|standard| Native["no mutation (YT-native)<br/>bails BEFORE the<br/>document-wide glyph scan"]
  Mode -->|hidden| Hide["inline display:none !important<br/>on the metadata badge row"]
  Mode -->|integrated| Move["hide badge row + clone<br/>.ytBadgeShapeIcon into the<br/>thumbnail duration chip"]
  Move --> CSS["CSS: chip gap 4px, clone white,<br/>root + inner px box sized in em"]
  Move -->|"no duration text"| Retry["row stays visible, no marker<br/>next observer pass retries"]
```

**Badge identification keys on the glyph, not the classes or the label.** The metadata row
(`.ytContentMetadataViewModelMetadataRow`, 2026-08 capture: `…MetadataRowMetadataRowWrap`;
2026-11: `…RowWrap`) and the badge host (`.ytContentMetadataViewModelBadge`) are shared with
every other metadata badge, and the label is localized ("Platz 12 im Hype-Ranking"). The pass
therefore resolves rows from YT's native hype glyph inside
`.ytContentMetadataViewModelBadge .ytBadgeShapeIcon svg path[d^=…]`. Two glyphs are verified:
`M5.435 1.41…` (12×12 star, captured fixtures) and `M10.373 1.52…` (24×24 sparkle, live DOM
2026-11-18). A new glyph disables the pass (no mutation) instead of touching a foreign badge;
add the verified prefix to `HYPE_GLYPH_PREFIXES` when a capture shows one.

**Duration chip target (shared contract, `src/lib/core/duration-chip.ts`)**: the chip is a
`badge-shape` inside `yt-thumbnail-bottom-overlay-view-model`; its `.ytBadgeShapeText` carries
the duration (`15:38`, `1:02:03`). The item host (`.ytLockupViewModelHost` /
`ytd-rich-item-renderer`) contains both the thumbnail and the metadata badge row. The overlay
host is right-anchored and the chip is natively `display:flex; align-items:center`, so the
in-flow icon clone grows the pill leftwards while the duration text keeps its exact x/y. The
chip `display` is never overridden — only `gap:4px` is added, matching the auto-sync badge
(see [auto-sync-badge.md](auto-sync-badge.md)). With every chip consumer active
the visible order is `[auto-sync icon] [hype icon] [streamed antenna] [duration]` — each
feature inserts directly before `.ytBadgeShapeText` in registration order, and none
suppresses another.

**Icon size is forced on two nodes**:
the clone root and its inner box `div`. YouTube renders that box with an inline `width/height`
in px (12px star, 24px sparkle), so sizing only the wrapper would leave the icon at its native
size. Both are fixed at the duration text's `1em` line box
(`DURATION_CHIP_ICON_SIZE_EM`); there is no size setting.

**Duration-text gate and failure path**: only `.ytBadgeShapeText` values matching a duration
pattern are accepted (`duration-chip.ts`). LIVE/upcoming badges and lazy overlays leave the
row visible and unmarked, so the next observer pass retries; a half-applied state (row hidden,
no icon) is never marked.

**Liveness check**: YouTube may re-render the thumbnail chip independently of the metadata
row. An `integrated` marker without a live clone in the item host is treated as stale: marker
and inline hide are cleared and the move is reapplied on the same pass.

**Restore**: `restoreHypeBadge` clears the inline `display` and the marker
`data-yt-tweaks-hype-moved` on every processed row, then removes all `.yt-tweaks-hype-icon`
clones. The kill-switch (`restoreAll`) reaches it through the feature registry, no page
context required.

**Deliberate duplicate, not a shared factory**: the move/retry/marker mechanics mirror
`src/lib/core/badge.ts` (auto-sync). The two features identify different glyphs and own
separate markers/classes; the extraction into a parameterized factory is recorded as a
follow-up so the freshly stabilized auto-sync path stays untouched.

## Scope Boundaries

```mermaid
flowchart TB
  subgraph Supported["Supported (home, subscriptions, channel, search, watch)"]
    A1[standard mode - no mutation, no scan]
    A2[hidden mode - inline display:none !important]
    A3[integrated - star icon inside the pill; pill grows left, duration text keeps its x/y]
    A4[fixed 1em icon size — follows the duration text row, no size control]
    A5[both verified glyphs - 12px star and 24px sparkle]
    A6[stale-marker recovery after chip re-render]
    A7[foreign badge rows - same classes, different glyph - never touched]
    A8[coexistence with the auto-sync icon and the streamed antenna in one chip]
  end

  subgraph NotSupported["Deliberately not supported"]
    B1[Rank number inside the chip - icon only, the rank stays in the native badge text]
    B2[Two badges inside one metadata row - never captured; row-level hide assumes one host]
    B4[Old ytd-thumbnail-overlay-time-status-renderer DOM - new lockup DOM only]
    B5[LIVE / upcoming items - no duration text, row stays native]
    B6[Custom icon color or custom SVG - clone keeps the native path, forced white]
    B7[Changed hype glyph - pass no-ops until the prefix list is updated]
  end
```

## References

- Feature: `src/lib/core/features/hype-badge.ts`
- Helper: `src/lib/core/hype-badge.ts` (not a feature — glyph, DOM move, CSS),
  `src/lib/core/duration-chip.ts` (shared chip contract)
- Settings: `src/lib/core/settings.ts` (`HypeBadgeSettings`: mode `standard|hidden|integrated`;
  junk modes normalize to `standard`; no size setting)
- GUI: `src/lib/gui/model/catalog.ts`, `src/lib/gui/navigation/categories.ts`,
  `src/lib/gui/i18n-translations.ts`
- Tests: `src/lib/core/__tests__/hype-badge.test.ts` (synthetic DOM, both glyphs),
  `src/lib/core/__tests__/hype-badge.fixture.test.ts` (captured channel + member-only fixtures)
- Sibling feature: `src/lib/core/features/auto-sync-badge.ts` (same mechanics, different glyph)
- Design rules: [design-contracts.md](design-contracts.md)

Verified: 2026-12-07 — page set extended to search + watch; `standard` (the default/off state)
now bails before the document-wide glyph scan (PER-1). Still valid as of 2026-11-18 —
against `src/lib/core/hype-badge.ts`, `src/lib/core/features/hype-badge.ts`,
`src/lib/core/features/index.ts` (registration), `src/lib/core/settings.ts`
(`HypeBadgeSettings` mode-only + retired-toggle migration), `src/lib/core/duration-chip.ts`
(shared lookup + `DURATION_CHIP_ICON_SIZE_EM`),
`src/lib/gui/model/catalog.ts` + `src/lib/gui/navigation/categories.ts` + `src/lib/gui/i18n-translations.ts`
(section, fields, copy), `src/lib/core/__tests__/hype-badge.test.ts` @ working tree
(`enabled` and `iconSizeEm` retired; fixed 1em on the clone root and inner box; 2026-11-18 — ADR consolidation (links repointed, rules moved to design-contracts.md))
