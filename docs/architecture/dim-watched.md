# dim-watched — Architecture

Desaturates + fades watched grid videos, graduated by watch progress (bucket-quantized
marker values, pure CSS per bucket). Diagrams depict relationships, structure, and
boundaries — no implementation details.

## Component Structure

```mermaid
flowchart TB
  subgraph Core["core/"]
    DW["features/dim-watched.ts<br/>dimWatchedFeature"]
    REG["registry.ts"]
  end
  subgraph GUI["gui/"]
    TAB["model/catalog.ts<br/>section: thumbnail"]
  end
  subgraph YouTubeDOM["YouTube grid DOM"]
    ITEM["ytd-rich-item-renderer"]
    PBAR[".ytThumbnailOverlayProgressBarHost<br/>(watched indicator)"]
    SEG[".ytThumbnailOverlayProgressBarHostWatchedProgressBarSegment<br/>inline width: NN%"]
    THUMB[".ytThumbnailViewModelHost"]
    META[".ytLockupViewModelMetadata"]
  end

  TAB -->|"setByPath brightness / progressSteps / stepIntensity"| DW
  REG -->|"dispatch run + css"| DW
  DW -->|"run: readProgressPct + quantizeProgress"| SEG
  DW -->|"marker data-yt-tweaks-dim=dimmed-BUCKET"| ITEM
  DW -->|"css: grayscale + opacity per bucket"| THUMB
  DW -->|"css: opacity per bucket"| META
  PBAR -->|"presence = watched"| ITEM
```

## Progress Quantization (ADR 0006: enum steps, computed buckets)

```mermaid
flowchart TB
  P["progressSteps: 1…10 (step count)<br/>1 Stufe = sofort volle Abdunklung"]
  W["inline width NN%<br/>from progress-bar segment"]
  Q["quantizeProgress<br/>floor(NN / step) × step"]
  Q -->|"bucket 0"| SKIP["no marker<br/>(no veil, re-evaluated)"]
  Q -->|"bucket 100/N … 100"| MARK["marker dimmed-BUCKET"]
  B["brightness: off | subtle | light | medium | strong<br/>(presets = full-veil endpoint)"]
  MARK --> LERP["lerpOpacity<br/>1 - bucket/100 × (1 - fullOpacity)"]
  B --> LERP
  LERP -->|"thumb opacity + grayscale(bucket/100)"| CSS["bucket-scoped CSS rules"]
  LERP -->|"text opacity"| CSS
```

- `brightness: off` disables the feature entirely — no markers, no CSS (the former
  `enabled` boolean; see Brightness Migration).
- `progressSteps: 1` ("1 Stufe") is the no-graduation state: every watched item gets the full
  veil (marker `dimmed-100`) immediately. `N > 1` splits the progress into N buckets of
  `100 / N` percent.
- Downward quantization (D1): a 49%-watched video at 2 steps gets no veil; 56% at 4 steps
  lands in the 50 bucket. Exact multiples are guarded by an epsilon (float step sizes,
  3 steps = 33.333…) and the final value floored to stable integers (33/66/100).
