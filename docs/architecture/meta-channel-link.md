# meta-channel-link — Architecture

Turns a lockup metadata row (`channel – views – date`) into an interactive row on grid pages
and the watch recommendation sidebar: hover changes only the metadata text color
(secondary → primary), a row click opens the first channel, a click on a linked later channel
opens that channel, and a collab row opens the native avatar-stack channel menu.
Diagrams depict relationships, structure, and boundaries — no implementation details.

## Component Structure

```mermaid
flowchart TB
  subgraph Core["core/"]
    REG["registry.ts"]
    F["features/meta-channel-link.ts<br/>metaChannelLinkFeature"]
    H["meta-channel-link.ts<br/>markMetaChannelRows / runMetaChannelLink<br/>restoreMetaChannelLink"]
    SET["settings.ts<br/>MetaChannelLinkSettings"]
  end
  subgraph GUI["gui/"]
    CAT["model/catalog.ts<br/>section: meta-channel-link"]
    NAV["navigation/categories.ts"]
  end
  subgraph YT["YouTube lockup DOM"]
    ROW[".ytLockupMetadataViewModelMetadata<br/>.ytContentMetadataViewModelMetadataRow"]
    TEXT[".ytContentMetadataViewModelMetadataText"]
    LEAD[".ytContentMetadataViewModelLeadingIcon"]
    LINK["a[href] channel path"]
    STACK["yt-avatar-stack-view-model[role=button]<br/>in .ytLockupMetadataViewModelAvatar"]
    CSS["#yt-tweaks-css"]
  end

  CAT -->|"toggleKey metaChannelLink.enabled"| SET
  NAV -->|"section anchor"| CAT
  REG -->|"run: runMetaChannelLink"| F
  REG -->|"css: text color only"| F
  F -->|"mark + delegate"| H
  H -->|"candidates before"| LEAD
  H -->|"marker attributes"| ROW
  H -->|"marker attributes"| TEXT
  H -->|"validates destination"| LINK
  H -->|"collab fallback"| STACK
  F -->|"rules scoped to markers"| CSS
```

## Decision Flow: mark and resolve

```mermaid
flowchart TB
  ROW["metadata row"] --> CAND{"metadata texts before<br/>leading icon"}
  CAND -->|"none"| SKIP["no marker<br/>row untouched"]
  CAND -->|"one or more"| ANCHOR{"channel anchor in<br/>a candidate?"}
  ANCHOR -->|"yes"| MARK["mark row + candidates<br/>linked candidates get link marker"]
  ANCHOR -->|"no"| STACK{"collab avatar stack<br/>in the lockup?"}
  STACK -->|"yes"| COLLAB["mark row + candidates<br/>+ collab marker"]
  STACK -->|"no"| HOVER["mark row + candidates<br/>hover-only; click consumed"]
  MARK --> CLICK{"click target"}
  COLLAB --> CLICK
  HOVER --> CLICK
  CLICK -->|"a[href] / button / role=button"| NATIVE["native behavior"]
  CLICK -->|"modifier key or active selection"| NATIVE
  CLICK -->|"collab row"| MENU["stack.click()<br/>native collab channel menu"]
  CLICK -->|"no channel anchor"| NOOP["consume click<br/>no navigation"]
  CLICK -->|"channel candidate"| TARGET["that candidate"]
  CLICK -->|"views / date / blank"| FIRST["first linked candidate"]
  TARGET --> HAS{"candidate has<br/>channel anchor?"}
  FIRST --> HAS
  HAS -->|"yes"| NAV["anchor.click()<br/>YouTube SPA navigation"]
  HAS -->|"no"| NOOP["consume click<br/>no navigation"]
```

- Channel candidates are **structural**, not text-pattern based: every
  `.ytContentMetadataViewModelMetadataText` in document order before the first
  `.ytContentMetadataViewModelLeadingIcon`. The leading icon is the stable divider between
  channel names and views/date (same anchor meta-split uses).
- A row with candidates is always **hover-marked** (the extended hover box). Click targets
  are layered on top: **linked** when a candidate contains a channel path
  (`/@…`, `/channel/…`, `/c/…`, `/user/…`) on the current host or youtube.com; **collab**
  when there is no anchor but the lockup (or item root) contains
  `.ytLockupMetadataViewModelAvatar yt-avatar-stack-view-model[role="button"]`.
  Rows with neither are hover-only; a click is consumed without navigation. Badge rows stay
  untouched.
- Lockup hosts differ live: `yt-lockup-metadata-view-model` /
  `.ytLockupMetadataViewModelHost` (current) and `yt-lockup-view-model` /
  `.ytLockupViewModelHost` (older). The avatar-stack lookup checks the metadata host first
  and falls back to `ytd-rich-item-renderer` / `ytd-video-renderer` / `ytd-compact-video-renderer`.
- Marker attributes (ADR 0001): `data-yt-tweaks-meta-channel-row`,
  `data-yt-tweaks-meta-channel`, `data-yt-tweaks-meta-channel-link`,
  `data-yt-tweaks-meta-channel-collab`. Markers drive the click targets only; the click
  listener is a single capture-phase listener on `document` (ADR 0002).
- Hover is **pure CSS** on the metadata row: every
  `.ytContentMetadataViewModelMetadataText` inside
  `.ytContentMetadataViewModelMetadataRow` turns primary on hover. No marker, no `:has()`,
  no lockup dependency — the highlight cannot be skipped by a missing marker. Only `color`
  changes: no background, no border, no underline; the leading icon and delimiters keep
  their native color. Click targets still resolve per candidate (the hovered name for x+1),
  but the visual highlight is row-wide.
