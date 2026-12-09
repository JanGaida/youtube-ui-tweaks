# ADR 0057: Fixture ingest + declarative scene catalog

- Status: accepted (2026-11-17)
- Deciders: human + agent session
- Applies to: `src/lib/dev/`, `scripts/fixtures-*.mjs`, `src/lib/core/__fixtures__/`,
  `docs/architecture/testing.md`, `CONTEXT.md`

## Context

ADR 0003 fixed the split between capture (real Firefox, manual) and execution (local fixtures,
automated). The capture step itself still had four manual stages: build the dev script, install it
in Tampermonkey, run the TM menu batch, and move the downloaded files into
`src/lib/core/__fixtures__/`. Three problems followed:

1. **Moving files is lossy.** Firefox never overwrites a download — it creates `file (1).html`.
   A recapture can therefore leave the old fixture in place while the overlay reports success.
2. **New scenes require code changes.** Scene definitions lived in `FIXTURE_PRESETS` inside
   `capture.ts`, so every new page/variant needed a rebuild **and** a Tampermonkey re-install.
3. **Wrong pages were captured silently.** The batch fell back to "capture the current page" when
   SPA navigation found no anchor (`search-grid-item`, `channel-grid-item`), and page readiness
   was a fixed 1 s delay after `yt-navigate-finish`. Both produce plausible-looking fixtures for
   the wrong state.

The catalog had already drifted from reality: seven fixtures existed on disk that were not
presets (`recommendation-survey`, `artist-mixes-shelf`, `watch-recommendations`,
`playables-shelf`, `lockup-meta-split`, `lockup-title-clamp-menu`, `member-only-lockup`), some of
them synthetic.

## Decision

1. **Local ingest instead of file moving.** `npm run fixtures:capture` starts a loopback-only
   HTTP server (`scripts/fixtures-serve.mjs`) with a per-run token and opens
   `https://www.youtube.com/#yt-tweaks-capture=<port>.<token>`. The dev build auto-starts the
   batch, POSTs every fixture via `GM_xmlhttpRequest` (extension context, so YouTube's
   `connect-src` CSP does not apply), and the server writes atomically into `__fixtures__/`.
   A POST failure falls back to the previous download path, so a dead server never loses a run.
2. **The catalog is data, not code.** `src/lib/dev/fixtures/scenes.json` is the single source of
   truth for scenes, variants, guards, actions, readiness and targets. The automated run fetches
   it from the server, so adding a scene means editing JSON — no rebuild, no TM re-install. The
   embedded copy is only the manual TM-menu fallback.
3. **State variants are opt-in.** A variant (`<scene>--<variant>.fixture.html`) describes the same
   page in a different state (logged-out, membership, locale, layout experiment). Variants never
   run in an implicit "all" selection.
4. **Guards gate the write.** Scenes declare observable `requires` assertions. An unmet guard
   marks the scene `blocked` and writes nothing; required probes that match nothing reject the
   ingest. Readiness is `waitFor` (selector/count) plus a `settleMs` quiet window over the capture
   roots, replacing the fixed delay.
5. **Captures run on a pristine page.** The launcher hash selects a clean page load (CSS,
   features, observer, anonymize suppressed for that load, nothing persisted). Fixtures must not
   contain our own transforms (`data-yt-tweaks-*`, shortened text, hidden entries); the ingest
   rejects marked DOM and the meta URL is stripped of the launcher hash, which carries the run
   token.
6. **Manual-only scenes are declared, not guessed.** A scene that needs state the batch cannot
   reach (no matching SPA anchor such as `/@YouTube`, membership content in the active account) is
   marked `"manual": true` and excluded from the implicit "all" selection. It is captured via the
   TM menu **Capture Scene (current page)…** after the human navigates there.
7. **The dev-only transport stays out of production.** `GM_xmlhttpRequest` and
   `@connect 127.0.0.1` are added to the userscript header only when `__DEV_CAPTURE__` is set;
   the prod build is verified to contain neither the grant nor the capture code.

Fixtures remain deliberately gitignored (real account data). Synthetic/matrix entries are marked
`origin: "synthetic"` in the catalog so checks do not report them as missing or stale.

## Consequences

**Positive:**

- One command replaces four manual stages; files land at the correct path with correct names and
  atomic overwrite semantics.
- New scenes/variants are catalog edits plus `npm run fixtures:new`; the hot-loaded catalog removes
  the rebuild loop that made experimentation expensive.
- A wrong page or a missing precondition can no longer overwrite a good fixture — the failure is
  visible as `blocked` with a reason.
- `fixtures:check` surfaces catalog/file/test drift (orphans, missing captures, stale dates,
  required probes that are not probed).

**Negative:**

- The dev flow now depends on a local Node server and on Tampermonkey granting
  `GM_xmlhttpRequest` + `@connect`. A transport spike is required before relying on it; the
  documented fallback is a dedicated Firefox profile with staged downloads.
- Two runtimes share the catalog: `catalog.js` is deliberately JavaScript (JSDoc + `checkJs`) so
  the browser bundle, the Node scripts and Vitest can import the same implementation.
- Capture still needs a human with a logged-in Firefox; guards can only observe state exposed in
  the light DOM, so membership/brand-account state must be selected explicitly.
- Fixtures stay point-in-time snapshots (unchanged from ADR 0003); the report records the capture
  date so staleness is visible.

## References

- Architecture doc: [testing.md](../architecture/testing.md)
- Workflow: `CONTEXT.md` "Fixture Capture (dev-only)"
- Catalog: `src/lib/dev/fixtures/scenes.json`, `src/lib/dev/fixtures/catalog.js`
- Tooling: `scripts/fixtures-capture.mjs`, `scripts/fixtures-serve.mjs`,
  `scripts/fixtures-check.mjs`, `scripts/fixtures-new.mjs`
- Predecessor: [ADR 0003](0003-fixture-based-testing.md)
