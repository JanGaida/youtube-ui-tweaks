import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CATEGORIES } from "../../../navigation/categories";
import { PREVIEWS } from "../index";

/**
 * The start page assumes exactly one schematic scene per navigable category. `about` is
 * the info surface and must stay without a card/scene.
 */
describe("category preview registry", () => {
    const navigableIds = CATEGORIES.filter((category) => category.id !== "about").map((category) => category.id);

    it("covers every navigable category exactly once", () => {
        expect(Object.keys(PREVIEWS).sort()).toEqual([...navigableIds].sort());
    });

    it("has no scene for the info surface", () => {
        expect("about" in PREVIEWS).toBe(false);
    });
});

/**
 * Every scene paints the change with a red level and marks content with the neutral layers:
 * `.yt-tweaks-pv-hit` (18 %) is the base; the watch-page player and the ads removal field use
 * the `-hit-light` step (26 %), and the history clock disc plus the active filter chip use the
 * `-hit-signal` step (32 % of brand 90 % + white 10 %). Scanning the scene sources keeps that
 * rule honest: no stray `-hit-soft` may re-introduce a level.
 */
describe("category scene paint vocabulary", () => {
    const allowed = new Set([
        "yt-tweaks-pv-hit",
        "yt-tweaks-pv-hit-light",
        "yt-tweaks-pv-hit-signal",
        "yt-tweaks-pv-rest",
        "yt-tweaks-pv-surface",
        "yt-tweaks-pv-surface-2",
        "yt-tweaks-pv-bar",
        "yt-tweaks-pv-bar-soft",
        "yt-tweaks-pv-bar-strong",
        "yt-tweaks-pv-icon",
        "yt-tweaks-pv-icon-lg",
    ]);

    const scenesDir = new URL("..", import.meta.url);
    const scenes = readdirSync(scenesDir).filter((file) => file.endsWith("Pv.svelte"));
    // * The shared item shape paints inside every grid scene, so it joins the paint scan.
    const paintedSources = [...scenes, "VideoItemShape.svelte"];

    it("ships one scene file per preview component", () => {
        expect(scenes).toHaveLength(Object.keys(PREVIEWS).length);
    });

    it("uses no token outside the allowed set", () => {
        const offenders: string[] = [];
        for (const file of paintedSources) {
            const source = readFileSync(new URL(file, scenesDir), "utf8");
            for (const match of source.matchAll(/yt-tweaks-pv-[a-z0-9-]+/g)) {
                if (!allowed.has(match[0])) offenders.push(`${file}: ${match[0]}`);
            }
        }
        expect(offenders).toEqual([]);
    });

    it("keeps every scene on a red level and confines the lighter step to watch-page and ads", () => {
        const missing: string[] = [];
        const stray: string[] = [];
        const lightOffenders: string[] = [];
        const lightScenes = new Set(["WatchPagePv.svelte", "AdsPromotionsPv.svelte"]);
        for (const file of scenes) {
            const source = readFileSync(new URL(file, scenesDir), "utf8");
            const hasRedField = /yt-tweaks-pv-hit|<VideoItemShape[^>]*\bmarked\b/.test(source);
            if (!hasRedField) missing.push(file);
            if (/yt-tweaks-pv-hit-soft/.test(source)) stray.push(file);
            if (!lightScenes.has(file) && /yt-tweaks-pv-hit-light/.test(source)) {
                lightOffenders.push(file);
            }
        }
        expect(missing).toEqual([]);
        expect(stray).toEqual([]);
        expect(lightOffenders).toEqual([]);
        expect(readFileSync(new URL("WatchPagePv.svelte", scenesDir), "utf8")).toContain("yt-tweaks-pv-hit-light");
        expect(readFileSync(new URL("AdsPromotionsPv.svelte", scenesDir), "utf8")).toContain("yt-tweaks-pv-hit-light");
    });

    it("confines the signal step to the history clock and the active filter chip", () => {
        const signalScenes = scenes.filter((file) =>
            readFileSync(new URL(file, scenesDir), "utf8").includes("yt-tweaks-pv-hit-signal"),
        );
        expect(signalScenes.sort()).toEqual(["FeedChipsPv.svelte", "HistoryPv.svelte"]);
    });

    it("carries no inline paint or raw color in any scene", () => {
        const offenders: string[] = [];
        const raw = [/ fill=/, / stroke=/, / style=/, /rgba\(/, /#[0-9a-fA-F]{3,8}/];
        for (const file of paintedSources) {
            const source = readFileSync(new URL(file, scenesDir), "utf8");
            if (raw.some((pattern) => pattern.test(source))) offenders.push(file);
        }
        expect(offenders).toEqual([]);
    });
});

/**
 * The red and glyph ladders live in `shell.css` as closed sets. Reading the stylesheet
 * keeps the tokens honest: the three red levels all derive from the single brand hue, and
 * both stroke glyphs share one ink.
 */
describe("category scene paint ladders", () => {
    const shellCss = readFileSync(new URL("../../shell.css", import.meta.url), "utf8");

    it("defines the base, light and signal red levels mixed from the brand hue", () => {
        const selectors = (shellCss.match(/\.yt-tweaks-pv-hit[a-z-]*/g) ?? []).map((s) => s.slice(1));
        expect(new Set(selectors)).toEqual(
            new Set(["yt-tweaks-pv-hit", "yt-tweaks-pv-hit-light", "yt-tweaks-pv-hit-signal"]),
        );
        expect(shellCss).toContain("color-mix(in srgb, var(--yt-tweaks-brand, #ff0000) 18%, transparent)");
        expect(shellCss).toContain("color-mix(in srgb, var(--yt-tweaks-brand, #ff0000) 26%, transparent)");
        expect(shellCss).toContain("var(--yt-tweaks-brand, #ff0000) 90%, white");
        expect(shellCss).toContain("90%, white) 32%, transparent");
        expect(shellCss).not.toContain("color-mix(in srgb, var(--yt-tweaks-brand, #ff0000) 10%, transparent)");
        expect(shellCss).not.toMatch(/rgba\(255,\s*0,\s*0/);
    });

    it("keeps both stroke glyphs on one ink", () => {
        const icon = shellCss.match(/\.yt-tweaks-pv-icon\s*\{[^}]*\}/)?.[0] ?? "";
        const iconLg = shellCss.match(/\.yt-tweaks-pv-icon-lg\s*\{[^}]*\}/)?.[0] ?? "";
        expect(icon).toContain("stroke: var(--yt-tweaks-pv-ink");
        expect(iconLg).toContain("stroke: var(--yt-tweaks-pv-ink");
        expect(icon).toMatch(/stroke-width:\s*1\.4/);
        expect(iconLg).toMatch(/stroke-width:\s*4\.6/);
    });

    it("keeps the unchanged context on the 35 % contrast step", () => {
        const rest = shellCss.match(/\.yt-tweaks-pv-rest\s*\{[^}]*\}/)?.[0] ?? "";
        expect(rest).toMatch(/opacity:\s*0\.35/);
    });
});

