# Architecture: Panel Theme

> Token-based dark theme for the settings panel and the red chip presets applied to
> YouTube pages. Diagrams depict relationships, structure, and boundaries — no
> implementation details.

## Component Structure

```mermaid
flowchart TB
  subgraph Tokens["gui/panel.css — .yt-tweaks-panel tokens"]
    Accent["--yt-tweaks-accent (#ff0000)"]
    Fill["--yt-tweaks-accent-fill (#cc0000)"]
    ToggleOn["--yt-tweaks-toggle-on-track (#93000a)<br/>--yt-tweaks-toggle-on (#ffb4ab)<br/>--yt-tweaks-toggle-on-label (#ffdad6)"]
    States["--yt-tweaks-state-hover/selected/pressed<br/>rgba(255,255,255,0.1/0.14/0.2)"]
    Borders["--yt-tweaks-border-soft/border/frame-border<br/>0.1 / 0.2 / 0.16 white-alpha"]
    Link["--yt-tweaks-link (#3ea6ff)"]
    Danger["--yt-tweaks-danger (#ff5b5b)"]
    Focus["--yt-tweaks-focus → #f1f1f1<br/>--yt-tweaks-chip-focus → #f1f1f1"]
    ChipSel["--yt-tweaks-chip-bg (#272727)<br/>--yt-tweaks-chip-selected-bg (#cc0000)"]
    Tones["--yt-tweaks-tone-feat/fix/perf/docs/other<br/>changelog group tones"]
  end

  subgraph Shell["gui/shell/"]
    Start["StartPage.svelte + shell.css"]
    Category["CategoryPage.svelte + shell.css"]
    Palette["Palette.svelte + shell.css"]
  end

  subgraph Controls["gui/components/"]
    SectionToggle["SectionToggle.svelte"]
    Segmented["Segmented.svelte"]
    Slider["Slider.svelte"]
  end

  subgraph Status["gui/shell/"]
    StatusBar["StatusBar.svelte"]
    HeaderStatus["HeaderStatus.svelte"]
    Toast["Toast.svelte"]
  end

  subgraph YouTube["core/features/"]
    Feed["feed-chips.ts<br/>ACTIVE_PRESETS / INACTIVE_PRESETS"]
    Watch["watch-chips.ts<br/>ACTIVE_PRESETS / INACTIVE_PRESETS"]
  end

  Accent -->|"slider, progress ring, markers"| Shell
  Accent -->|"slider fill"| Controls
  Accent -->|"progress ring"| Status
  Fill -->|"primary button, active chip"| Shell
  ToggleOn -->|"section-toggle ON track + thumb/label"| Controls
  Fill -->|"active red chip preset"| YouTube
  States -->|"hover / selected / pressed"| Shell
  States -->|"row hover, segmented selection, palette"| Controls
  Borders -->|"card / divider / control edges"| Shell
  Focus -->|"global focus-visible"| Shell
  Link -->|"text links, toast action"| Shell
  Tones -->|"changelog groups + current chip"| Shell
  Danger -->|"errors, destructive actions"| Status
  YouTube -->|"CSS background-color"| YtChip["yt-chip-cloud-chip-renderer"]
```

## Accent Roles

- **Token scope** — every panel token is a `--yt-tweaks-*` custom property declared on
  `.yt-tweaks-panel`; never `:root`, `html`, `body` or an unscoped rule, and never a rule that
  affects YouTube page CSS. The section toggle is a `role="switch"` control with
  `aria-checked`; the visible `An`/`Aus` label is state text, not the control name.
- **Neutral state layers** — hover 10 %, selected/active 14 %, pressed 20 % white-alpha.
  Segmented selections, palette rows, utility rows, category cards and section resets use
  these layers. Red no longer tints hover/selection/flash backgrounds; the navigation flash
  keeps a red 2 px marker on a neutral surface.
- **Bright accent (`#ff0000`)** — thin strokes only: slider fill, the status/progress ring and
  the flash/palette markers. Hovered icons and chevrons use the normal text color; static page
  titles stay text-colored. Focus is **not** red: `--yt-tweaks-focus` and
  `--yt-tweaks-chip-focus` are the neutral `#f1f1f1`, the same light ring YouTube uses on
  dark surfaces; the palette search field's grey focus border is therefore the
  normal case, not an exception.
