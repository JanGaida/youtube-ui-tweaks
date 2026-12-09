# ADR 0048: `disabledBy` blocks when the rule matches

- Status: accepted (2026-11-17; amended 2026-11-22 and 2026-12-08 — ads group gates are the
  three-state `mode` field, not `toggleKey`/`disabledBy`)
- Amendment 2026-11-22: the ads sections no longer declare `toggleKey`/`disabledBy`; their
  group gate is the three-state `mode` enum (a body field, item rows hidden via `visibleWhen`).
  The `disabledBy` semantics above are unchanged and still apply to the guide sections.
- Deciders: human + agent session
- Applies to: `src/lib/gui/model/field.types.ts`, `src/lib/gui/model/catalog-utils.ts`,
  `src/lib/gui/model/catalog.ts`, `src/lib/gui/components/SectionList.svelte`,
  `src/lib/gui/components/FieldRenderer.svelte`
- **Related:** `docs/architecture/field-model.md` (section toggles are real gates; guide
  sections declare `disabledBy: { path: "guide.enabled", equals: false }`; the catalog is the
  metadata source)
- **Extended by:** `Dependency.anyOf` OR-composition (see `docs/architecture/field-model.md`);
  `ruleMatches` stays the single evaluator.

## Context

The field model exposes three declarative rules: `visibleWhen`, `dependsOn` and `disabledBy`.
`disabledBy` was documented and implemented as "disabled **unless** the rule matches" in both
consumers (`SectionList`, `FieldRenderer`), while every catalog declaration used it as
"disabled **when** the rule matches":

- `ads-promotions` sections declare both the header switch (`toggleKey: "ads.<group>.enabled"`)
  and `disabledBy: { path: "ads.<group>.enabled", equals: false }`.
- Six `guide-sidebar` sections declare `disabledBy: { path: "guide.enabled", equals: false }`.

With the "unless" implementation, `equals: false` was inverted twice: the ads body was disabled
while the group was ON and again while it was OFF, so every visibility segmented control in
"Werbung & Promotion" was permanently inert (user-reported 2026-11-17). The guide declarations
were latent metadata (rendered by the bespoke `GuideSidebarTab`, not `SectionList`) but would
have produced the same defect at the next renderer migration.

The rule name reads as a condition ("disabled by X"), it is the natural counterpart of
`dependsOn` ("inactive unless X"), and all authoring sites already relied on that reading.

## Decision

1. **Semantics:** `disabledBy` disables a field/section body **while the rule matches**.
   `visibleWhen` renders while the rule matches; `dependsOn` allows/inactivates while the rule
   matches (amber hint otherwise). `ruleMatches()` stays the single evaluator — consumers never
   negate its result.
2. **Single section resolver:** `catalog-utils.isSectionBodyDisabled(section, settings)` combines
   the header switch (`toggleKey`, honoring `toggleInverted`) with `disabledBy`; `SectionList`
   calls it instead of re-implementing the gates.
3. **Declarations stay declarative:** the guide sections keep
   `disabledBy: { path: "guide.enabled", equals: false }`. The ads sections no longer declare
   `toggleKey`/`disabledBy` — their group gate is the three-state `mode` body field, with item
   rows hidden through `FieldDef.visibleWhen` (2026-11-22 amendment).
4. **Contract docs move with the code:** `field.types.ts` comments, `field-model.md` and the
   ads architecture doc state the blocked-when-matched rule explicitly.

## Consequences

- **Positive:** the ads visibility pills are interactive again whenever the section switch is ON;
  OFF still inerts the body (header switch remains clickable). Field-level and section-level
  `disabledBy` finally share one meaning, so future gates cannot silently invert. The guide
  metadata becomes truthful if those sections ever move to `SectionList`.
- **Negative:** the model contract changed; any out-of-tree consumer written against the former
  "unless" reading would have to drop its negation. In this repository only `SectionList` and
  `FieldRenderer` evaluated `disabledBy`, and no field currently declares it.
- **No migration:** no settings path, value or default changed. The fix is presentation/behavior
  only and survives reloads.

## Alternatives considered

- **Invert the nine catalog declarations to `truthy: true`.** No code change, but every author
  must write the _enabled_ condition under a prop named `disabledBy`, and the negation stays
  duplicated at each authoring site — the exact pattern that produced this bug.
- **Remove the redundant `disabledBy` from the three ads sections only.** Fixes the symptom, but
  leaves the six guide declarations latently inverted and keeps the misleading contract.
- **Rename the prop to `disabledWhen`.** Clearer, but a cross-file rename with no behavioral
  benefit; the documented semantics plus the single evaluator achieve the same clarity.

## References

- Model: `src/lib/gui/model/field.types.ts`, `src/lib/gui/model/catalog-utils.ts`,
  `src/lib/gui/model/catalog.ts`
- Rendering: `src/lib/gui/components/SectionList.svelte`,
  `src/lib/gui/components/FieldRenderer.svelte`, `src/lib/gui/components/Section.svelte`
- Tests: `src/lib/gui/model/__tests__/catalog.test.ts`, `e2e/tests/ads-section-gates.spec.ts`
- Docs: [field-model.md](../architecture/field-model.md), [ads-hide.md](../architecture/ads-hide.md)

## Amendment

- 2026-11-22: The ads category now has four sections — the `membership` section was split out of
  `promo`/`watchPage`. The `disabledBy`/`toggleKey` semantics themselves are unchanged; the
  membership section is toggle-free and body-interactive like the other ads sections.
