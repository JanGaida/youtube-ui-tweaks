// ─────────────────────────────────────────────────────────────────────────────
// MARK: Field description context
// ─────────────────────────────────────────────────────────────────────────────
// * `Field` owns the description node and exposes a getter for its id through Svelte
//   context. Controls read the id and wire it to `aria-describedby`, so the visible
//   description stays the accessible description after the option subtitle was
//   removed (design-contracts.md).

/** Context key for a getter that returns the field description element id. */
export const FIELD_DESC_ID = "yt-tweaks-field-desc-id";
