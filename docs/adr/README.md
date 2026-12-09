# ADR Directory — Policy

An ADR records an **architecture contract** that is expensive to reverse. It is not a
changelog for visual iterations and not a place for rationale that belongs in a component
doc.

## When an ADR is allowed

Create one only when **all** of these are true:

1. The decision binds at least two modules **or** a build/release/test/persisted-schema
   contract.
2. Reversing it needs coordinated code changes or a data migration.
3. Explicit human approval was given — in an approved plan or in-session.

One exception: a product-level policy that governs many defaults (see ADR 0007).

Never create an ADR for colors, spacing, control anatomy, copy, layout polish or
one-component behavior.

## What to do instead

- Durable UI/design rules → [design-contracts.md](../architecture/design-contracts.md) or
  the owning component doc.
- Settings migrations → the owning component doc plus the changelog.
- A changed decision → amend the existing ADR in place: update the normative
  Decision/Consequences text and add a dated `**Amendment YYYY-MM-DD — ...**` note. Do not
  create a successor ADR unless the decision is actually reversed and the old rationale is
  misleading; never leave contradictory body text behind the note.
- A new visual iteration → edit the component doc and update its `Verified:` footer.

## Format

- One file per decision: `NNNN-short-title.md`; Nygard structure — Context, Decision,
  Consequences.
- Required header:
  `- Status: accepted|superseded|deprecated (YYYY-MM-DD)` and
  `- Deciders:` naming the approving human; for an in-session approval,
  `human + agent session` is sufficient. A legacy month-only status date (`YYYY-MM`) is
  accepted with a gate warning — do not invent a day.
- Numbers are stable. Gaps are intentional. Never renumber or delete an ADR without human
  approval.
- Deleted ADRs are removed from the tree. Committed versions remain reachable through git
  history.

## Enforcement

`npm run docs:check` enforces:

- unique ADR numbers (filename and title agree),
- a valid `Status:` value with a date (`YYYY-MM-DD`; legacy `YYYY-MM` warns),
- every ADR listed exactly once in `docs/architecture/INDEX.md`,
- link integrity for every ADR reference,
- repo-owned paths referenced from an ADR must exist (external engine sources stay prose),
- a soft budget: warns when the directory holds more than 20 ADRs.

Process enforcement lives in `AGENTS.md`, the skill `arch-docs` and the pull-request
template checklist.
