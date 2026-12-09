import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "../../../core/settings";
import { visibleSections } from "../catalog-utils";
import { guideSectionIds } from "../section-order";

const PREFIX = ["guide-verhalten", "guide-ausgeklappt", "guide-eingeklappt", "guide-group-order"];
const SUFFIX = ["guide-showmore"];

describe("guide section order", () => {
    it("follows the default persisted group order", () => {
        expect(guideSectionIds(DEFAULT_SETTINGS)).toEqual([
            ...PREFIX,
            "guide-group-main",
            "guide-group-myYouTube",
            "guide-group-subscriptions",
            "guide-group-discover",
            "guide-group-moreFromYT",
            "guide-group-system",
            ...SUFFIX,
        ]);
    });

    it("follows a user-sorted group order", () => {
        const settings = structuredClone(DEFAULT_SETTINGS);
        settings.guide.entries.groups.order = ["system", "main"];
        expect(guideSectionIds(settings)).toEqual([...PREFIX, "guide-group-system", "guide-group-main", ...SUFFIX]);
    });

    it("falls back to the default group list when the order is empty", () => {
        const settings = structuredClone(DEFAULT_SETTINGS);
        settings.guide.entries.groups.order = [];
        expect(guideSectionIds(settings)).toEqual([
            ...PREFIX,
            "guide-group-main",
            "guide-group-subscriptions",
            "guide-group-myYouTube",
            "guide-group-moreFromYT",
            "guide-group-discover",
            "guide-group-system",
            ...SUFFIX,
        ]);
    });

    it("keeps the chip/scroll-spy section list on the card order", () => {
        expect(visibleSections("guide-sidebar", DEFAULT_SETTINGS).map((section) => section.id)).toEqual(
            guideSectionIds(DEFAULT_SETTINGS),
        );

        const settings = structuredClone(DEFAULT_SETTINGS);
        settings.guide.entries.groups.order = ["system", "main"];
        expect(visibleSections("guide-sidebar", settings).map((section) => section.id)).toEqual([
            ...PREFIX,
            "guide-group-system",
            "guide-group-main",
            ...SUFFIX,
        ]);
    });

    it("skips unknown group ids without dropping catalog sections", () => {
        const settings = structuredClone(DEFAULT_SETTINGS);
        settings.guide.entries.groups.order = ["unknown", "system"];
        const ids = visibleSections("guide-sidebar", settings).map((section) => section.id);
        expect(ids).toEqual([...PREFIX, "guide-group-system", ...SUFFIX]);
    });
});
