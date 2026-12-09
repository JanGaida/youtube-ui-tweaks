import { describe, it, expect } from "vitest";
import { CATEGORIES, getCategory, getDefaultCategoryId, type CategoryId } from "../categories";

/**
 * Category lookup helpers — the sidebar's id→definition map and the default category.
 *
 * Pure data lookups (no DOM, no runes). The category/catalog structure itself is asserted in
 * gui/model/__tests__/catalog.test.ts; this suite pins the two accessor functions.
 */

describe("category lookup", () => {
    it("returns the matching definition for every known id", () => {
        for (const category of CATEGORIES) {
            expect(getCategory(category.id)).toBe(category);
        }
    });

    it("returns undefined for an unknown id", () => {
        expect(getCategory("does-not-exist" as CategoryId)).toBeUndefined();
    });

    it("defaults to the first category", () => {
        expect(getDefaultCategoryId()).toBe(CATEGORIES[0].id);
    });
});
