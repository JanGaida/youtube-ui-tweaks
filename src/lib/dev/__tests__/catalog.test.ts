import { describe, it, expect } from "vitest";
import catalogJson from "../fixtures/scenes.json";
import {
    findScene,
    fixtureStem,
    isValidId,
    parseCatalog,
    resolveSelection,
    resolveTargets,
    selectionLabel,
    validateCatalog,
} from "../fixtures/catalog.js";

/**
 * Catalog contract tests — the single source of truth for scenes/variants is `scenes.json`; these
 * tests pin the validator, the selection semantics (variants are opt-in) and the shipped catalog.
 */

const catalog = parseCatalog(catalogJson);

describe("validateCatalog", () => {
    it("accepts the shipped catalog", () => {
        expect(validateCatalog(catalogJson)).toEqual([]);
        expect(catalog.scenes.length).toBeGreaterThanOrEqual(15);
    });

    it("rejects unknown ids, duplicates and invalid fields", () => {
        const broken = structuredClone(catalogJson) as unknown as {
            scenes: Array<Record<string, unknown>>;
        };
        broken.scenes[0].id = "Home Grid";
        broken.scenes[1].id = broken.scenes[2].id;
        broken.scenes[3].capture = "maybe";
        broken.scenes[4].origin = "pasted";
        broken.scenes[4].manual = "yes";
        broken.scenes[5].variants = [{ id: "Bad Variant", label: "" }];
        const errors = validateCatalog(broken);
        expect(errors.some((error) => error.includes("id must match"))).toBe(true);
        expect(errors.some((error) => error.includes("duplicates"))).toBe(true);
        expect(errors.some((error) => error.includes("capture must be one of"))).toBe(true);
        expect(errors.some((error) => error.includes("origin must be one of"))).toBe(true);
        expect(errors.some((error) => error.includes("manual must be a boolean"))).toBe(true);
        expect(errors.some((error) => error.includes("variants[0].id must match"))).toBe(true);
    });

    it("requires targets for captureable scenes", () => {
        const broken = structuredClone(catalogJson) as unknown as {
            scenes: Array<Record<string, unknown>>;
        };
        const scene = broken.scenes.find((entry) => entry.id === "home-grid-item");
        expect(scene).toBeDefined();
        delete scene!.targets;
        expect(validateCatalog(broken)).toContain('scenes[0].targets is required when capture is "preset"');
    });

    it("accepts stylesOnly targets and rejects a non-boolean value", () => {
        const clone = structuredClone(catalogJson) as unknown as {
            scenes: Array<Record<string, unknown>>;
        };
        const scene = clone.scenes.find((entry) => entry.id === "watch-flexy") as {
            targets: Array<Record<string, unknown>>;
        };
        expect(scene).toBeDefined();
        expect(validateCatalog(clone)).toEqual([]);
        expect(scene.targets.some((target) => target.stylesOnly === true)).toBe(true);

        scene.targets[1].stylesOnly = "yes";
        expect(validateCatalog(clone).some((error) => error.includes(".stylesOnly must be a boolean"))).toBe(true);
    });

    it("rejects malformed JSON", () => {
        expect(() => parseCatalog("{not json", "test")).toThrow(/invalid JSON/);
    });
});

describe("resolveSelection", () => {
    it("selects only captureable, non-manual base scenes without tokens", () => {
        const selection = resolveSelection(catalog);
        expect(selection.map((entry) => entry.key)).toEqual([
            "home-grid-item",
            "home-chips",
            "history-chips",
            "history-list",
            "history-shorts",
            "subscriptions-grid-item",
            "search-grid-item",
            "masthead",
            "guide-full",
            "guide-mini",
        ]);
        expect(selection.every((entry) => entry.variantId === null)).toBe(true);
    });

    it("excludes manual scenes from the implicit selection but allows explicit tokens", () => {
        const defaultKeys = resolveSelection(catalog).map((entry) => entry.key);
        expect(defaultKeys).not.toContain("channel-grid-item");
        expect(defaultKeys).not.toContain("member-only-badge");
        expect(resolveSelection(catalog, ["channel-grid-item"])).toEqual([
            { sceneId: "channel-grid-item", variantId: null, key: "channel-grid-item" },
        ]);
        expect(resolveSelection(catalog, ["member-only-badge"])).toHaveLength(1);
    });

    it("never picks variants implicitly", () => {
        const keys = resolveSelection(catalog).map((entry) => entry.key);
        expect(keys).not.toContain("home-grid-item--logged-out");
    });

    it("resolves explicit base and variant tokens in order", () => {
        expect(resolveSelection(catalog, ["masthead", "home-grid-item"])).toEqual([
            { sceneId: "masthead", variantId: null, key: "masthead" },
            { sceneId: "home-grid-item", variantId: null, key: "home-grid-item" },
        ]);
        expect(resolveSelection(catalog, ["home-grid-item:logged-out"])).toEqual([
            { sceneId: "home-grid-item", variantId: "logged-out", key: "home-grid-item--logged-out" },
        ]);
    });

    it("deduplicates repeated tokens", () => {
        expect(resolveSelection(catalog, ["masthead", "masthead"]).length).toBe(1);
    });

    it("rejects unknown, manifest-only and malformed tokens", () => {
        expect(() => resolveSelection(catalog, ["nope"])).toThrow(/unknown scene/);
        expect(() => resolveSelection(catalog, ["home-grid-item:nope"])).toThrow(/unknown variant/);
        expect(() => resolveSelection(catalog, ["lockup-meta-split"])).toThrow(/manifest-only/);
        expect(() => resolveSelection(catalog, ["home:grid:extra"])).toThrow(/invalid selection token/);
        expect(() => resolveSelection(catalog, [""])).toThrow(/empty scene selection token/);
    });
});

describe("helpers", () => {
    it("builds fixture stems", () => {
        expect(fixtureStem("home-grid-item", null)).toBe("home-grid-item");
        expect(fixtureStem("home-grid-item", "logged-out")).toBe("home-grid-item--logged-out");
        expect(() => fixtureStem("Bad", null)).toThrow(/invalid scene id/);
        expect(() => fixtureStem("home", "Bad")).toThrow(/invalid variant id/);
    });

    it("validates ids", () => {
        expect(isValidId("watch-secondary")).toBe(true);
        expect(isValidId("watch_secondary")).toBe(false);
        expect(isValidId("")).toBe(false);
        expect(isValidId(42)).toBe(false);
    });

    it("resolves variant targets and labels", () => {
        const scene = findScene(catalog, "home-grid-item")!;
        expect(resolveTargets(scene, null)).toBe(scene.targets);
        expect(selectionLabel(scene, null)).toBe(scene.label);
        expect(selectionLabel(scene, "logged-out")).toContain("logged out");
    });

    it("keeps manifest-only fixtures out of capture", () => {
        const scene = findScene(catalog, "lockup-meta-split")!;
        expect(scene.capture).toBe("none");
        expect(scene.origin).toBe("synthetic");
    });
});