- `stepIntensity` (bug #5 fix) bends the bucket factor curve: `factor = (bucket/100)^exp`
  with exp 1 (subtle) / 0.5 (medium) / 0.34 (strong). Linear scaling made the 25% bucket
  nearly invisible (25% of the veil); medium raises it to 50%, strong to ~62%. The 100%
  bucket always keeps the exact brightness-preset endpoint. Emitted values are rounded to
  3 decimals (no float noise in CSS). The three GUI options (Gleichmäßig / Früh stark /
  Sehr früh stark) render one schematic L-axes curve glyph each — linear, square root,
  cube root — through `CURVE_ICONS` ([segmented-control.md](segmented-control.md)).
- The DOM pass is idempotent per item via the `dimmed-BUCKET` marker (ADR 0001): a real dim
  bucket is final, Polymer re-renders replace the nodes and re-run the pass. Items WITHOUT a
  bucket stay UNMARKED (no permanent `skip`) and are re-evaluated on every pass — YouTube
  hydrates the progress overlay asynchronously after the card render, so a late overlay (or a
  cross-device progress update) is still picked up (KOR-1).
- Hover reveal is always on: every bucket also emits the transition + reveal rules
  (`:hover` OR `:has(.ytSpecTouchFeedbackShapeHovered)` — the JS-driven hover class survives
  the mini-player overlay). Enter is instant; the veil fades back after 400 ms.

## Brightness Migration

- `dimWatched.enabled: false` maps to `brightness: "off"`; `enabled: true` keeps the saved
  brightness preset, and a missing or unknown preset falls back to `medium`. The legacy
  `highlightUnseen` flag follows the same mapping, and `enabled` is always deleted.
- Migration runs before the styling guard and is shared by load, import, and remote adopt.
  Dependency composition (`anyOf`) is owned by [field-model.md](field-model.md).

## Scope Boundaries

```mermaid
flowchart TB
  subgraph Supported["Supported (dim-watched)"]
    S1[Brightness enum off/subtle/light/medium/strong - off disables, presets are full-veil endpoints]
    S2[Progress graduation 1…10 Stufen - step count stored as a number, ADR 0006; buckets computed]
    S3[Step intensity Gleichmäßig/Früh stark/Sehr früh stark - bucket curve exponent, bug #5 fix]
    S4[Dependent rows disabled while dimming is off or only 1 step is active - anyOf rule]
    S5[Hover reveal incl. mini-player overlay case]
    S6[Grid pages: home, subscriptions, channel]
  end
  subgraph NotSupported["Deliberately not supported"]
    N1[Free-form opacity/percentage inputs - fixed step counts 1…10, ADR 0006]
    N2[Live progress re-evaluation while watching - render-time snapshot only]
    N3[Watch page + search - no grid items with progress bars]
    N4[Per-bucket brightness overrides - one preset, scaled by bucket factor]
    N5[Turning the hover reveal off - always on by design]
  end
```

## References

- Feature: `src/lib/core/features/dim-watched.ts`
- Settings: `src/lib/core/settings.ts` (`DimWatchedSettings`, `DEFAULT_SETTINGS.dimWatched`)
- GUI: `src/lib/gui/model/catalog.ts` (section `thumbnail`, gate `zones.thumbnail`)
- Tests: `src/lib/core/__tests__/dim-watched.test.ts`,
  `src/lib/core/__tests__/dim-watched.fixture.test.ts` (subscriptions fixture with real
  progress percentages 10/24/56/81/100)
- Decision records: [ADR 0001 — marker attribute over inline style](../adr/0001-marker-attribute-over-inline-style.md),
  [ADR 0006 — preset enums over free-form CSS inputs](../adr/0006-preset-enums-over-freeform-css-inputs.md)
- Design rules: [design-contracts.md](design-contracts.md)
- DOM fixture: `src/lib/core/__fixtures__/subscriptions-grid-item.fixture.html` (captured 2026-08-23)

Verified: 2026-12-07 — the permanent `skip` marker was removed: below the first step (and
without a hydrated overlay) items stay unmarked and are re-evaluated on every pass; only real
`dimmed-BUCKET` markers are final (KOR-1, regression tests in `dim-watched.dom.test.ts`).
Still valid as of 2026-11-22 — against `src/lib/core/features/dim-watched.ts` (brightness off guard, buckets, `normalizeProgressSteps` fallback, stepIntensity exponents 1/0.5/0.34, `data-yt-tweaks-dim` marker, liveApplyKeys), `src/lib/core/settings.ts` (`DimWatchedSettings`, `DIM_WATCHED_BRIGHTNESS_VALUES`, `DIM_WATCHED_PROGRESS_STEP_VALUES`, migrations), `src/lib/gui/model/catalog.ts` (section `thumbnail`, progressSteps 1…10 with `num`, `disabledBy`/`anyOf`) @ working tree (re-checked 2026-10-24 after the meta-split change: dim-watched feature + settings slice untouched; re-checked 2026-10-25 after the wording pass: VideoItemTab lost only Field `desc` props; re-checked 2026-10-25 after the ADR 0007 defaults change: DEFAULT_SETTINGS.dimWatched ships brightness "medium", progressSteps 3; 2026-11-18: section `thumbnail`, `areaKey: zones.thumbnail`; 2026-11-18: `hoverReveal` removed; 2026-11-18: `enabled` collapsed into brightness "off", stepIntensity labels Dezent/Mittel/Stark, dependent rows disabled via anyOf; 2026-11-18 — ADR consolidation (links repointed, rules moved to design-contracts.md); 2026-11-22: progressSteps enum off/half/third/quarter → number 1…10 with legacy migration, labels "1 Stufe"…"10 Stufen", stepIntensity disabled at 1 step; 2026-11-22: the three options carry the `CURVE_ICONS` axis glyphs (linear/root/cbrt) in the segmented control)
