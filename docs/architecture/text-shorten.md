# text-shorten — Architecture

View-count + relative-date shortening (DOM pass) and meta icons (eye/clock, pure CSS) for
lockup metadata on grid pages, the watch recommendation sidebar and the watch-history page.
Diagrams depict relationships, structure, and boundaries — no implementation details.

## Component Structure

```mermaid
flowchart TB
  subgraph Core["core/"]
    TS["features/text-shorten.ts<br/>textShortenFeature"]
    MI["features/meta-icons.ts<br/>metaIconsCss (helper)"]
    UG["features/unit-gap.ts<br/>unitGapCss (helper)"]
    TXT["text.ts<br/>runTextShorten / shortenText / restoreText<br/>formatViewsNumber (locale-aware)<br/>dateUnitSuffix / unitSeparator"]
    SD["streamed.ts<br/>classifyStreamed + STREAMED_MARKER"]
    LOC["locale.ts<br/>LOCALE_PATTERNS (views regex + viewsWord)"]
  end
  subgraph GUI["gui/"]
    TAB["model/catalog.ts<br/>sections: views, date"]
  end
  subgraph YouTubeDOM["YouTube lockup DOM"]
    ROW[".ytContentMetadataViewModelMetadataRow<br/>(live: names + views + date MIXED)"]
    VTEXT[".ytContentMetadataViewModelMetadataText"]
    LEAD[".ytContentMetadataViewModelLeadingIcon<br/>(native, watch sidebar only)"]
  end

  TAB -->|"setByPath viewsWordMode / icons.*"| TS
  TS -->|"run: runTextShorten"| TXT
  TXT -->|"reads patterns"| LOC
  TXT -->|"classifyStreamed + STREAMED_MARKER"| SD
  TS -->|"css: metaIconsCss"| MI
  TS -->|"css: unitGapCss"| UG
  MI -->|"::before + mask-image<br/>on [data-yt-tweaks-views]"| VTEXT
  MI -->|"::before + mask-image<br/>on [data-yt-tweaks-date]"| VTEXT
  MI -->|"display:none (verdrängen)"| LEAD
  UG -->|"margin-inline-start<br/>on [data-yt-tweaks-unit-gap]"| VTEXT
  TXT -->|"value/unit render<br/>+ classification markers"| VTEXT
```

## Views Word Policy + Icon Gating

```mermaid
flowchart TB
  S["views.decimals >= 0<br/>(-1 = off)"]
  W["viewsWordMode: none | locale"]
  EYE["icons.viewsIcon:<br/>standard | auge | hidden"]
  CLK["icons.dateIcon"]
  FMT["formatViewsNumber<br/>(roundMode/decimals/suffixes,<br/>locale-aware parse + output)"]
  VM["data-yt-tweaks-views<br/>(classification marker)"]
  DM["data-yt-tweaks-date<br/>(classification marker)"]
  CSS1["meta-icons CSS"]
  S -->|"gate"| FMT
  W -->|"locale → append viewsWord<br/>none → number only"| FMT
  FMT -->|"regex matched → set"| VM
  S -->|"gate"| EYE
  EYE -->|"auge: eye ::before on marker<br/>+ hide native LeadingIcon"| CSS1
  EYE -->|"hidden: hide native LeadingIcon<br/>(no ::before)"| CSS1
  EYE -->|"standard: no rule"| CSS1
  S -->|"gate"| CLK
  CLK -->|"on: clock ::before on marker"| CSS1
  FMT -.->|"no match → no marker"| CSS1
```

