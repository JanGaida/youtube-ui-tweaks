# Architecture: Streamed-Entry Feature

> Past-livestream handling in video-item lockups: remove YouTube's
> "gestreamt"/"Streamed" word and replace it with a white antenna icon in the thumbnail
> duration chip. Always integrated while the badges zone is on; active on home,
> subscriptions, channel, search, the watch sidebar and the history list (the same six pages
> as `text-shorten`, which owns the word removal — the antenna must exist wherever the word is
> stripped).
> Diagrams depict relationships, structure, and boundaries — no implementation details.

## Component Structure

```mermaid
flowchart TB
  subgraph Core["core/ (framework-free)"]
    FEAT["features/streamed.ts<br/>streamedFeature"]
    SD["streamed.ts<br/>classifyStreamed / runStreamed / streamedCss"]
    TXT["text.ts<br/>shortenText / restoreText"]
    DCHIP["duration-chip.ts<br/>getItemHost / getDurationChip / DURATION_CHIP_ICON_SIZE_EM"]
    LOC["locale.ts<br/>streamed word regex per locale"]
    FEAT -->|"run: runStreamed"| SD
    FEAT -->|"restore: restoreStreamed"| SD
    FEAT -->|"css: streamedCss"| SD
    SD -->|"inserts/removes icon"| DCHIP
    TXT -->|"classifyStreamed + STREAMED_MARKER"| SD
    SD -->|"word patterns"| LOC
  end

  subgraph YouTubeDOM["YouTube lockup DOM"]
    META[".ytContentMetadataViewModelMetadataText<br/>(date text with the streamed word)"]
    CHIP["yt-thumbnail-bottom-overlay-view-model badge-shape<br/>.ytBadgeShapeText (duration)"]
  end

  TXT -->|"rewrites the date text"| META
  DCHIP -->|"resolves the duration chip"| CHIP
  SD -->|"appends .yt-tweaks-streamed-icon before the duration"| CHIP
```

## Detection

```mermaid
flowchart TB
  ORIG["metadata text content"]
  WORD{"locale streamed word<br/>(de suffix / en prefix)"}
  CLEAN["word removed + whitespace normalized"]
  DATE{"clean text matches<br/>a locale date pattern?"}
  MARK["set data-yt-tweaks-streamed"]
  NONE["not streamed"]

  ORIG --> WORD
  WORD -->|"no match"| NONE
  WORD -->|"match at start or end"| CLEAN
  CLEAN --> DATE
  DATE -->|"yes"| MARK
  DATE -->|"no"| NONE
```

**Why the date-word marker**: the captured lockup DOM (2026-11-16) contains no stream
badge — the only `badge-shape` in a rich-grid item is the duration chip. The one reliable
signal is the date text:

- German: `vor 19 Std. gestreamt` — the word is a suffix.
- English: `Streamed 7 days ago` — the word is a prefix.

`classifyStreamed` removes the word, normalizes whitespace and requires the remainder to
match a locale date pattern (or a `DATE_FIXED_VALUES` key). That validation prevents
channel names such as "Streamed" from being classified. Mid-string words are rejected.

**Text ownership**: `text.ts` owns the metadata text — it stores the original in
`data-yt-tweaks-original`, sets the marker and applies the word policy. `streamed.ts`
owns only the icon DOM and its CSS. The import direction is `text.ts → streamed.ts`
(no cycle).

## Always Integrated

```mermaid
flowchart LR
  Zone["zones.badges"] -->|on| Move["remove the word +<br/>insert antenna icon<br/>before the duration text"]
  Zone -->|off| Native["date text keeps<br/>the streamed word; no icon"]
  Move --> CSS["CSS: white mask icon at the<br/>duration row's fixed 1em"]
```

- There is no per-entry mode or size setting. While `zones.badges` is on, a
  classified streamed text loses the word even when `shortenDate` is off — the date phrase
  stays exactly as YouTube rendered it — and a
  `<span class="yt-tweaks-streamed-icon" aria-hidden="true">` is inserted immediately
  before `.ytBadgeShapeText`.
