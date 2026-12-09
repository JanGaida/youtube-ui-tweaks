import type { ChipColorMode } from "../settings";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: chip-colors — shared chip preset colors for home + watch features + GUI
// ─────────────────────────────────────────────────────────────────────────────
// * Single source of truth for the chip preset maps and the custom-hex boundary
//   check. Both chip features build their CSS from these maps, and the settings
//   catalog derives the segmented-control swatches from the same values, so the
//   GUI can never drift from the colors that are actually applied.

/** Chip role: selected (active) or non-selected (inactive) chip surface. */
export type ChipColorRole = "active" | "inactive";

/** Active-chip preset map: enum preset → CSS color (except "default"/"custom"). */
export const ACTIVE_CHIP_PRESETS: Record<Exclude<ChipColorMode, "default" | "custom">, string> = {
    red: "#cc0000",
    blue: "#0047b3",
    green: "#007700",
    purple: "#6b008f",
    orange: "#b35f00",
    white: "#f1f1f1",
    gray: "#606060",
    dark: "#272727",
};

/** Inactive-chip preset map: darker variants of the active hues (≈43% of the active value). */
export const INACTIVE_CHIP_PRESETS: Record<Exclude<ChipColorMode, "default" | "custom">, string> = {
    red: "#7a1010",
    blue: "#001f4e",
    green: "#003400",
    purple: "#2f003e",
    orange: "#4e2900",
    white: "#e5e5e5",
    gray: "#3f3f3f",
    dark: "#1c1c1c",
};

/** Regex for valid hex colors: #rgb | #rrggbb | #rrggbbaa. */
const HEX_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

/**
 * Checks a custom chip hex value.
 *
 * @param value - Raw stored hex string (may contain surrounding whitespace).
 * @returns True when the trimmed value matches `#rgb`, `#rrggbb` or `#rrggbbaa`.
 */
export function isValidChipHex(value: string): boolean {
    return HEX_RE.test(value.trim());
}

/**
 * Returns the effective CSS color for a mode+hex pair.
 *
 * ! Custom hex is re-validated HERE (CSS-injection guard): the GUI validator only FLAGS an
 *   invalid hex, but the value is still persisted — the CSS boundary must not interpolate
 *   garbage into a stylesheet rule. Invalid custom hex falls back to "no override".
 *
 * @param mode - The color mode (preset, "default", or "custom").
 * @param hex  - The hex value (only relevant when `mode === "custom"`).
 * @param role - Chip role selecting the active or inactive preset map.
 * @returns The CSS color, or null when there is no override (`mode === "default"`).
 */
export function resolveChipColor(mode: ChipColorMode, hex: string, role: ChipColorRole): string | null {
    if (mode === "default") return null;
    if (mode === "custom") return isValidChipHex(hex) ? hex.trim() : null;
    const presets = role === "active" ? ACTIVE_CHIP_PRESETS : INACTIVE_CHIP_PRESETS;
    return presets[mode] ?? null;
}

/**
 * Text color for a chip preset so the label keeps ≥ 4.5:1 contrast on the preset background.
 * Existing colored presets keep white; the neutral "white" preset needs dark text.
 *
 * @param mode - The color mode (preset, "default", or "custom").
 * @param role - Chip role (active vs inactive).
 * @returns The CSS text color, or an empty string for no override.
 */
export function chipPresetTextColor(mode: ChipColorMode, role: ChipColorRole): string {
    if (mode === "white") return "#0f0f0f";
    if (mode === "default" || mode === "custom") return role === "active" ? "#fff" : "";
    return "#fff";
}
