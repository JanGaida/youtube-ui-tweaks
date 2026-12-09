// ─────────────────────────────────────────────────────────────────────────────
// MARK: Field model — declarative GUI metadata for the settings panel
// ─────────────────────────────────────────────────────────────────────────────
// * This model is the single source of truth for the new settings shell:
//   start page, section chips, command palette, dependency hints and import
//   validation all derive from it. Renderers map `kind` to the existing
//   control components; bespoke categories (menubar drag list, guide drag lists,
//   system debug/status) are still rendered by their dedicated components but keep
//   their metadata here so search/validation work uniformly.

import type { CategoryId } from "../navigation/categories";
import type { StepperUnitAlternative } from "./stepper-units";

/** Control kind of a field. */
export type FieldKind = "select" | "segmented" | "text" | "stepper" | "slider" | "custom";

/** Chip role for color swatches in segmented controls (selected vs non-selected chip). */
export type ChipSwatchRole = "active" | "inactive";

/** Decorative swatch rendered before a segmented option label. */
export type OptionSwatch = { kind: "solid"; color: string } | { kind: "striped" } | { kind: "custom"; color: string };

/** One selectable option; labels are i18n keys (or a literal label for em/log values). */
export interface FieldOption {
    value: string;
    /** i18n label key. */
    labelKey?: string;
    /** Literal label (used where the value itself is the label, e.g. "0.9 em"). */
    label?: string;
    /** Params for `t(labelKey, params)` (e.g. column count). */
    labelParams?: Record<string, string | number>;
    /** Rendered as the second line of the segment pill (size/spacing/unit hints like "1.1/1.5rem"). */
    labelSuffix?: string;
    /**
     * Second line derived from a fixed millisecond value, locale-formatted as seconds
     * (e.g. "(0,5s)"). Used by the preview-delay presets; `labelSuffixPath` overrides it.
     */
    labelSuffixMs?: number;
    /**
     * Localized second line resolved through `t()` (e.g. "(eine Zeile)").
     *
     * * Precedence: `labelSuffixPath` > `labelSuffixMs` > `labelSuffixKey` > `labelSuffix`.
     *   Use this for copy that differs per locale; units stay literal in `labelSuffix`.
     */
    labelSuffixKey?: string;
    /**
     * Settings path whose LIVE numeric value (milliseconds) feeds the second line; takes
     * precedence over `labelSuffixMs`. Used by the custom preview-delay option.
     */
    labelSuffixPath?: string;
    /** Optional subtitle under the segmented control; omit when it only restates the label. */
    descKey?: string;
    /** Optional decorative single-path glyph rendered before the label (aria-hidden); the label stays the option text. */
    icon?: string;
}

/** Declarative dependency/visibility rule. */
export interface Dependency {
    /** Settings dot-path (required unless `anyOf` is used). */
    path?: string;
    equals?: unknown;
    notEquals?: unknown;
    oneOf?: unknown[];
    truthy?: boolean;
    falsy?: boolean;
    /**
     * AND-composition: the rule matches when EVERY child rule matches.
     *
     * * Evaluated before the single-path predicates; use for gates that need two independent
     *   conditions (e.g. reference width only in the dynamic mode of a column layout).
     */
    allOf?: Dependency[];
    /**
     * OR-composition: the rule matches when ANY child rule matches.
     *
     * * Evaluated after `allOf`; use for gates that have more than one off-state (e.g.
     *   dim-watched `stepIntensity`: brightness off OR progressSteps 1).
     */
    anyOf?: Dependency[];
    /** Optional i18n key explaining why the field is inactive. */
    reasonKey?: string;
}

