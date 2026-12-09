# Architecture: Auto-Sync-Badge Feature

> Grid-item "Auto-synced" badge ("Automatisch synchronisiert") handling: keep it native,
> hide it, or clone its icon into the thumbnail duration chip (row hidden). Active on home,
> subscriptions, channel, search results and watch recommendations (same lockup structure).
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
    FEAT["features/auto-sync-badge.ts feature"]
    Badge["badge.ts (DOM move helper)"]
    DChip["duration-chip.ts (shared chip lookup)"]
    FEAT -->|"run: processAutoSyncBadge"| Badge
    FEAT -->|"restore: restoreAutoSyncBadge"| Badge
    FEAT -->|"css: duration-chip icon slot + white fill"| YTStyle["&lt;style&gt; (registry-driven)"]
    Badge -->|"getDurationChip / getItemHost"| DChip
    Badge -->|"clone .ytBadgeShapeIcon before .ytBadgeShapeText"| DOM["thumbnail duration chip"]
    Badge -->|"inline display:none on the badge row"| ROW["metadata badge row"]
  end

  List -->|"setByPath"| S
  S -->|"settings via ctx"| FEAT
  Cat --> List
```

## Mode Resolution

```mermaid
flowchart LR
  Mode["autoSyncBadge.mode"] -->|standard| Native["no mutation (YT-native)<br/>bails BEFORE the<br/>document-wide glyph scan"]
  Mode -->|hidden| Hide["inline display:none !important<br/>on the metadata badge row"]
  Mode -->|integrated| Move["hide badge row + clone<br/>.ytBadgeShapeIcon into the<br/>thumbnail duration chip"]
  Move --> CSS["CSS: chip gap 4px, clone white<br/>and sized in em; native chip<br/>layout untouched"]
```

**Duration chip target (live DOM, 2026-11-16)**: the chip is a `badge-shape` inside
`yt-thumbnail-bottom-overlay-view-model`; its `.ytBadgeShapeText` carries the duration
(`15:38`, `1:02:03`). The item host is `.ytLockupViewModelHost`, which contains both the
thumbnail and the metadata badge row. The icon clone is inserted as the chip's first child,
immediately before the duration text. The overlay host is `display:flex;
justify-content:flex-end` and the chip is natively `display:flex; align-items:center`, so the
in-flow clone grows the pill leftwards while the duration text keeps its exact x/y (measured
against live YouTube 2026-11-18). The chip's `display` is deliberately not overridden; the
clone's native `margin-right:4px` is reset and the chip gets `gap:4px` instead.

**Duration-text gate**: only `.ytBadgeShapeText` values matching a duration pattern are
accepted. LIVE/upcoming badges and lazy overlays are deliberately left alone: the row stays
visible and the next observer pass retries. A half-applied state (row hidden, no icon) is
never marked.

**Coexistence with the streamed antenna** ([streamed.md](streamed.md)):
the duration chip is shared with the `streamed` feature. Both icons may be present at the
same time — the auto-sync clone is inserted first, the antenna is inserted directly before
`.ytBadgeShapeText`, so the visible order is `[auto-sync icon] [antenna] [duration]`. Neither
feature suppresses the other. The chip selectors and the item-host lookup live in
`src/lib/core/duration-chip.ts`, used by both features.

**Why inline `!important` for hiding** (deliberate deviation from
[ADR 0001](../adr/0001-marker-attribute-over-inline-style.md)): the grid-styling feature
emits a `!important` block rule on the same metadata-row selector. An inline `!important` at
the element level is the only layer that reliably wins; a marker attribute + stylesheet rule
would lose to the grid-styling rule. The marker attribute `data-yt-tweaks-badge-moved`
(value = mode) is still set for restore — ADR 0001's restore-guarantee is preserved.

**Why a clone instead of a custom SVG**: the integrated mode clones YT's own
`.ytBadgeShapeIcon` 1:1 — it keeps the native icon path and inherits the chip's color. CSS
forces a white fill (thumbnail overlays are dark in both themes). The clone carries the
class `yt-tweaks-badge-clone` (restore removes it). The icon is fixed at the duration
text's `1em` line box (`DURATION_CHIP_ICON_SIZE_EM`), forced on the clone root and on the
inner box `div` that carries YouTube's inline px size — there is no size setting.

**Badge identification keys on the glyph, not the classes** (live DOM drift, 2026-11-18):
the row class changed from `…MetadataRowMetadataRowWrap` to `…MetadataRowWrap` and the label
from "Automatisch synchronisiert" to "Synchronisiert". Other metadata badges (hype ranking,
membership, …) share the same row and badge classes, so a class-based selector also hid and
cloned foreign badges. The pass now matches YT's native sync glyph
(`.ytContentMetadataViewModelBadge .ytBadgeShapeIcon svg path[d^="M19.4.2a1"]`) and resolves
the row via `closest(.ytContentMetadataViewModelMetadataRow)`. A renamed glyph disables the
pass (no mutation) instead of touching a foreign badge.

**Liveness check**: YouTube may re-render the thumbnail chip independently of the metadata
row. An `integrated` marker without a live clone is treated as stale: the marker and the
inline hide are cleared and the move is reapplied on the same pass.

## Scope Boundaries

```mermaid
flowchart TB
  subgraph Supported["Supported (home, subscriptions, channel, search, watch)"]
    A1[standard mode - no mutation, no scan]
    A2[hidden mode - inline display:none !important]
    A3[integrated - white icon inside the pill; pill grows left, duration text keeps its x/y]
    A4[fixed 1em icon size — follows the duration text row, no size control]
    A5[stale-marker recovery after chip re-render]
    A6[foreign badge rows - same classes, different glyph - never touched]
  end

  subgraph NotSupported["Deliberately not supported"]
    B2[Old ytd-thumbnail-overlay-time-status-renderer DOM - new lockup DOM only]
    B3[LIVE / upcoming items - no duration text, row stays native]
    B4[Custom icon color or custom SVG - clone keeps the native path, forced white]
    B5[Right-side or metadata-row integration - single chip-left placement]
    B6[Items without .ytBadgeShapeIcon - row stays visible, no half-applied state]
    B7[Changed sync glyph - pass no-ops until the glyph selector is updated]
  end
