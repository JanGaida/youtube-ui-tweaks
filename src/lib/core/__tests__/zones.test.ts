// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { shortenText, restoreText } from "../text";
import { gridStylingFeature } from "../features/grid-styling";
import { registerFeature, resetRegistry, generateCSS, runAll, scheduleLiveApply, flushLiveApply } from "../registry";
import type { Feature } from "../feature.types";
import type { PageCtx } from "../page";
import { DEFAULT_SETTINGS, type Settings } from "../settings";

/**
 * Zone gating at the feature boundary (design-contracts.md).
 *
 * ! The panel zones and the feature boundaries do NOT line up: `text-shorten` also owns the
 *   streamed word policy (badges zone) and `grid-styling` also owns the avatar/menu CSS
 *   (metadata-row zone). These tests pin the resulting matrix, so neither zone can silently
 *   switch off the other's behavior.
 */

function ctx(page: PageCtx["page"], settings: Settings): PageCtx {
    return { page, locale: "de", settings };
}

function dateElement(text: string): HTMLElement {
    const el = document.createElement("span");
    el.className = "ytAttributedStringHost ytContentMetadataViewModelMetadataText";
    el.textContent = text;
    return el;
}

function settingsFor(zones: Partial<Settings["zones"]>): Settings {
    const s = structuredClone(DEFAULT_SETTINGS);
    s.zones = { ...s.zones, ...zones };
    s.textShorten.dateGap = "none";
    s.textShorten.dateFormats.hours = "Std";
    return s;
}

describe("metadata text zone gates", () => {
    beforeEach(() => {
        document.body.innerHTML = "";
    });
    afterEach(() => {
        restoreText();
        document.body.innerHTML = "";
    });

    it("shortens the date and removes the word while both zones are on", () => {
        const el = dateElement("vor 19 Std. gestreamt");
        shortenText(el, settingsFor({}), "de");
        expect(el.textContent).toBe("19Std");
    });

    it("keeps the date native but still removes the word when only stats is off", () => {
        const el = dateElement("vor 19 Std. gestreamt");
        shortenText(el, settingsFor({ stats: false }), "de");
        expect(el.textContent).toBe("vor 19 Std.");
    });

    it("shortens the date and keeps the word when only badges is off", () => {
        const el = dateElement("vor 19 Std. gestreamt");
        shortenText(el, settingsFor({ badges: false }), "de");
        expect(el.textContent).toBe("19Std gestreamt");
    });

    it("leaves the whole text native when both zones are off", () => {
        const el = dateElement("vor 19 Std. gestreamt");
        shortenText(el, settingsFor({ stats: false, badges: false }), "de");
        expect(el.textContent).toBe("vor 19 Std. gestreamt");
    });
});

describe("metadata-row zone gate inside grid-styling", () => {
    const cssFor = (metaRow: boolean): string =>
        (
            gridStylingFeature.pages.home!.css!(DEFAULT_SETTINGS.styling, {
                ...ctx("home", { ...DEFAULT_SETTINGS, zones: { ...DEFAULT_SETTINGS.zones, metaRow } }),
            }) as string[]
        ).join("\n");

    it("emits avatar and menu rules while the zone is on", () => {
        const css = cssFor(true);
        expect(css).toContain(".ytLockupMetadataViewModelAvatar");
        expect(css).toContain(
            ".ytLockupMetadataViewModelHost .ytLockupMetadataViewModelMenuButton { position: absolute",
        );
    });

    it("drops avatar and menu rules but keeps typography while the zone is off", () => {
        const css = cssFor(false);
        expect(css).not.toContain(".ytLockupMetadataViewModelAvatar");
        expect(css).not.toContain(".ytLockupMetadataViewModelMenuButton");
        expect(css).toContain(".ytLockupMetadataViewModelTitle");
    });

    it("emits menu-only rules on watch while the zone is on and drops them while off", () => {
        const watchCss = (metaRow: boolean): string =>
            (
                gridStylingFeature.pages.watch!.css!(DEFAULT_SETTINGS.styling, {
                    ...ctx("watch", { ...DEFAULT_SETTINGS, zones: { ...DEFAULT_SETTINGS.zones, metaRow } }),
                }) as string[]
            ).join("\n");

        const on = watchCss(true);
        expect(on).toContain(
            ".ytLockupMetadataViewModelHost .ytLockupMetadataViewModelMenuButton { position: absolute",
        );
        expect(on).not.toContain(".ytLockupMetadataViewModelTitle");
        expect(watchCss(false)).toBe("");
    });
});

describe("registry area gate", () => {
    let runs = 0;

    const feature: Feature = {
        id: "zone-probe",
        settingsPath: "dimWatched",
        areaKey: "zones.thumbnail",
        pages: {
            "*": {
                css: () => ["probe-rule"],
                run: () => {
                    runs++;
                },
            },
        },
        liveApplyKeys: [],
    };

    beforeEach(() => {
        resetRegistry();
        runs = 0;
        registerFeature(feature);
    });

    it("runs and emits CSS while the zone is on", () => {
        const settings = structuredClone(DEFAULT_SETTINGS);
        runAll(ctx("home", settings));
        expect(runs).toBe(1);
        expect(generateCSS(settings, ctx("home", settings))).toContain("probe-rule");
    });

    it("skips run and CSS while the zone is off", () => {
        const settings = structuredClone(DEFAULT_SETTINGS);
        settings.zones.thumbnail = false;
        expect(generateCSS(settings, ctx("home", settings))).not.toContain("probe-rule");
        runAll(ctx("home", settings));
        expect(runs).toBe(0);
    });

    it("fails open when the zone path is missing", () => {
        const settings = structuredClone(DEFAULT_SETTINGS) as Settings;
        delete (settings as Partial<Settings>).zones;
        expect(generateCSS(settings, ctx("home", settings))).toContain("probe-rule");
        runAll(ctx("home", settings));
        expect(runs).toBe(1);
    });

    it("restores an area-gated feature when its zone key changes", () => {
        let restores = 0;
        registerFeature({
            id: "zone-restore",
            settingsPath: "previewDelay",
            areaKey: "zones.thumbnail",
            pages: {
                "*": {
                    run: () => {},
                    restore: () => {
                        restores++;
                    },
                },
            },
            liveApplyKeys: [],
        });

        const settings = structuredClone(DEFAULT_SETTINGS);
        const applyCss = (): void => {};
        scheduleLiveApply(settings, "zones.thumbnail", ctx("home", settings), applyCss);
        flushLiveApply(settings, ctx("home", settings), applyCss);

        expect(restores).toBe(1);
    });

    it("dispatches a behavior-only feature without a settingsPath", () => {
        registerFeature({
            id: "no-slice",
            pages: { home: { css: () => ["no-slice-rule"] } },
            liveApplyKeys: [],
        });

        const settings = structuredClone(DEFAULT_SETTINGS);
        expect(generateCSS(settings, ctx("home", settings))).toContain("no-slice-rule");
    });
});