/** A single settings field. */
export interface FieldDef {
    /** Settings dot-path. */
    path: string;
    /** i18n label key. */
    labelKey: string;
    /** i18n description key (field footnote). */
    descKey?: string;
    kind: FieldKind;
    options?: FieldOption[];
    /** Resolve options at render/index time from a shared source (system tab). */
    optionSource?: "locale" | "logLevel";
    /**
     * Render a color swatch before every segmented option label.
     *
     * * The swatch colors come from `core/features/chip-colors.ts` (same maps the chip
     *   features apply); `custom` reads the live `${path}Hex` value. Only color-mode fields
     *   (chip active/inactive color) set this.
     */
    swatchRole?: ChipSwatchRole;
    min?: number;
    max?: number;
    step?: number;
    unit?: string;
    /**
     * Unit behaviour of a `kind: "stepper"` field.
     *
     * * `display` (default): the stored number stays canonical in `unit`; alternatives
     *   only change the panel notation through their fixed factor (design-contracts.md).
     * * `storage`: the stored number is already in the active unit; the unit list is the
     *   click-cycle, and switching converts the number so the rendered value stays the
     *   same (design-contracts.md).
     */
    unitMode?: "display" | "storage";
    /**
     * Real units a `unitMode: "storage"` stepper can cycle through (e.g. `px`, `rem`, `vw`).
     *
     * * Must include the canonical `unit`; requires `unitPath`. Unlike `unitAlternatives`
     *   there is no fixed factor — the stepper converts through px/viewport on a switch.
     */
    units?: readonly string[];
    /**
     * Display units a `kind: "stepper"` field may switch to (design-contracts.md).
     *
     * * The stored value stays canonical (the field's `unit`); an alternative only changes
     *   the panel notation via its canonical→display factor. Requires `unitPath`.
     *   Only the seven rem steppers declare `px` with factor 10.
     */
    unitAlternatives?: readonly StepperUnitAlternative[];
    /** Settings path that stores the active unit for `unitAlternatives`/`units`. */
    unitPath?: string;
    /**
     * Optional plural settings path rendered as a second text input (only `kind: "text"`).
     *
     * * One field row owns two leaves: `path` (singular) + `pluralPath` (optional plural).
     *   The palette/import validation/parity checks treat both paths as covered.
     */
    pluralPath?: string;
    /** Store the value as a number (Select/Segmented). */
    num?: boolean;
    /** Store the selected segmented option as a boolean (`"true"` / `"false"`). */
    bool?: boolean;
    /** Optional small heading inside the section (kept for prod subsections). */
    groupKey?: string;
    /** Field is inactive unless the rule matches (still visible, with hint). */
    dependsOn?: Dependency;
    /** Field is disabled (pointer-events blocked) while the rule matches. */
    disabledBy?: Dependency;
    /** Field is only rendered while the rule matches. */
    visibleWhen?: Dependency;
    /** Additional search terms (i18n keys or literals) for the palette. */
    keywords?: string[];
    /** Side effect that must run immediately after the value changes. */
    effect?: "tweaks" | "anonymize" | "logLevel";
    /** Custom component id for bespoke fields/sections. */
    customId?: string;
}

/** A section within a category. */
export interface CatalogSection {
    id: string;
    /**
     * Enable toggle path rendered in the section header.
     *
     * ! Real gates only: the path must be a persisted boolean that the feature actually
     *   consumes. Never declare a toggle purely for visual symmetry.
     */
    toggleKey?: string;
    /** Switch ON = stored `false` (e.g. group hidden → section enabled). */
    toggleInverted?: boolean;
    /** i18n key for the header switch's accessible name (fallback: section title). */
    toggleLabelKey?: string;
    /** Section body disabled while the rule matches (group super-switch / master gate). */
    disabledBy?: Dependency;
    /**
     * Section is only rendered while the rule matches.
     *
     * * Used for mutually exclusive cards (e.g. the Filter-Chips category shows either the
     *   three per-surface cards or the single uniform card, depending on `chipSettings.mode`).
     *   Hidden sections are also skipped by the chip index, scroll spy and palette.
     */
    visibleWhen?: Dependency;
    /**
     * Additional settings paths that belong to the section but are not fields
     * (order arrays). Documented for import-validation special cases.
     */
    extraPaths?: string[];
    /** Custom component id for bespoke sections (drag lists, status, debug report). */
    customId?: string;
    fields: FieldDef[];
}

/** Full catalog: category id → ordered sections. */
export type Catalog = Record<CategoryId, CatalogSection[]>;