- **Fill accent (`#cc0000`)** — surfaces that carry white text: the primary button, the active red
  YouTube chip preset and the active section chip. White on `#cc0000` is 5.9:1.
- **Section toggle (toggle-1)** — 64×24 px rectangular Material switch (8 px track radius) with a
  24 px rectangular thumb (6 px radius) flush to the track height and the `An`/`Aus` label on the
  track, occupying the free half opposite the thumb (12 px/600, sliding with it). ON uses the M3
  `primaryContainer` pair: the track is the dark `--yt-tweaks-toggle-on-track`
  (`#93000a`, 1.8:1 on `#1c1c1c`, parity with the OFF track), the thumb is the light
  `--yt-tweaks-toggle-on` (`#ffb4ab`, 5.5:1 on the track, 10.0:1 on `#1c1c1c`) and the label is
  `--yt-tweaks-toggle-on-label` (`#ffdad6`, 7.2:1); ON hover lightens with the neutral
  `--yt-tweaks-state-hover` layer (10 % white, `--yt-tweaks-toggle-on-track-hover`). OFF is the
  neutral control border with a `--yt-tweaks-text-2` thumb and label. Focus uses the 2 px
  neutral ring. Field-level booleans use the segmented state pills (Sichtbar/Verborgen or
  Aktiv/Inaktiv, [segmented-control.md](segmented-control.md)), including the guide drag-row
  controls; the compact switch no longer exists. Drag rows are
  cards on `--yt-tweaks-elevated` with a `--yt-tweaks-border-soft` edge and a white-alpha hover
  overlay (see [segmented-control.md](segmented-control.md)). During a drag the list shows
  its post-drop order: the dragged card stays at 40 % opacity in its prospective slot and a
  full-row clone (`translate3d`, `pointer-events: none`, `inert`) follows the pointer; the
  clone inherits the panel tokens because `.yt-tweaks-drag-ghost` is part of the token block
  (see [segmented-control.md](segmented-control.md)). Coarse pointers widen hit areas without
  changing the visible geometry: the grip reaches 48 px, the resize corners 44 px (edges
  outward only), and isolated 24–40 px controls (header chips, back/next, track arrows,
  utility rows, slider, stepper cells, switch, reset) reach ≥ 44 px. Dense section chips stay
  32 px and segmented pills stay 40 px; the slider thumb grows to 20 px on coarse pointers
  and the visible control geometry is otherwise unchanged (see
  [segmented-control.md](segmented-control.md), [stepper.md](stepper.md)).
- **Section chips** — YouTube-native and unchanged on coarse pointers: 32 px tall, 8 px
  radius, `0 12px` padding,
  no border, 14 px/500; `#272727` inactive with `#f1f1f1` text, `#cc0000`/white active,
  `#3f3f3f` hover and `#f1f1f1` focus. There is no sliding pill and no
  chip/arrow color transition.
- **Field hierarchy** — section title 15 px/600, field label 13 px/500 in the normal text
  color, option text 12 px/400 in `--yt-tweaks-text-2`, description 12 px in
  `--yt-tweaks-text-3`. The label carries more contrast than its description, so a field reads
  label → description → control: select **and stepper** rows stack all three, text/slider rows
  place the label and description in a `1.35fr` left column with the control in the `1fr`
  right column (field hierarchy in [field-model.md](field-model.md)).