/**
 * The scenes are decorative (`aria-hidden`): their caller wraps them, so any text inside the SVG
 * is invisible to assistive tech but still paints copy the panel cannot localize. The registry
 * contract is "scenes carry no text" — scan the sources so a placeholder cannot come back.
 */
describe("category scene text-free contract", () => {
    const scenesDir = new URL("..", import.meta.url);
    const scenes = readdirSync(scenesDir).filter((file) => file.endsWith("Pv.svelte"));

    it("renders no text element in any scene", () => {
        const offenders = scenes.filter((file) => /<text[\s>]/.test(readFileSync(new URL(file, scenesDir), "utf8")));
        expect(offenders).toEqual([]);
    });
});

/**
 * The grid video item is one shared shape: every scene that depicts a normal feed card draws
 * it through `VideoItemShape`, so a zoomed item (video-item) and a context item are the same
 * anatomy. The `ads-promotions` ad slot is the exception: an ad is not a video, so it keeps
 * the original red field and ban icon (ring + diagonal) but not the video skeleton. The
 * watch-page rail keeps its compact horizontal item, and the symbolic custom / system scenes
 * have no video item at all.
 */
describe("shared grid video item", () => {
    const scenesDir = new URL("..", import.meta.url);
    const scenes = readdirSync(scenesDir).filter((file) => file.endsWith("Pv.svelte"));

    const gridScenes = [
        "VideoItemPv.svelte",
        "StartpagePv.svelte",
        "GuideSidebarPv.svelte",
        "HistoryPv.svelte",
        "AdsPromotionsPv.svelte",
        "MenubarPv.svelte",
        "FeedChipsPv.svelte",
    ];

    it("is used by every grid scene", () => {
        for (const file of gridScenes) {
            expect(readFileSync(new URL(file, scenesDir), "utf8")).toContain("VideoItemShape");
        }
    });

    it("is not used by the watch rail or the symbolic scenes", () => {
        for (const file of ["WatchPagePv.svelte", "CustomPv.svelte", "SystemPv.svelte"]) {
            expect(readFileSync(new URL(file, scenesDir), "utf8")).not.toContain("VideoItemShape");
        }
    });

    it("centers the original ban icon on the lighter ads field, not a marked video tile", () => {
        const ads = readFileSync(new URL("AdsPromotionsPv.svelte", scenesDir), "utf8");
        expect(ads).toContain("yt-tweaks-pv-hit-light");
        expect(ads).toContain("translate({adCenterX} {adCenterY})");
        expect(ads).toContain('class="yt-tweaks-pv-icon" cx="0" cy="0" r="8.06"');
        expect(ads).toContain('class="yt-tweaks-pv-icon" d="M-5.7 -5.7L5.7 5.7"');
        expect(ads).not.toMatch(/<VideoItemShape[^>]*\bmarked\b/);
    });

    it("uses the marked video tile only in the video-item scene", () => {
        const markedScenes = scenes.filter((file) =>
            /<VideoItemShape[^>]*\bmarked\b/.test(readFileSync(new URL(file, scenesDir), "utf8")),
        );
        expect(markedScenes).toEqual(["VideoItemPv.svelte"]);
    });

    it("pads only the zoomed video-item mark", () => {
        expect(readFileSync(new URL("VideoItemPv.svelte", scenesDir), "utf8")).toContain("markPad");
        expect(readFileSync(new URL("AdsPromotionsPv.svelte", scenesDir), "utf8")).not.toContain("markPad");
    });
});