```

## References

- Feature: `src/lib/core/features/auto-sync-badge.ts`
- Helper: `src/lib/core/badge.ts` (not a feature — DOM move logic),
  `src/lib/core/duration-chip.ts` (shared chip contract)
- Settings: `src/lib/core/settings.ts` (`AutoSyncBadgeSettings`: mode
  `standard|hidden|integrated`; legacy mode + retired `enabled` migration in
  `migrateLegacySettings`)
- GUI: `src/lib/gui/model/catalog.ts`, `src/lib/gui/components/SectionList.svelte`
- Tests: `src/lib/core/__tests__/auto-sync-badge.test.ts`, `src/lib/core/__tests__/video-item-migration.test.ts` (mode migration)
- Design rules: [design-contracts.md](design-contracts.md)

Verified: 2026-12-07 — page set extended to search + watch (same lockup structure as the
grid); `standard` now bails before the document-wide glyph scan (PER-1). Still valid as of
2026-11-18 — against `src/lib/core/features/auto-sync-badge.ts`, `src/lib/core/badge.ts` (glyph-based row discovery, foreign-badge isolation), `src/lib/core/duration-chip.ts` (shared duration-chip lookup + `DURATION_CHIP_ICON_SIZE_EM`), `src/lib/core/meta-split.ts` (badge-host row filter), `src/lib/core/settings.ts` (mode-only enum, retired-toggle migration before the styling guard), `src/lib/gui/model/catalog.ts` (three mode options, no size stepper), `src/lib/core/__tests__/auto-sync-badge.test.ts`, `src/lib/core/__tests__/streamed.test.ts` (coexistence) @ working tree (re-verified 2026-11-18 for the retired badge toggles: `enabled` and `iconSizeEm` retired; CSS sizes the clone root and inner box at a fixed 1em; 2026-11-18 — ADR consolidation (links repointed, rules moved to design-contracts.md))
