# ADR 0003: Fixture-based testing — capture in real browser, E2E against local fixtures

- Status: accepted (2026-08, re-verified 2026-09-09; amended 2026-12-08 — capture mechanism
  now points at ADR 0057)
- Deciders: human + agent session
- Applies to: whole test architecture (`docs/architecture/testing.md`, `e2e/`,
  `__fixtures__/`, `src/lib/dev/capture.ts`)

## Context

The userscript's primary maintenance risk is **YouTube DOM drift**: selectors and aria-labels
(`ytd-*` custom elements, locale-dependent strings like "Teilen") rot silently when YouTube
ships changes. Tests must therefore run against **real YouTube DOM**, but:

1. YouTube's bot detection silently withholds grid data from automation-controlled browsers
   (Playwright-driven pages render a skeleton shell) — E2E against live youtube.com is
   infeasible for content-dependent tests.
2. Live-YouTube CI runs need cookies/logins, violate ToS risk limits, and are non-deterministic.
3. jsdom cannot execute Polymer or shadow DOM — full-page simulation is impossible.

## Decision

Split verification into a **capture** step (manual, real browser) and an **execution** step
(automated, local fixtures):

1. **Capture** (dev build only, gated by `__DEV_CAPTURE__`): the current mechanism is the
   loopback ingest from [ADR 0057](0057-fixture-ingest-and-declarative-scene-catalog.md) —
   `npm run fixtures:capture` starts a token-guarded loopback server, the dev build
   auto-starts the batch, and the server writes `*.fixture.html` atomically into
   `src/lib/core/__fixtures__/`; the Tampermonkey menu capture is the manual fallback.
   Capture is never automated in CI and still needs a human with a logged-in Firefox.
2. **Execution** (CI-safe): Vitest runs selector/feature transforms against the captured
   fixtures (jsdom); Playwright E2E injects polyfill + built userscript into a local
   fixture server (`http :4174`) — no live YouTube, no cookies.

## Consequences

**Positive:**

- Selector regressions surface as red fixture tests the moment a recapture happens after a
  YouTube change — test rot becomes visible instead of silent.
- CI is fully local: no cookies, no bot detection, deterministic, fast.
- Fixtures double as documentation of the YouTube DOM contract per feature.

**Negative:**

- Fixtures are **point-in-time snapshots** — they go stale between YouTube changes until
  someone recaptures manually. The staleness is inherent and accepted (tests fail loudly on
  drift, which is the trigger to recapture).
- jsdom cannot cross shadow boundaries: selectors inside shadow DOM are marked
  `shadowBoundary: true` in fixture meta and verified manually (~20–30% of selectors).
- Fixture capture still requires a human with a real Firefox — the only non-automated
  input; the ingest itself is one command and writes atomically.

## References

- Architecture doc: [testing.md](../architecture/testing.md)
- Capture tooling: `src/lib/dev/capture.ts`, `e2e/` (config: `playwright.config.ts`)
- Capture mechanism: [ADR 0057](0057-fixture-ingest-and-declarative-scene-catalog.md)
- CONTEXT.md "Fixture Capture (dev-only)" section (workflow)