- **Category card scenes** — the start-page illustrations use three red levels, all mixed
  from `--yt-tweaks-brand`: `.yt-tweaks-pv-hit` (18 %) for every marked field of every scene,
  `.yt-tweaks-pv-hit-light` (26 %) for the watch-page player and the ads removal field, and
  `.yt-tweaks-pv-hit-signal` (32 % of a brand 90 % / white 10 % mix) for the history clock disc
  and the active filter chip. The watch-page metadata and every other card keep the base.
  No other alpha exists (the changelog's `--yt-tweaks-accent-soft` is not a preview token).
  Content is drawn in the neutral layers on top; the active filter chip's label is the one
  exception and uses the single preview ink (`-bar-strong`). The centered neutral ban glyph on
  the lighter red ad field marks the ads removal, and unchanged context sits at 35 % opacity.
  Stroke glyphs share one ink (`--yt-tweaks-pv-ink`, 0.92) and an optical weight of about 7.7 %
  of the glyph size (`.yt-tweaks-pv-icon` 1.4 px, incl. the ad ban glyph / `.yt-tweaks-pv-icon-lg`
  4.6 px, the 60 px history clock); filled symbols (including the watch-page play triangle) and
  the fader knobs use `.yt-tweaks-pv-bar-strong` with the same ink, and the custom plus follows
  the glyph weight and stays filled. Red is only ever a
  background — no red element fills, no red strokes, no red outlines and no red text inside a
  scene.
- **Borders** — soft 10 % white-alpha for cards/dividers, 20 % for controls, 16 % for the
  panel frame, 30 % for input hover. YouTube's dark theme uses 0.1/0.2 layers (1.4–1.9:1);
  the solid `#6a6a6a` / `#6f6f6f` borders were retired.
- **Resize grip** — the bottom-right corner grip is decorative white-alpha only:
  `rgba(255,255,255,0.26)` at rest, `0.6` while the SE resize handle is hovered or focused.
  Red is not used, so the grip cannot be mistaken for an active/focused control. The normal
  and the confirm footer both reserve 18 px right padding, so the grip never overlaps a pill
  or a confirmation button.
- **Surfaces** — base `#0f0f0f`, header `#181818` (same as the status bar), card and card head
  `#1c1c1c`, sidebar/segfield/statusbar `#181818`, elevated/input/palette/toast `#212121`. No
  tinted card heads and no section-head left bars.
- **Text links (`#3ea6ff`)** — YouTube's dark-theme action blue for `.yt-tweaks-info-link`,
  `.yt-tweaks-cl-link`, `.yt-tweaks-cl-full` and `.yt-tweaks-toast-action`.
- **Changelog tones** — release groups carry one semantic tone token:
  `--yt-tweaks-tone-feat` (`#ff6b6b`, an AA-safe red for small text; `#ff0000` is below
  4.5:1 on `#1c1c1c`), `--yt-tweaks-tone-fix` (`--yt-tweaks-ok`), `--yt-tweaks-tone-perf`
  (`--yt-tweaks-dirty`, shared by perf/revert), `--yt-tweaks-tone-docs` (violet) and
  `--yt-tweaks-tone-other` (`--yt-tweaks-text-3`). The tone colors the summary counter dot,
  the note bullet and the group title; the current release uses
  `--yt-tweaks-accent-soft` / `--yt-tweaks-accent-line` for its card and chip.
- **About status card** — the KPI hero sits on an `--yt-tweaks-elevated` band with
  `--yt-tweaks-border-soft` edges and 28 px / 18 px tabular values. On/off signal dots use
  `--yt-tweaks-ok` when on and `--yt-tweaks-text-3` when off; context values are small
  elevated tags. The accent appears only as the 16 px header glyph and focus color. The
  live marker is a 6 px `--yt-tweaks-ok` dot with a slow opacity pulse that the global
  reduced-motion rule neutralizes. There is no red surface, and the localized value text
  always carries the state so color is never the only signal.
- **Danger (`#ff5b5b`)** — errors, invalid inputs and destructive actions; deliberately
  separate from the brand accent.
- **Header status cluster** — the ready marker and the autosave segment sit left-aligned after the
  title; the catalog shape counter is not rendered. Refresh is a labeled footer utility row. Undo,
  search and close share the 30 px chip surface: search/close stay neutral (close with a danger
  hover), undo uses the amber `--yt-tweaks-dirty` token and is hidden while the session is clean.
- **Autosave ring** — grey track (`--yt-tweaks-text-3`) and red progress (`--yt-tweaks-accent`);
  the paused full ring keeps `--yt-tweaks-dirty`. The idle Material Symbols Outlined `save`
  glyph is `--yt-tweaks-text-3` until the first write of the session and `--yt-tweaks-ok`
  afterwards.
- **Red chip preset** — active `#cc0000` with white text; inactive maps to
  `var(--yt-spec-badge-chip-background, rgba(128, 128, 128, 0.18))` and keeps YouTube's
  theme-aware text color. Only the active chip is red.

## Scope Boundaries

```mermaid
flowchart TB
  subgraph Supported["Supported"]
    S1[Dark panel theme with a fixed YouTube-red accent]
    S2[Neutral hover/selected/pressed state layers]
    S3[Low-contrast white-alpha borders]
    S4[Red feed/watch chip preset active + native neutral inactive]
    S5[AA-safe text and filled surfaces]
    S6[YouTube-blue text links]
  end
  subgraph NotSupported["Deliberately not supported"]
    N1[Light theme or theme switch]
    N2[User-configurable accent color or picker]
    N3[Per-element color settings beyond the chip presets]
    N4[Brand-red text #ff0000 on card surfaces - AA below 4.5:1 (changelog feat uses #ff6b6b)]
    N5[#ff0000 fills behind white text - AA 4.0:1]
    N6[Red-tinted hover/selection surfaces - retired]
    N7[Static page titles in red - red is for interactive/highlight states]
    N8[Red outlines or boxes around illustration regions - filled highlights only]
  end
```

## References

- Tokens/controls: `src/lib/gui/panel.css`
- Shell pages: `src/lib/gui/shell/shell.css`, `src/lib/gui/shell/StartPage.svelte`,
  `src/lib/gui/shell/CategoryPage.svelte`, `src/lib/gui/shell/Palette.svelte`
- Header trigger: `src/lib/gui/App.svelte`
- Chip presets/defaults: `src/lib/core/features/feed-chips.ts`,
  `src/lib/core/features/watch-chips.ts`, `src/lib/core/settings.ts`
- Tests: `src/lib/core/__tests__/feed-chips.test.ts`,
  `src/lib/core/__tests__/watch-chips.test.ts`, `e2e/tests/shell-navigation.spec.ts`
- Design rules: [design-contracts.md](design-contracts.md)

Verified: 2026-12-10 — coarse-pointer touch targets re-verified against `src/lib/gui/panel.css`
and `src/lib/gui/shell/shell.css` (grip 48 px, resize corners 44 px outward-only, critical
isolated controls ≥ 44 px, slider thumb 20 px, dense chips 32 px / pills 40 px unchanged) and
`e2e/tests/touch.spec.ts`; earlier 2026-12-05 — three scene red levels (`.yt-tweaks-pv-hit` 18 %, `-hit-light` 26 %,
`-hit-signal` 32 % of brand 90 % + white 10 %) re-verified against
`src/lib/gui/shell/shell.css`; `.yt-tweaks-pv-rest` at 35 %; `HistoryPv.svelte` keeps the signal
red on the clock disc (r 42) with the 3×2 raster unmarked; `FeedChipsPv.svelte` drops the seventh
chip, spaces the six remaining chips evenly and puts the active chip on the signal level with a
`-bar-strong` label; proportional glyph ink
(7.7 %, one `--yt-tweaks-pv-ink`; custom plus stays filled) unchanged; ads-promotions scene
re-verified (lighter red ad field with the neutral ban glyph replaces the red tile mark);
against `src/lib/gui/panel.css`,
`src/lib/gui/shell/shell.css`,
`src/lib/gui/components/DragList.svelte`, `src/lib/gui/components/DraggableRow.svelte`,
`src/lib/gui/shell/dnd-ghost.ts`, `src/lib/gui/shell/StartPage.svelte`,
`src/lib/gui/shell/previews/index.ts`,
`src/lib/gui/App.svelte`, `src/lib/gui/shell/HeaderStatus.svelte`,
`src/lib/gui/components/SectionToggle.svelte`,
`src/lib/core/features/feed-chips.ts`,
`src/lib/core/features/watch-chips.ts`, `src/lib/core/settings.ts`,
`src/lib/gui/tabs/AboutTab.svelte`, `src/lib/gui/components/StatusCard.svelte`,
`src/lib/gui/types.ts`, `src/lib/gui/about-changelog.ts`,
`src/lib/gui/icons.ts` @ working tree
(neutral state layers 10/14/20 %; white-alpha borders 0.1/0.2/0.16; field labels 13 px/500 in
the normal text color above 12 px/400 option text, with the mandatory 12 px/`text-3` field
description between label and control; segmented track `#181818` with a 20 %
control border; header `#181818` (same as the status bar); card head `#1c1c1c`; red
reserved for the slider, primary button, progress ring, markers and the active chips (focus
and chip focus are the neutral `#f1f1f1`, which also makes the palette search
field's grey focus border the normal case); section toggle is a 64×24 px
rectangular track (8 px radius) with a flush 24 px rectangular thumb (6 px radius) and the
An/Aus label on the track, ON as the M3 primaryContainer pair (`#93000a` track with a `#ffb4ab`
thumb and a `#ffdad6` label, neutral 10 % white hover overlay) / neutral track OFF,
off badge removed;
field-level booleans are segmented state pills, including the guide drag-row controls; no
compact switch exists; links `#3ea6ff`; chip focus `#f1f1f1`; red
chip preset `#cc0000` active / native neutral inactive; flash `#272727` + red marker; section
chips YouTube-native (32 px, 8 px radius, `#cc0000` active fill, 14 px/500) with no sliding pill;
panel frame is movable/resizable with unchanged tokens; the bottom-right resize grip is
white-alpha 0.26 → 0.6 on SE hover/focus; start-page scenes
use three red levels (18 % base, 26 % light, 32 % signal; the signal is the history clock disc
and the active filter chip, the light is the watch-page player and the ads removal field;
neutral content on top, the active chip label on the single `-bar-strong` ink, the centered
neutral ban glyph on the lighter red ad field for the ads removal),
with unchanged context at 35 % opacity and no red element fills, red strokes or red outlines;
header status is left-aligned with ready/autosave only (no shape), the footer carries a labeled
refresh row, the header action chips are neutral with an orange undo that is hidden while clean,
and the autosave ring track is `--yt-tweaks-text-3` with `--yt-tweaks-accent` progress
(paused `--yt-tweaks-dirty`); changelog group tones are feat `#ff6b6b`, fix
`--yt-tweaks-ok`, perf/revert `--yt-tweaks-dirty`, docs violet, other `--yt-tweaks-text-3`,
with accent-soft/accent-line on the current release; the About status card uses an
elevated KPI hero band, `--yt-tweaks-ok`/`--yt-tweaks-text-3` signal dots, accent only as the
header glyph, and no red surface; the drag preview is a fixed pointer-following
full-row clone (`translate3d`, `pointer-events: none`, `inert`, radio group name stripped)
while the dragged card stays at 40 % in its preview slot; 2026-12-10 — coarse pointers get
inset pseudo-element hit areas on the grip (48 px), resize corners (44 px) and the isolated
critical controls (≥ 44 px) without visual change, while section chips (32 px) and segmented
pills (40 px) keep their size; the shell-navigation e2e suite asserts the card structure and
its min-width behavior;
2026-11-18 — ADR consolidation (links repointed, rules moved to design-contracts.md);
2026-11-22 — the idle autosave glyph is the Material Symbols Outlined `save`, grey
(`--yt-tweaks-text-3`) before the first write and `--yt-tweaks-ok` afterwards; 2026-12-05 —
scene palette adopts Var 2: base 18 %, light 26 %, signal 32 % (brand 90 % + white 10 %) for the
history clock disc (r 42) and the active filter chip; rest 50 %; feed-chips drops the seventh
chip and spaces the remaining six evenly, active chip label on the single ink; 2026-12-05 —
Var 2 Kontext-Dämpfung: `.yt-tweaks-pv-rest` moves from 50 % to 35 %, so the unchanged context
separates from the red mark by contrast delta while red levels and the neutral ladder stay
unchanged (matches var2 of the internal (untracked) preview-signal-contrast prototype; pinned by
`src/lib/gui/shell/previews/__tests__/previews.test.ts`))