- `viewsWordMode` (ADR 0006) replaces the removed free-text `viewsText`: the word is
  per-locale data (`LOCALE_PATTERNS[locale].viewsWord` — de "Aufrufe", en "views"), the
  setting only chooses none/locale. The views regexes are ANCHORED (`^…$`) — the old
  unanchored pattern rewrote bare numbers inside date texts ("vor 17 Std." → "vor 17
  AufrufeStd.").
- **Views shortening gate** is `views.decimals >= 0`: `0`/`1`/`2` shorten with that many
  decimals; `-1` (panel „Aus (volle Zahl)“) skips the views pass entirely — no marker, no
  eye icon, the raw YouTube text stays untouched. The former `shortenViews` boolean is
  migrated to `-1` (`false`) or onto the kept decimal value (`true`), then deleted. The
  dependent views rows (word mode, gaps, icon, rounding, suffixes) stay visible but are
  disabled while the off state is selected.
- **Locale-aware number handling** (content locale, threaded through `shortenText`):
  parsing follows the content locale — de reads `.` as grouping and `,` as decimal
  ("270.417" → 270417), en reads `,` as grouping and `.` as decimal ("294,234" → 294234);
  parsing with the wrong policy corrupts values ("1.5M" → "15M"). The formatted output's
  decimal separator is locale-aware too (de "1,2M", en "1.2M"). The en views unit accepts
  lowercase ("45k views"); the de unit set is "Mio."/"Tsd.". Fixed-value date regexes
  (`gestern`/`heute`/`yesterday`/`today`) are case-insensitive because the fixed-value
  lookup lowercases the trimmed text.
- Icon targeting is MARKER-DRIVEN (bug #11 fix): live rows mix channel names + views +
  date in ONE metadata row, and channel names can be plain text without `<a>` — every
  structural selector guess (delimiter scope, LastPart, link exclusion) painted icons on
  channel names. The text pass is the only reliable classifier: it sets
  `data-yt-tweaks-views`/`data-yt-tweaks-date` ONLY on texts its anchored regexes actually
  matched. The CSS selects those markers — it cannot over-match regardless of YT's row
  structure du jour. `restoreText` clears the markers (live-apply re-classifies fresh).
- Icon technique: `mask-image` with an inline SVG data-URI + `background-color:
currentColor` → inherits the meta text color, dark + light theme safe. Alignment constants
  (`ICON_GAP_EM`, `ICON_BASELINE_SHIFT_EM`) are exported tunables, adjusted during the POC
  stage, asserted by tests. The shared `sizeEm` is clamped to the catalog's 0.5..2 em range at
  the CSS boundary (`normalizeEm`), so a hand-edited import cannot emit `NaNem`/negative boxes.
- Views-icon policy (three states): `standard` leaves YouTube's native leading icon
  untouched and emits no rule; `auge` renders the eye icon on the views marker and
  displaces the native icon; `hidden` suppresses the native icon without rendering its
  own. The native icon (Play SVG, `.ytContentMetadataViewModelLeadingIcon`) only appears
  on some surfaces (watch sidebar); on grid cards without a YT icon, `standard` therefore
  looks like "no icon", while `hidden` suppresses it everywhere. The hide is class-global
  (as before with the active eye), not marker-scoped.

## Plural Suffixes and Unit Gaps

```mermaid
flowchart TB
  DF["dateFormats[key]<br/>+ dateFormats[keyPlural]"]
  COUNT["count from regex capture<br/>or DATE_FIXED_VALUES"]
  PICK["dateUnitSuffix<br/>count === 1 → singular<br/>else plural || singular"]
  GAP["dateGap / viewsGap<br/>none | whitespace | custom<br/>+ *GapPx"]
  MODE{"gap mode"}
  CONCAT["textContent: value + unit"]
  SPACE["textContent: value + ' ' + unit"]
  SPAN["textContent: value<br/>+ span[data-yt-tweaks-unit-gap]"]
  CSS["unitGapCss<br/>margin-inline-start"]

  COUNT --> PICK
  DF --> PICK
  PICK -->|"unit"| MODE
  GAP --> MODE
  MODE -->|none| CONCAT
  MODE -->|whitespace| SPACE
  MODE -->|custom| SPAN
  SPAN -.->|"consumes"| CSS
```

- Date abbreviations are per unit (`years`…`minutes`) with an optional `*Plural` sibling.
  The text pass picks the singular only for `count === 1`; an empty plural falls back to the
  singular. `DATE_FIXED_VALUES` (gestern/heute/yesterday/today) feed 1/0 into the same rule.
- The gap between value and unit is a per-context setting (`dateGap`, `viewsGap`), default
  `whitespace`. `none` concatenates (`5Tage`), `whitespace` joins with a literal space
  (`5 Tage`). `custom` reads the dedicated `dateGapPx`/`viewsGapPx` number (1–32 px, panel:
  separate stepper directly below the gap enum, `visibleWhen` = `custom`): the unit is wrapped
  in a `[data-yt-tweaks-unit-gap="Npx"]` span and `unit-gap.ts` emits the exact
  `margin-inline-start` rule (marker-attribute pattern, ADR 0001). Pixel mode
  therefore has no whitespace character in `textContent` — accepted trade-off.
  Legacy `"Npx"` values are normalized to `custom` + the same pixel number by
  `resolveUnitGap`/`migrateLegacySettings`.
- The views gap only applies with `viewsWordMode: "locale"` (the word is the unit); with
  `"none"` there is no unit and the setting has no visible effect.
- `liveApplyKeys` registers `textShorten.dateFormats` as one prefix entry (covers singular +
  plural) plus both gap modes and both `*GapPx` numbers; a gap/plural edit restores and
  re-renders the texts.
- **Streamed word policy ([streamed.md](streamed.md))**: the date pass classifies the text via
  `classifyStreamed` and runs on the word-stripped working copy, so `gestern gestreamt`
  still reaches the fixed-value regex. While `zones.badges` is on, the word is always
  removed (even when `shortenDate` is off) and `data-yt-tweaks-streamed` is set, which drives
  the antenna icon in the duration chip. With the badges zone off, the exact word is
  re-inserted at its original edge after date shortening and the marker is not set.
  `restoreText` clears the marker; there is no `streamed.mode` live-apply key.

## Scope Boundaries

```mermaid
flowchart TB
  subgraph Supported["Supported (text-shorten)"]
    S1[Views shortening: round/truncate + decimals + suffixes - DOM pass]
    S2[Date shortening: per-unit singular + optional plural - DOM pass]
    S3[viewsWordMode none | locale - enum, ADR 0006]
    S4[Value/unit gap: none | whitespace | custom px stepper per context]
    S5[Views icon: standard (YT native) | auge (eye, native suppressed) | hidden (no icon) + clock before date - pure CSS]
    S6[Shared icon sizeEm stepper (numeric em)]
  end
  subgraph NotSupported["Deliberately not supported"]
    N1[Free-text word after number - removed, ADR 0006]
    N2[Per-icon sizes - one shared size keeps the row height stable]
    N3[Custom icon SVGs - fixed eye/clock set only]
    N4[Plural for the views word - locale word stays plural]
    N5[Gap between icon and value - fixed icon gap only]
  end
```

## References

- Feature: `src/lib/core/features/text-shorten.ts`
- Icon helper: `src/lib/core/features/meta-icons.ts`
- Gap helper: `src/lib/core/features/unit-gap.ts`
- Text transform: `src/lib/core/text.ts`, patterns: `src/lib/core/locale.ts`
- Streamed classification: `src/lib/core/streamed.ts` ([streamed.md](streamed.md))
- Settings: `src/lib/core/settings.ts` (`TextShortenSettings`, `VIEWS_ICON_MODES` =
  `standard | auge | hidden`, `UNIT_GAP_VALUES` = `none | whitespace | custom`,
  `UNIT_GAP_PX_*`, `dateFormats.*Plural`, migration `viewsText` → `viewsWordMode`,
  boolean `icons.viewsIcon` → enum, legacy `Npx` → `custom` + `*GapPx`)
- GUI: `src/lib/gui/model/catalog.ts` (sections `views`, `date`; gap segments + dedicated
  `viewsGapPx`/`dateGapPx` steppers with `visibleWhen`, `pluralPath`)
- Tests: `src/lib/core/__tests__/meta-icons.test.ts`, `src/lib/core/__tests__/text.test.ts`,
  `src/lib/core/__tests__/text-render.test.ts`,
  `src/lib/core/__tests__/text-shorten.fixture.test.ts`,
  `src/lib/core/__tests__/text-shorten-watch.fixture.test.ts`,
  `src/lib/core/__tests__/video-item-migration.test.ts`,
  `e2e/tests/text-shorten.spec.ts`
- Decision records: [ADR 0006 — preset enums over free-form CSS inputs](../adr/0006-preset-enums-over-freeform-css-inputs.md)
- Design rules: [design-contracts.md](design-contracts.md)
- DOM fixtures: `src/lib/core/__fixtures__/home-grid-item.fixture.html`,
  `src/lib/core/__fixtures__/watch-recommendations.fixture.html` (captured 2026-08-23)

Verified: 2026-12-08 — German paragraph (Views-icon policy) translated to English; behavior unchanged. Prior: 2026-12-07 — the `streamed` feature now also covers `history` (KON-1), so the word
removal on the history page has its antenna replacement. Still valid as of 2026-11-29 —
against `src/lib/core/features/text-shorten.ts`, `src/lib/core/features/meta-icons.ts`, `src/lib/core/features/unit-gap.ts` (`resolveUnitGap`, deduplicated `Npx` CSS), `src/lib/core/text.ts` (`dateUnitSuffix`, `resolveUnitGap`, `setValueUnitContent`, marker span, streamed word removal/preservation gated only by `zones.badges`, `restoreText` marker cleanup), `src/lib/core/streamed.ts` (`classifyStreamed`, `STREAMED_MARKER`), `src/lib/core/locale.ts`, `src/lib/core/settings.ts` (`UNIT_GAP_VALUES` = none|whitespace|custom, `UNIT_GAP_PX_*`, `*GapPx` defaults, `VIEWS_DECIMALS_OFF`/`VIEWS_DECIMALS_VALUES` = -1|0|1|2, legacy gap + `shortenViews`→`views.decimals` migration), `src/lib/gui/model/catalog.ts` (`dateGap`/`viewsGap` segments + dedicated `*GapPx` steppers with `visibleWhen`, `pluralPath` pairs, `decimals` off option, dependent views rows with `disabledBy`, `viewsIcon` tri-state segments standard/auge/hidden, `sizeEm` stepper with a decorative `em` cell — see [panel-theme.md](panel-theme.md)) @ working tree (plural fallback + three gap modes; views gap only with the locale word; custom gaps use the marker span + CSS margin; streamed word policy — [streamed.md](streamed.md); views shortening gated by `views.decimals >= 0` with `-1` as the panel off state; views icon three-state enum with native passthrough/suppression; [feature-registry.md](feature-registry.md): the views/date branches and the meta-icon/unit-gap CSS are gated by `zones.stats`, the streamed word branch by `zones.badges` — the feature intentionally carries no `areaKey`; 2026-11-18 — ADR consolidation (links repointed, rules moved to design-contracts.md); 2026-11-22 — E2E contract: views nodes are selected by `aria-label*="Aufrufe"` + numeric visible text, because the 2026 lockups keep the word only in the aria-label while `data-yt-tweaks-original` stores the visible bare number (`e2e/tests/text-shorten.spec.ts`); 2026-11-28 — the watch-history page became its own `history`; 2026-11-29 — S8 marker rename: processed marker `data-yt-tweaks-processed`, original-text backup `data-yt-tweaks-original`
PageType, so `pages.history` now carries the same css/run/restore as `home`/`search`/`watch`;
without it the history rows would lose shortening (previously dispatched as `home`). See
[history-grid.md](history-grid.md); 2026-11-29 — the shared icon `sizeEm` is clamped to 0.5..2 em
at the CSS boundary (`normalizeEm`), with unit tests; valid values render identical CSS)
