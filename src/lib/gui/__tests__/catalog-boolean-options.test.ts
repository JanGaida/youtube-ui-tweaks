import { describe, expect, it } from "vitest";
import { CATALOG } from "../model/catalog";
import type { FieldDef } from "../model/field.types";

/**
 * Regression guard for the boolean option sets (Bug 1, design-contracts.md).
 *
 * * POSITIVE `show*` booleans (stored `true` = visible) must use SHOW_OPTIONS: "Sichtbar"
 *   writes `true`. Binding them to VISIBILITY_OPTIONS inverted both the displayed state and
 *   the effect (e.g. the guide footer).
 * * NEGATIVE `hide*` / `hidden` booleans keep VISIBILITY_OPTIONS: "Sichtbar" writes `false`.
 * * `textShorten.icons.viewsIcon` is no longer a boolean: a three-state enum
 *   (standard/auge/hidden) because "YouTube's own icon" and "no icon at all" are
 *   different states — see `text-shorten.md`.
 */
describe("catalog boolean option sets", () => {
    function findField(path: string): FieldDef {
        for (const sections of Object.values(CATALOG)) {
            for (const section of sections) {
                const match = section.fields.find((field) => field.path === path);
                if (match) return match;
            }
        }
        throw new Error(`catalog field not found: ${path}`);
    }

    const labelFor = (field: FieldDef, value: "true" | "false"): string | undefined =>
        field.options?.find((option) => option.value === value)?.labelKey;

    const POSITIVE_PATHS = ["textShorten.icons.dateIcon"];

    it.each(POSITIVE_PATHS)("%s uses positive presence options (true = visible)", (path) => {
        const field = findField(path);
        expect(field.bool).toBe(true);
        expect(labelFor(field, "true")).toBe("opt.visible");
        expect(labelFor(field, "false")).toBe("opt.hidden");
    });

    const NEGATIVE_PATHS = ["styling.avatar.hide", "hideElements.hideVerifiedBadge", "watchPage.hideLikeDislike"];

    it.each(NEGATIVE_PATHS)("%s keeps hide-semantics options (false = visible)", (path) => {
        const field = findField(path);
        expect(field.bool).toBe(true);
        expect(labelFor(field, "false")).toBe("opt.visible");
        expect(labelFor(field, "true")).toBe("opt.hidden");
    });

    it("renders the views icon as a three-state enum (standard / auge / hidden)", () => {
        const field = findField("textShorten.icons.viewsIcon");
        expect(field.kind).toBe("segmented");
        expect(field.bool).toBeUndefined();
        expect(field.options?.map((option) => option.value)).toEqual(["standard", "auge", "hidden"]);
        for (const option of field.options ?? []) {
            expect(option.labelKey, option.value).toBeTruthy();
            expect(option.descKey, option.value).toBeTruthy();
        }
    });
});
