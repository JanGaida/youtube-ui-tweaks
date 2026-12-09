// ─────────────────────────────────────────────────────────────────────────────
// MARK: Catalog helpers — dependencies and import validation
// ─────────────────────────────────────────────────────────────────────────────
// * Pure helpers (no Svelte state) used by the shell, SectionList and palette.

import { DEFAULT_SETTINGS, type Settings } from "../../core/settings";
import { LOG_LEVEL_LABELS } from "../../core/log";
import type { CategoryId } from "../navigation/categories";
import { CATALOG } from "./catalog";
import type { CatalogSection, Dependency, FieldDef } from "./field.types";
import { guideSectionIds } from "./section-order";

/** Reads a dot-path from a plain object. */
export function getAtPath(obj: unknown, path: string): unknown {
    const parts = path.split(".");
    let current: unknown = obj;
    for (const part of parts) {
        if (current === null || typeof current !== "object") return undefined;
        current = (current as Record<string, unknown>)[part];
    }
    return current;
}

/** Writes a dot-path into a plain object (creates intermediate objects). */
export function setAtPath(obj: Record<string, unknown>, path: string, value: unknown): void {
    const parts = path.split(".");
    let current: Record<string, unknown> = obj;
    for (let i = 0; i < parts.length - 1; i++) {
        const next = current[parts[i]];
        if (!next || typeof next !== "object") current[parts[i]] = {};
        current = current[parts[i]] as Record<string, unknown>;
    }
    current[parts[parts.length - 1]] = value;
}

/**
 * Evaluates a declarative dependency/visibility rule against a value getter.
 *
 * ! Semantics per consumer: `visibleWhen` and `dependsOn` allow/render when the rule matches;
 *   `disabledBy` blocks when the rule matches (see {@link isSectionBodyDisabled}). Never negate
 *   again at the call site.
 *
 * * `anyOf` is an OR-composition and is evaluated first: the rule matches when ANY child
 *   rule matches (e.g. two independent off-states disabling the same field).
 *
 * @param rule     - The rule to evaluate (undefined matches).
 * @param getValue - Reads a settings dot-path.
 * @returns True when the rule matches.
 */
export function matchesRule(rule: Dependency | undefined, getValue: (path: string) => unknown): boolean {
    if (!rule) return true;
    if (rule.allOf) return rule.allOf.every((child) => matchesRule(child, getValue));
    if (rule.anyOf) return rule.anyOf.some((child) => matchesRule(child, getValue));
    if (!rule.path) return true;
    const value = getValue(rule.path);
    if (Object.prototype.hasOwnProperty.call(rule, "equals")) return value === rule.equals;
    if (Object.prototype.hasOwnProperty.call(rule, "notEquals")) return value !== rule.notEquals;
    if (rule.oneOf) return rule.oneOf.includes(value);
    if (typeof rule.truthy === "boolean") return rule.truthy ? Boolean(value) : !value;
    if (typeof rule.falsy === "boolean") return rule.falsy ? !value : Boolean(value);
    return true;
}

/**
 * Evaluates a dependency rule against the full settings object.
 *
 * @param rule     - The rule to evaluate (undefined matches).
 * @param settings - The settings tree.
 * @returns True when the rule matches.
 */
export function ruleMatches(rule: Dependency | undefined, settings: Settings): boolean {
    return matchesRule(rule, (path) => getAtPath(settings, path));
}

/**
 * Resolves whether a catalog section's body is disabled (inert + dimmed).
 *
 * Two gates, both "off wins":
 * - `toggleKey` (header switch, honoring `toggleInverted`) — body disabled while the switch is off.
 * - `disabledBy` — body disabled while the rule MATCHES (group super-switch / master gate).
 *
 * @param section  - The catalog section.
 * @param settings - The live settings object.
 * @returns True when the section body must be inert.
 */
export function isSectionBodyDisabled(section: CatalogSection, settings: Settings): boolean {
    if (section.toggleKey) {
        const raw = Boolean(getAtPath(settings, section.toggleKey));
        const on = section.toggleInverted ? !raw : raw;
        if (!on) return true;
    }
    if (section.disabledBy && ruleMatches(section.disabledBy, settings)) return true;
    return false;
}

/** Returns the catalog section for a category/section id. */
export function getSection(catId: CategoryId, sectionId: string): CatalogSection | undefined {
    return CATALOG[catId]?.find((section) => section.id === sectionId);
}

/**
 * Returns whether a catalog section is currently rendered.
 *
 * @param section  - The catalog section.
 * @param settings - The live settings object.
 * @returns True when the section has no `visibleWhen` rule or the rule matches.
 */
export function isSectionVisible(section: CatalogSection, settings: Settings): boolean {
    return ruleMatches(section.visibleWhen, settings);
}

/**
 * Applies the guide card order to the catalog sections.
 *
 * Unknown ids in the order source are skipped, exactly like the guide tab skips groups without
 * a definition — so chip index and scroll-spy cannot show a card that is not rendered.
 *
 * @param sections - Catalog sections of the guide category.
 * @param settings - Live settings.
 * @returns Sections in rendered card order.
 */
function applyGuideOrder(sections: CatalogSection[], settings: Settings): CatalogSection[] {
    const byId = new Map(sections.map((section) => [section.id, section]));
    return guideSectionIds(settings).flatMap((id) => {
        const section = byId.get(id);
        return section ? [section] : [];
    });
}

