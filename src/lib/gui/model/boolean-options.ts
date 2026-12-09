import type { FieldOption } from "./field.types";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: Boolean option sets — shared state pills for boolean segmented fields
// ─────────────────────────────────────────────────────────────────────────────
// * Positive state first: `VISIBILITY_OPTIONS` starts at the visible state
//   (`false`), `STATE_OPTIONS` at the active state (`true`). The stored value stays a
//   boolean; `Segmented` coerces the option value through its `bool` prop.

/** Element visibility: stored `false` = visible, `true` = hidden (hide-semantics paths). */
export const VISIBILITY_OPTIONS: FieldOption[] = [
    { value: "false", labelKey: "opt.visible" },
    { value: "true", labelKey: "opt.hidden" },
];

/* * Presence: stored `true` = visible, `false` = hidden. Use for POSITIVE `show*` /
     `*Icon` booleans — VISIBILITY_OPTIONS would invert those (stored `false` would be
     presented as visible). See design-contracts.md. */
export const SHOW_OPTIONS: FieldOption[] = [
    { value: "true", labelKey: "opt.visible" },
    { value: "false", labelKey: "opt.hidden" },
];

/** Feature/system state: stored `true` = active, `false` = inactive. */
export const STATE_OPTIONS: FieldOption[] = [
    { value: "true", labelKey: "opt.active" },
    { value: "false", labelKey: "opt.inactive" },
];
