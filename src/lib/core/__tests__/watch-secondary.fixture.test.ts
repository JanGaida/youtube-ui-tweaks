// @vitest-environment jsdom
import { afterEach, describe, it, expect } from "vitest";
import { watchSecondaryFeature } from "../features/watch-secondary";
import type { PageCtx } from "../page";
import { DEFAULT_SETTINGS } from "../settings";
import { fixtureExists, loadFixture } from "./fixture-harness";

/**
 * Fixture test for the watch-secondary arrangement modes against captured watch pages.
 *
 * Verified facts this pins (captured 2026-11-22, `watch-flexy` at 1600 px /
 * `watch-flexy--narrow` at 900 px):
 * - YouTube switches at ~1000 px: `[is-two-columns_]` above, `[is-single-column]` below.
 * - Two-column: `#columns > #primary` and `#columns > #secondary`, the player sits in
 *   `#primary`, and the recommendation renderer lives in `#secondary-inner > #related`.
 * - Single-column: YouTube itself MOVES the renderer into `#below` (which is inside
 *   `#primary-inner`) and hides `#secondary` (`display: none`); the player leaves `#primary`
 *   for the full-bleed container. A CSS-only two-column pin is impossible there, which is
 *   why the arrangement rules are gated on `:not([is-single-column])`.
 * - Column widths: sidebar = 27.5 % of the viewport, clamped to a 320 px floor
 *   (440 px at 1600, 385 px at 1400, 320 px at 1100 and below); `#primary` keeps
 *   `flex: 1 1 ...` and the 16 px gap comes from its `padding-right`.
 *
 * * DOM-Fixture: `__fixtures__/watch-flexy.fixture.html` and
 *   `__fixtures__/watch-flexy--narrow.fixture.html` (scene `watch-flexy` in
 *   `src/lib/dev/fixtures/scenes.json`; fixtures are gitignored, the file skips on a fresh
 *   clone/CI).
 */
const STEMS = ["watch-flexy", "watch-flexy--narrow"] as const;

