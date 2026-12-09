import type { Settings, FeedChipsSettings } from "../settings";
import type { ValidationError } from "../feature.types";
import { isValidChipHex } from "./chip-colors";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: chip-settings — scope resolution + shared validation for the chip features
// ─────────────────────────────────────────────────────────────────────────────
// * Helper module (NOT a feature, no registry entry). The three chip features own one slice
//   each; `chipSettings.mode` decides which slice is actually in effect:
//     - "separate" → the feature's own slice (home / watch / channel card)
//     - "uniform"  → `chipSettings.uniform` for all three surfaces
// * Read-time resolution keeps the mode switch lossless: the per-surface slices are never
//   overwritten, so switching back restores the previous per-surface configuration.
// * Validation runs on the RESOLVED slice; the returned prefix keeps error paths pointing at
//   the visible field (`feedChips.activeColorHex` vs. `chipSettings.uniform.activeColorHex`).

/** Resolved chip settings: the effective slice plus the settings prefix for error paths. */
export interface ResolvedChipSlice<T extends FeedChipsSettings> {
    /** Slice the feature must consume (own slice or the shared uniform slice). */
    slice: T;
    /** Settings prefix of `slice`; empty string = the caller's own (`settingsPath`) slice. */
    prefix: "" | "chipSettings.uniform";
}

/**
 * Resolves the effective chip slice for a feature.
 *
 * @param own      - The feature's own settings slice (used in `separate` mode).
 * @param settings - The full settings object (absent in unit tests / partial contexts).
 * @returns The resolved slice plus its settings prefix.
 */
export function resolveChipSlice<T extends FeedChipsSettings>(own: T, settings?: Settings): ResolvedChipSlice<T> {
    if (settings?.chipSettings?.mode === "uniform") {
        return { slice: settings.chipSettings.uniform as T, prefix: "chipSettings.uniform" };
    }
    return { slice: own, prefix: "" };
}

/**
 * Validates one chip slice: custom-hex fields must match the hex regex when their mode is
 * `"custom"`.
 *
 * @param c          - The resolved chip slice.
 * @param pathPrefix - Settings prefix for error paths (e.g. `"feedChips"`).
 * @returns Validation errors (empty when all valid).
 */
export function validateChipSlice(c: FeedChipsSettings, pathPrefix: string): ValidationError[] {
    const errors: ValidationError[] = [];
    if (c.activeColor === "custom" && !isValidChipHex(c.activeColorHex)) {
        errors.push({
            path: `${pathPrefix}.activeColorHex`,
            message: "Must be a hex color (#rgb | #rrggbb | #rrggbbaa)",
        });
    }
    if (c.inactiveColor === "custom" && !isValidChipHex(c.inactiveColorHex)) {
        errors.push({
            path: `${pathPrefix}.inactiveColorHex`,
            message: "Must be a hex color (#rgb | #rrggbb | #rrggbbaa)",
        });
    }
    return errors;
}
