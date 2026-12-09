# ADR 0066: Coverage badge data as a release asset — no third-party coverage service

- Status: accepted (2026-11-22)
- Deciders: human + agent session
- Applies to: `.github/workflows/ci.yml`, `.github/workflows/release-please.yml`,
  `vitest.config.ts`, `package.json`, `README.md`, `docs/architecture/testing.md`,
  `.gitignore`, `.prettierignore`
- **Related:** [ADR 0008](0008-release-please-automation-contract.md),
  [ADR 0009](0009-squash-merge-and-pr-title-contract.md),
  [ADR 0003](0003-fixture-based-testing.md) (Playwright carries the behavioral layer)

## Context

The README needs a coverage chip. The same constraints that shaped
`redirect-rules` ADR 0047 apply here:

- **GitHub Code Quality** (Cobertura upload) needs GitHub Team/Enterprise, bills per committer
  and exposes **no badge URL** — unusable on a free personal repository.
- **Codecov / Coveralls** require an account and an upload-token secret; this project avoids
  that dependency for a static userscript.
- `main` is protected (ADR 0009), so an automatically committed badge file would need a write
  path outside the PR flow.

Two facts make a local solution possible: shields.io renders a badge from any public JSON URL,
and the release workflow already holds `contents: write`. A GitHub release asset therefore
carries the value without touching `main`.

A second constraint narrows the badge mode: shields' **endpoint** badge rejects `github.com`
URLs ("domain is blocked", verified for ADR 0047 on 2026-11-22), while its **dynamic JSON**
badge fetches GitHub release assets through their redirects.

Two scope constraints shape the metric:

- The UI contract lives in Svelte components and is covered by Playwright against captured
  fixtures (ADR 0003). No Vitest test renders a component, so component markup is not part
  of the unit-coverage denominator (amendment 2026-12-09).
- `src/lib/dev/**` is dev-only capture tooling (`capture.ts` 941 lines,
  `CaptureProgress.svelte` 184 lines). `__DEV_CAPTURE__` is `false` in the prod build
  (`vite.config.ts`), so the import and its `if (false)` block are dead-code-eliminated.
  Counting it would put ~1,100 never-shipped lines into the denominator.

## Decision

1. **Measure unit line coverage** with Vitest's V8 provider over `src/**/*.ts`. Svelte
   markup is E2E-owned (ADR 0003) and leaves the denominator; the `.svelte.ts` rune modules
   stay in scope because they carry logic. Excluded: `src/**/__tests__/**`, `src/**/*.d.ts`,
   and `src/lib/dev/**` (dev-only, dead-code-eliminated). No `coverage.thresholds` are
   configured: the badge is a gap signal and must never block a pull request.
2. **Run coverage in the CI gate.** The `gate` job uses `npm run test:coverage` instead of
   `npm test`, so a broken coverage toolchain fails early rather than first at release time.
3. **Use the Vitest json-summary as the badge input.** The reporter already exposes
   `total.lines.pct`; no bespoke badge schema exists, so the badge cannot drift from the
   measured value.
4. **Publish the summary as a release asset.** A separate `coverage-asset` job runs
   `npm run test:coverage` on the release tag when this run created a release, then uploads
   the summary as `coverage-summary.json` with `gh release upload --clobber`. The job is
   separate from the `.user.js` asset job so a coverage failure can never block the
   userscript upload.
5. **The README chip is a shields.io dynamic JSON badge** over
   `https://github.com/JanGaida/youtube-ui-tweaks/releases/latest/download/coverage-summary.json`
   with `query=$.total.lines.pct`, a `%` suffix and a fixed informational (blue) color. The
   endpoint badge is not used because shields blocks `github.com` for it. No account, token,
   branch push or self-hosted service is involved; shields only renders the SVG.
6. **Generated artifacts stay out of the repository and the format gate**: `coverage/` is
   listed in `.gitignore` and `.prettierignore` (the CI gate runs coverage before
   `format:check`).
7. **Provider and runner move in lockstep**: `@vitest/coverage-v8` is pinned to the exact
   `vitest` version; bump both together.

**Rule of thumb:** the badge is a gap signal, not a gate — it shows what unit tests exercise,
while Playwright carries the behavioral coverage.

> **Amendment 2026-12-09 — TypeScript-only unit coverage**
>
> Decision 1 narrows the denominator from `src/**/*.{ts,svelte}` to `src/**/*.ts`. Svelte
> markup is E2E-owned and no longer counted at 0 %, so the headline number measures
> TypeScript logic instead of scope geometry; the higher value follows from the narrower
> denominator, not from more tests. Same rationale as `redirect-rules` ADR 0048. All other
> decisions are unchanged.

## Consequences

**Positive:**

- The chip ships without a third-party coverage account, token or paid plan.
- The badge value is Vitest's own summary output; there is no parallel badge format to keep
  in sync.
- The separate job keeps the userscript release path intact, and the dev-only capture
  tooling does not distort the number.

**Negative:**

- The badge updates per release, not per merge; it shows "not found" until the first release
  that carries the asset.
- No per-pull-request diff coverage and no threshold enforcement.
- UI lines have no unit metric at all; their only signal is the Playwright suite.
- The chip shows the raw two-decimal percentage and a fixed blue color; a value-based color
  band is unavailable because the endpoint badge blocks `github.com`.
- A missed asset upload repairs itself only with the next release (the job has no manual tag
  path).
- Tests run twice per release (gate and coverage job); cross-workflow artifact reuse was
  rejected as more coupling than it saves.

## References

- Coverage config: `vitest.config.ts`
- Badge input: the Vitest json-summary reporter (`total.lines.pct`)
- Release job: `.github/workflows/release-please.yml` (coverage-asset)
- Gate: `.github/workflows/ci.yml`
- User-facing chip: `README.md`
- Testing contract: `docs/architecture/testing.md`
- Prior release contract: [ADR 0008](0008-release-please-automation-contract.md)
- Merge/protection contract: [ADR 0009](0009-squash-merge-and-pr-title-contract.md)
- Sibling implementation with the same badge mechanics: `redirect-rules` ADR 0047
