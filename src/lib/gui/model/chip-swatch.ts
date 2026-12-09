import { ACTIVE_CHIP_PRESETS, INACTIVE_CHIP_PRESETS, isValidChipHex } from "../../core/features/chip-colors";
import type { ChipSwatchRole, OptionSwatch } from "./field.types";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: chip-swatch — catalog/color value → decorative segmented swatch
// ─────────────────────────────────────────────────────────────────────────────
// * The GUI must show the same colors the chip features apply, so preset colors come
//   from the shared chip-color maps rather than a second hardcoded palette.
// * `default` means "no override" → diagonal stripes; `custom` shows the live valid hex
//   and falls back to black (the white/gray ring is CSS-only).

/**
 * Builds the decorative swatch for one chip color option.
 *
 * @param mode - Stored chip color mode (preset, "default", or "custom").
 * @param role - Chip role selecting the active or inactive preset map.
 * @param hex  - Live custom hex value (only relevant when `mode === "custom"`).
 * @returns The swatch descriptor, or undefined for an unknown mode.
 */
export function buildChipSwatch(mode: string, role: ChipSwatchRole, hex: string): OptionSwatch | undefined {
    if (mode === "default") return { kind: "striped" };
    if (mode === "custom") {
        const trimmed = hex.trim();
        return { kind: "custom", color: isValidChipHex(trimmed) ? trimmed : "#000000" };
    }
    const presets = role === "active" ? ACTIVE_CHIP_PRESETS : INACTIVE_CHIP_PRESETS;
    const color = (presets as Record<string, string>)[mode];
    return color ? { kind: "solid", color } : undefined;
}