/**
 * Returns the visible catalog sections of a category, in catalog order.
 *
 * `guide-sidebar` follows the rendered group cards instead: its chip index and scroll-spy
 * share the user-sorted `guide.entries.groups.order`.
 *
 * @param catId    - The category id.
 * @param settings - The live settings object.
 * @returns Sections whose `visibleWhen` rule matches.
 */
export function visibleSections(catId: CategoryId, settings: Settings): CatalogSection[] {
    const sections = CATALOG[catId] ?? [];
    const ordered = catId === "guide-sidebar" ? applyGuideOrder(sections, settings) : sections;
    return ordered.filter((section) => isSectionVisible(section, settings));
}

/** All fields of a category in catalog order. */
export function fieldsOfCategory(catId: CategoryId): FieldDef[] {
    return (CATALOG[catId] ?? []).flatMap((section) => section.fields);
}

/** Returns the first section id of a category (for chip defaults). */
export function firstSectionId(catId: CategoryId): string | null {
    return CATALOG[catId]?.[0]?.id ?? null;
}

/** All catalog sections as [category, section] pairs. */
export function allSections(): { catId: CategoryId; section: CatalogSection }[] {
    return (Object.keys(CATALOG) as CategoryId[]).flatMap((catId) =>
        (CATALOG[catId] ?? []).map((section) => ({ catId, section })),
    );
}

/** All catalog fields with their category/section context. */
export function allFieldEntries(): { catId: CategoryId; sectionId: string; field: FieldDef }[] {
    return allSections().flatMap(({ catId, section }) =>
        section.fields.map((field) => ({ catId, sectionId: section.id, field })),
    );
}

const FIELD_BY_PATH = new Map(allFieldEntries().map(({ field }) => [field.path, field]));

/**
 * Returns the description key for a catalog path.
 *
 * Explicit `descKey` overrides win; every other field uses the deterministic
 * `fielddesc.<path>` key, so description coverage cannot drift from the catalog.
 *
 * @param path - Dot path of the setting.
 * @returns The i18n key, or undefined when the path is not cataloged.
 */
export function getFieldDescKey(path: string): string | undefined {
    const field = FIELD_BY_PATH.get(path);
    if (!field) return undefined;
    return field.descKey ?? `fielddesc.${path}`;
}

const HEX_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

/**
 * Reason why an imported value is rejected. The message itself lives in the i18n dictionaries
 * (`msg.validate.*`) so the import preview speaks the active GUI language.
 */
export type ValidationCode =
    | "boolean"
    | "notOption"
    | "textOrNumber"
    | "notLanguage"
    | "notLogLevel"
    | "number"
    | "min"
    | "max"
    | "text"
    | "hex"
    | "stringArray"
    | "unknownKey"
    | "array"
    | "object"
    | "type";

/** Machine-readable validation result; format it with `getValidationMessage()`. */
export interface ValidationIssue {
    code: ValidationCode;
    params?: Record<string, string | number>;
}

/** Validates one imported value against its field metadata. Returns null when valid. */
export function validateFieldValue(field: FieldDef, value: unknown): ValidationIssue | null {
    if (field.kind === "segmented" && field.bool) {
        if (typeof value !== "boolean") return { code: "boolean" };
        const allowed = (field.options ?? []).map((option) => option.value);
        return allowed.includes(String(value)) ? null : { code: "notOption", params: { value: String(value) } };
    }
    if (field.kind === "select" || field.kind === "segmented") {
        if (field.optionSource === "locale") {
            if (typeof value !== "string") return { code: "text" };
            return ["auto", "de", "en"].includes(value) ? null : { code: "notLanguage", params: { value } };
        }
        if (field.optionSource === "logLevel") {
            if (typeof value !== "string") return { code: "text" };
            return (LOG_LEVEL_LABELS as readonly string[]).includes(value)
                ? null
                : { code: "notLogLevel", params: { value } };
        }
        const allowed = (field.options ?? []).map((option) => option.value);
        if (field.num) {
            // * Numeric selects/segments store a number; a JSON string is the wrong type and
            //   must not be reported as a valid import. Normalize + finiteness first.
            const numeric = typeof value === "number" ? value : Number.NaN;
            if (!Number.isFinite(numeric)) return { code: "number" };
            return allowed.includes(String(numeric)) ? null : { code: "notOption", params: { value: String(value) } };
        }
        if (typeof value !== "string") return { code: "text" };
        return allowed.includes(value) ? null : { code: "notOption", params: { value } };
    }
    if (field.kind === "stepper" || field.kind === "slider") {
        if (typeof value !== "number" || !Number.isFinite(value)) return { code: "number" };
        if (typeof field.min === "number" && value < field.min) return { code: "min", params: { min: field.min } };
        if (typeof field.max === "number" && value > field.max) return { code: "max", params: { max: field.max } };
        return null;
    }
    if (field.kind === "text") {
        if (typeof value !== "string") return { code: "text" };
        if (field.path.endsWith("ColorHex") && !HEX_RE.test(value.trim())) {
            return { code: "hex" };
        }
        return null;
    }
    if (field.kind === "custom") {
        // * Custom widgets are UI-only (e.g. `debug.report` has no settings leaf). Importing
        //   such a key must be reported as unknown instead of "valid" — the merge would drop
        //   it anyway because the default tree has no such path.
        return getAtPath(DEFAULT_SETTINGS, field.path) === undefined ? { code: "unknownKey" } : null;
    }
    return null;
}