- Turning `zones.badges` off restores YouTube's word and removes the icon. The registry
  area gate skips this feature; `text.ts` also keeps the word at the value level.
- The filled Material "settings_input_antenna" path is painted via `mask-image` and forced
  white. The size is the duration text's own `1em` line box
  (`DURATION_CHIP_ICON_SIZE_EM`).

## Duration Chip and Coexistence

The chip contract lives in `duration-chip.ts` and is shared with the auto-sync badge and
the hype badge (see [auto-sync-badge.md](auto-sync-badge.md)). An item can carry several chip icons at the same time:
the auto-sync and hype clones are inserted first; the antenna is inserted directly before
the duration text, so the order is
`[auto-sync icon] [hype icon] [antenna] [duration]`.

A missing duration chip (lazy overlay, LIVE, unknown host) never breaks the layout: the
word is still removed, and the next observer pass retries the icon insertion once the chip
exists. A chip re-render drops the icon; the marker on the date text makes the next pass
reinsert it.

## Scope Boundaries

```mermaid
flowchart TB
  subgraph Supported["Supported (streamed)"]
    A1[always removes gestreamt/Streamed and keeps the date while the badges zone is on]
    A2[white filled antenna icon left of the duration]
    A3[works with date shortening on or off]
    A4[fixed 1em icon size — follows the duration text row]
    A5[coexists with the auto-sync and hype icons]
    A6[stale-icon recovery after chip re-render]
    A7[DE suffix + EN prefix word forms]
    A8[badges zone off restores YouTube's native text]
  end

  subgraph NotSupported["Deliberately not supported"]
    B1[Badge-based streamed detection - no verified stream badge in the DOM, hook only]
    B2[Premiere / Premiered entries - only gestreamt/Streamed words]
    B3[Watch-player control-bar placement - duration chip only]
    B4[Custom icon color or arbitrary SVG - fixed filled antenna, white]
    B5[Old ytd-thumbnail-overlay-time-status-renderer DOM]
    B6[Updating aria-label - text-shorten consistently leaves it native]
    B7[Per-entry mode or size control - the badges zone is the only off switch]
    B8[Content locales beyond de/en - no streamed word patterns]
  end
```

## References

- Feature: `src/lib/core/features/streamed.ts`
- Domain module: `src/lib/core/streamed.ts`
- Text pass: `src/lib/core/text.ts`
- Locale patterns: `src/lib/core/locale.ts`
- Shared chip helper: `src/lib/core/duration-chip.ts`
- Settings: none — the feature owns no settings slice; `zones.badges` is its off switch
- Tests: `src/lib/core/__tests__/streamed.test.ts`, `src/lib/core/__tests__/auto-sync-badge.test.ts`
- Design rules: [design-contracts.md](design-contracts.md)
- Related docs: [auto-sync-badge.md](auto-sync-badge.md), [text-shorten.md](text-shorten.md)

Verified: 2026-12-07 — `history` added to the pages map so the antenna exists wherever
`text-shorten` strips the word (KON-1; previously the history page lost the indicator
entirely). Still valid as of 2026-11-29 — against `src/lib/core/features/streamed.ts`
(behavior-only, no `settingsPath`), `src/lib/core/streamed.ts` (`classifyStreamed`, `runStreamed`,
`streamedCss`), `src/lib/core/text.ts` (classification marker, word removal, reinsertion
when the badges zone is off, `restoreText` marker cleanup), `src/lib/core/duration-chip.ts`
(shared lookup + `DURATION_CHIP_ICON_SIZE_EM`), `src/lib/core/locale.ts` (de/en streamed
regexes), `src/lib/core/settings.ts` (no `streamed` slice; migration deletes it),
`src/lib/gui/model/catalog.ts` (no streamed group), `src/lib/core/__tests__/streamed.test.ts`
@ working tree (always integrated while `zones.badges` is on; fixed 1em antenna;
2026-11-18 — ADR consolidation (links repointed, rules moved to design-contracts.md);
2026-11-29 — `detectStreamedBadge` badge seam removed (constant false, no verified selector))