- **Live color token finding (2026-11-18):** `getPropertyValue('--yt-spec-text-primary')`
  is empty on the user's live page. A `currentColor` fallback therefore repainted the
  existing gray (invisible no-op). The rule now uses YouTube's actual primary colors as
  fallbacks per theme: `#f1f1f1` under `html[dark]`, `#0f0f0f` under `html:not([dark])`;
  `-webkit-text-fill-color: currentColor` covers fill overrides.
- Linked navigation clicks the resolved anchor (`anchor.click()`), preserving YouTube's SPA
  router. Collab navigation clicks the avatar stack, opening YouTube's native channel menu.
  A re-entrancy flag prevents the synthetic click from hitting the same capture listener.
- Modifier clicks (Ctrl/Meta/Shift/Alt), non-primary buttons, real interactive descendants
  and an active text selection keep their native behavior. All other clicks inside a marked
  row are consumed, so a plain channel name can never fall through to the video.
- Live-apply on `metaChannelLink.enabled`: restore removes the listener and all markers,
  then the normal pass re-runs. The wildcard page declaration keeps the listener valid across
  SPA navigation without stale per-page state.

## Scope Boundaries

```mermaid
flowchart TB
  subgraph Supported["Supported (meta-channel-link)"]
    S1["Linked lockup rows with a native channel anchor"]
    S2["Collab lockup rows with a native avatar stack"]
    S3["Hover: metadata text color secondary → primary only"]
    S4["Linked row click: first channel (SPA anchor click)"]
    S5["Later linked channel name: that channel"]
    S6["Collab row click: native avatar-stack channel menu"]
    S7["Guards: modifiers, non-primary buttons, text selection, interactive descendants"]
    S8["Live toggle + kill-switch restore"]
    S9["Hover-only columns: candidates without anchor/stack — click consumed"]
  end
  subgraph NotSupported["Deliberately not supported"]
    N1["Direct per-channel navigation in collab rows — the DOM has no channel hrefs"]
    N2["Synthesized handle URLs or search fallbacks - no invented destinations"]
    N3["Watch-page owner block — only lockup metadata rows"]
    N4["Keyboard activation (tabindex / Enter) — row stays a non-focusable text line"]
    N5["Choosing a channel inside the native collab menu — YouTube owns that popup"]
  end
```

- **Live collab reality (2026-11-17 fixture + user DOM 2026-11-18):**
  `home-grid-item.fixture.html` contains a two-name row (`Spud The King` / `und Schwingy`);
  the user's live row (`Polarity Ambient` / `und 2 weitere`) is the same shape. Neither name
  is an `<a>`; the only anchors in the lockup are the thumbnail and title video links.
  The avatar stack (`yt-avatar-stack-view-model`, `role="button"`,
  `aria-label="Collab-Kanäle"`) has no per-channel hrefs. When the stack is present, the row
  opens the native menu; otherwise it stays hover-only and the click is consumed.
- If YouTube links a channel in a multi row in the future, the linked path works without
  code changes; the fixture test asserts the current menu-only shape.

### Correction note

The first implementation used the OS selection colors (`Highlight`/`HighlightText`), which
rendered as a blue background in the YouTube dark theme. The highlight is now text-color-only
(`secondary → primary`) and pure CSS on the metadata row — no marker, `:has()`, or lockup
dependency. The live color token was empty, so the CSS uses theme-specific `#f1f1f1` /
`#0f0f0f` fallbacks. The first implementation also left collab rows untouched; they are now
hover-marked and open the native avatar-stack menu when the stack is present (user decision
2026-11-18). No synthetic URLs were added.

## References

- Feature: `src/lib/core/features/meta-channel-link.ts`
- DOM pass + delegation: `src/lib/core/meta-channel-link.ts`
- Settings: `src/lib/core/settings.ts` (`MetaChannelLinkSettings`)
- GUI: `src/lib/gui/model/catalog.ts` (section `meta-row`, gate `zones.metaRow`),
  `src/lib/gui/navigation/categories.ts`
- Tests: `src/lib/core/__tests__/meta-channel-link.test.ts`,
  `src/lib/core/__tests__/meta-channel-link.fixture.test.ts`,
  `e2e/tests/meta-channel-link.spec.ts`
- Related docs: [text-shorten.md](text-shorten.md), [grid-styling.md](grid-styling.md)
- Design rules: [design-contracts.md](design-contracts.md)
- Fixture: `src/lib/core/__fixtures__/home-grid-item.fixture.html` (captured 2026-11-17,
  gitignored by design)

Verified: 2026-12-07 — the pass resolves each candidate's channel anchor once per row instead
of up to three times (PER-4); behavior unchanged. Still valid as of 2026-11-18 — against
`src/lib/core/features/meta-channel-link.ts`, `src/lib/core/meta-channel-link.ts`, `src/lib/core/settings.ts`, `src/lib/gui/model/catalog.ts`, `src/lib/gui/navigation/categories.ts`, `src/lib/core/__tests__/meta-channel-link.test.ts`, `src/lib/core/__tests__/meta-channel-link.fixture.test.ts`, `e2e/tests/meta-channel-link.spec.ts` @ working tree (text-color-only hover; linked rows navigate; collab rows open the native avatar-stack menu; re-verified 2026-11-18 for the video-item zone hierarchy: `areaKey: zones.metaRow`, feature behavior unchanged; 2026-11-18 — ADR consolidation (links repointed, rules moved to design-contracts.md)