describe.skipIf(!STEMS.some((stem) => fixtureExists(stem)))("watch-secondary layout fixture", () => {
    afterEach(() => {
        watchSecondaryFeature.pages.watch?.restore?.();
        document.body.innerHTML = "";
    });

    it.skipIf(!fixtureExists("watch-flexy"))("two-column state keeps the renderer in #secondary-inner", () => {
        const { dom } = loadFixture("watch-flexy");
        const flexy = dom.querySelector("ytd-watch-flexy");
        expect(flexy?.hasAttribute("is-two-columns_")).toBe(true);
        expect(flexy?.hasAttribute("is-single-column")).toBe(false);

        expect(dom.querySelector("#columns > #primary"), "#primary in #columns").not.toBeNull();
        expect(dom.querySelector("#columns > #secondary"), "#secondary in #columns").not.toBeNull();
        expect(dom.querySelector("#primary #player-container"), "player in #primary").not.toBeNull();
        expect(
            dom.querySelector("#secondary-inner #related ytd-watch-next-secondary-results-renderer"),
            "renderer in #secondary-inner",
        ).not.toBeNull();
    });

    it.skipIf(!fixtureExists("watch-flexy"))("records the layout measurements of every stylesOnly target", () => {
        const fixture = loadFixture("watch-flexy");
        for (const selector of ["#columns", "#primary", "#secondary", "#secondary-inner", "#player-container"]) {
            expect(
                fixture.raw.match(new RegExp(`/\\* ${selector} \\*/`)),
                `stylesOnly block for ${selector}`,
            ).not.toBeNull();
        }
        // * The extended props are what make this fixture useful for a layout feature.
        expect(fixture.raw).toContain("flex-direction");
        expect(fixture.raw).toContain("max-width");
    });

    it.skipIf(!fixtureExists("watch-flexy--narrow"))("single-column state relocates the renderer into #below", () => {
        const { dom } = loadFixture("watch-flexy--narrow");
        const flexy = dom.querySelector("ytd-watch-flexy");
        expect(flexy?.hasAttribute("is-single-column")).toBe(true);
        expect(flexy?.hasAttribute("is-two-columns_")).toBe(false);

        // * The renderer is moved out of #secondary into #below — this is why the
        //   arrangement rules must never apply in the single-column state.
        expect(dom.querySelector("#secondary ytd-watch-next-secondary-results-renderer")).toBeNull();
        expect(
            dom.querySelector("#below ytd-watch-next-secondary-results-renderer"),
            "renderer in #below",
        ).not.toBeNull();
        expect(dom.querySelector("#primary-inner > #below"), "#below in #primary-inner").not.toBeNull();
        expect(dom.querySelector("#primary #player-container"), "player leaves #primary").toBeNull();
    });

    it.skipIf(!fixtureExists("watch-flexy-playlist"))(
        "splits a captured playlist beside the metadata and restores it",
        () => {
            loadFixture("watch-flexy-playlist");
            const ctx: PageCtx = {
                page: "watch",
                locale: "de",
                settings: {
                    ...DEFAULT_SETTINGS,
                    watchSecondary: { ...DEFAULT_SETTINGS.watchSecondary, layoutMode: "vertical" },
                },
            };

            watchSecondaryFeature.pages.watch?.run?.(ctx);

            const playlist = document.querySelector<HTMLElement>("ytd-playlist-panel-renderer")!;
            const container = playlist.parentElement!;
            const metadata = container.querySelector<HTMLElement>("[data-yt-tweaks-secondary-split-meta]");
            expect(playlist.closest("#secondary")).toBeNull();
            expect(container.getAttribute("data-yt-tweaks-secondary-split")).toBe("");
            expect(metadata, "metadata block marker").not.toBeNull();
            expect(playlist.hasAttribute("data-yt-tweaks-secondary-split-playlist")).toBe(true);
            expect(playlist.previousElementSibling).toBe(metadata);
            expect(document.querySelector("#related")?.closest("#secondary")).toBeNull();

            watchSecondaryFeature.pages.watch?.restore?.();

            expect(document.querySelector("#secondary-inner ytd-playlist-panel-renderer")).not.toBeNull();
            expect(document.querySelector("[data-yt-tweaks-secondary-split]")).toBeNull();
        },
    );

    it.skipIf(!fixtureExists("watch-flexy"))("matches the captured probe counts", () => {
        const { dom, meta } = loadFixture("watch-flexy");
        for (const probe of ["#columns", "#primary", "#secondary", "#secondary-inner", "#below"]) {
            const expected = meta.probeCounts[probe];
            expect(expected, `probe ${probe}`).toBeDefined();
            expect(dom.querySelectorAll(probe).length, probe).toBe(expected.count);
        }
    });

    it.skipIf(!fixtureExists("watch-flexy--narrow"))("builds the tab host in the native single-column state", () => {
        loadFixture("watch-flexy--narrow");
        const ctx: PageCtx = {
            page: "watch",
            locale: "de",
            settings: {
                ...DEFAULT_SETTINGS,
                watchSecondary: { ...DEFAULT_SETTINGS.watchSecondary, layoutMode: "tabs" },
            },
        };

        watchSecondaryFeature.pages.watch?.run?.(ctx);

        const host = document.querySelector<HTMLElement>("[data-yt-tweaks-watch-tabs]");
        expect(host, "tab host").not.toBeNull();
        expect(host?.closest("#below"), "host stays in #below").not.toBeNull();
        const metadata = document.querySelector("ytd-watch-metadata")!;
        expect(
            metadata.compareDocumentPosition(host!) & Node.DOCUMENT_POSITION_FOLLOWING,
            "metadata precedes the host",
        ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
        expect(
            document.querySelector('[data-yt-tweaks-tab="comments"] ytd-comments#comments'),
            "comments in the comments pane",
        ).not.toBeNull();
        expect(
            document.querySelector('[data-yt-tweaks-tab="recommendations"] #related'),
            "recommendations in the recommendations pane",
        ).not.toBeNull();
        expect(document.querySelector("#secondary-inner > #related")).toBeNull();

        watchSecondaryFeature.pages.watch?.restore?.();
        expect(document.querySelector("[data-yt-tweaks-watch-tabs]")).toBeNull();
        expect(document.querySelector("#below ytd-comments#comments"), "comments restored into #below").not.toBeNull();
    });
});
