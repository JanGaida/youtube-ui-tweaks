import { describe, expect, it } from "vitest";
import {
    collectUniqueLeafTokens,
    matchFieldKey,
    matchSectionKey,
    normalizePaletteText,
    toKeyPathMeta,
    type KeyPathMeta,
} from "../palette-search";

/** Builds a field search record from its primary path plus optional child keys. */
function field(path: string, extraKeys: string[] = []): { path: string; keyPaths: KeyPathMeta[] } {
    return { path, keyPaths: [path, ...extraKeys].map(toKeyPathMeta) };
}

describe("normalizePaletteText", () => {
    it("lowercases, strips diacritics and keeps dots", () => {
        expect(normalizePaletteText("WatchPage.HideMemberButton")).toBe("watchpage.hidememberbutton");
        expect(normalizePaletteText("  Café  ")).toBe("cafe");
    });
});

describe("toKeyPathMeta", () => {
    it("stores the display key and its normalized leaf", () => {
        expect(toKeyPathMeta("watchPage.hideMemberButton")).toEqual({
            path: "watchPage.hideMemberButton",
            norm: "watchpage.hidememberbutton",
            leaf: "hidememberbutton",
        });
    });
});

describe("collectUniqueLeafTokens", () => {
    it("keeps leaves that belong to one field only", () => {
        const unique = collectUniqueLeafTokens([field("watchPage.hideMemberButton"), field("videoItem.title")]);
        expect(unique.has("hidememberbutton")).toBe(true);
        expect(unique.has("title")).toBe(true);
    });

    it("drops leaves shared by two fields across sections", () => {
        const unique = collectUniqueLeafTokens([field("a.mode"), field("b.mode")]);
        expect(unique.has("mode")).toBe(false);
    });

    it("counts the same leaf on one field only once", () => {
        const unique = collectUniqueLeafTokens([field("a.item.enabled", ["b.item.enabled"]), field("c.mode")]);
        expect(unique.has("enabled")).toBe(true);
    });
});

describe("matchFieldKey", () => {
    const fields = [field("watchPage.hideMemberButton"), field("watchPage.hideLikeDislike"), field("videoItem.title")];
    const unique = collectUniqueLeafTokens(fields);

    it("resolves an exact full key", () => {
        const match = matchFieldKey(fields, ["watchpage.hidememberbutton"], unique);
        expect(match?.field.path).toBe("watchPage.hideMemberButton");
        expect(match?.keyPath).toBe("watchPage.hideMemberButton");
    });

    it("resolves a catalog-wide unique leaf", () => {
        const match = matchFieldKey(fields, ["hidememberbutton"], unique);
        expect(match?.field.path).toBe("watchPage.hideMemberButton");
    });

    it("keeps namespace tokens at section level", () => {
        expect(matchFieldKey(fields, ["watchpage"], unique)).toBeNull();
    });

    it("rejects ambiguous leaves", () => {
        const ambiguous = new Set<string>();
        expect(matchFieldKey(fields, ["hidememberbutton"], ambiguous)).toBeNull();
    });

    it("rejects leaf prefixes", () => {
        expect(matchFieldKey(fields, ["hidemember"], unique)).toBeNull();
    });

    it("prefers an exact key over a leaf on another field", () => {
        const match = matchFieldKey(fields, ["hidememberbutton", "videoitem.title"], unique);
        expect(match?.field.path).toBe("videoItem.title");
    });

    it("resolves plural and unit child keys to the owning field", () => {
        const withChildren = [field("textShorten.age", ["textShorten.agePlural", "textShorten.ageUnit"])];
        const childUnique = collectUniqueLeafTokens(withChildren);

        expect(matchFieldKey(withChildren, ["textshorten.ageplural"], childUnique)?.field.path).toBe("textShorten.age");
        expect(matchFieldKey(withChildren, ["ageunit"], childUnique)?.keyPath).toBe("textShorten.ageUnit");
    });
});

describe("matchSectionKey", () => {
    const keys = [toKeyPathMeta("watchPage.enabled"), toKeyPathMeta("guide.entries.order")];

    it("resolves exact toggle and order keys", () => {
        expect(matchSectionKey(keys, ["watchpage.enabled"])).toBe("watchPage.enabled");
        expect(matchSectionKey(keys, ["guide.entries.order"])).toBe("guide.entries.order");
    });

    it("ignores partial and leaf-only tokens", () => {
        expect(matchSectionKey(keys, ["watchpage"])).toBeNull();
        expect(matchSectionKey(keys, ["enabled"])).toBeNull();
    });
});
