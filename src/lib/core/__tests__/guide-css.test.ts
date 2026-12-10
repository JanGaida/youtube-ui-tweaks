import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, type GuideSettings } from "../settings";
import type { PageType } from "../page";
import { guideCss } from "../guide/css";
import { entryHideRule, groupHideRule } from "../guide/entries/selectors";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: guide CSS — one rule owner per mode
// ─────────────────────────────────────────────────────────────────────────────

function guide(overrides: Partial<GuideSettings> = {}): GuideSettings {
    return { ...structuredClone(DEFAULT_SETTINGS.guide), ...overrides };
}

function css(g: GuideSettings, page: PageType = "home"): string {
    return guideCss(g, page).join("\n");
}

describe("guideCss surfaces", () => {
    it("emits nothing while the feature is disabled", () => {
        expect(guideCss(guide({ enabled: false }), "home")).toEqual([]);
    });

    it("standard with the native width emits no guide-surface rule", () => {
        const out = css(guide({ surface: "standard", width: "default", showFooter: true, showMoreButton: true }));
        expect(out).not.toContain("ytd-mini-guide-renderer { display: none");
        expect(out).not.toContain("--ytd-mini-guide-width");
        expect(out).not.toContain("padding-left");
    });

    it("hidden hides both renderers and forces offset 0", () => {
        const out = css(guide({ surface: "hidden", showFooter: true, showMoreButton: true }));
        expect(out).toContain("ytd-mini-guide-renderer { display: none");
        expect(out).toContain("tp-yt-app-drawer#guide { display: none");
        expect(out).toContain("padding-left: 0 !important");
    });

    it("non-standard surfaces kill the mini-guide layout slot", () => {
        const out = css(guide({ surface: "drawer-only", presentation: "float" }));
        expect(out).toContain("--ytd-mini-guide-width: 0px");
        expect(out).toContain("ytd-app #content");
    });

    it("width presets work in standard without touching the collapsed rail", () => {
        const out = css(guide({ surface: "standard", width: "compact" }));
        expect(out).toContain("--app-drawer-width: 200px");
        expect(out).toContain("#contentContainer");
        // * Only the OPEN drawer is offset; the mini-guide slot stays native.
        expect(out).toContain("ytd-app:has(tp-yt-app-drawer#guide[opened]) #page-manager { padding-left: 200px");
        expect(out).not.toContain("--ytd-mini-guide-width");
        expect(out).not.toContain("ytd-mini-guide-renderer { display: none");
    });

    it("docked overrides only the closed state and uses the preset offset while open", () => {
        const out = css(guide({ surface: "drawer-only", presentation: "docked", width: "compact" }));
        expect(out).toContain(":not(:has(tp-yt-app-drawer#guide[opened])) #page-manager { padding-left: 0");
        expect(out).toContain(":has(tp-yt-app-drawer#guide[opened]) #page-manager { padding-left: 200px");
        expect(out).not.toContain("ytd-app #page-manager { padding-left: 0");
    });

    it("float forces a constant offset on both carriers, shows the scrim and caps content stacking", () => {
        const out = css(guide({ surface: "drawer-only", presentation: "float" }));
        expect(out).toContain("ytd-app #page-manager { padding-left: 0 !important");
        expect(out).toContain("z-index: 2010");
        expect(out).toContain("data-yt-tweaks-guide-scrim");
        expect(out).toContain(
            "ytd-app:has(tp-yt-app-drawer#guide[opened]) #page-manager { isolation: isolate !important; }",
        );
    });

    it("float puts the translucent surface on the scroll port, never on the host or renderer", () => {
        const out = css(guide({ surface: "drawer-only", presentation: "float" }));
        // * The renderer is the scrolling content; a surface there moves on vertical drag and
        //   lets the page behind show through (2026-12-10 report).
        expect(out).toContain(
            "tp-yt-app-drawer#guide[opened] #guide-content { background-color: color-mix(in srgb, var(--yt-spec-base-background, #0f0f0f) 75%, transparent) !important; -webkit-backdrop-filter: blur(12px) !important; backdrop-filter: blur(12px) !important; }",
        );
        expect(out).toContain(
            "tp-yt-app-drawer#guide[opened] ytd-guide-renderer { background-color: transparent !important; -webkit-backdrop-filter: none !important; backdrop-filter: none !important; }",
        );
        expect(out).not.toContain("min-height: calc(100vh");
        // * The drawer host can span the viewport: it must stay transparent and must not blur the
        //   page (otherwise the milky surface and the blur veil chips and masthead).
        expect(out).toContain(
            "tp-yt-app-drawer#guide[opened] { background: transparent !important; -webkit-backdrop-filter: none !important; backdrop-filter: none !important; }",
        );
        expect(out).not.toMatch(/tp-yt-app-drawer#guide\[opened\] \{ background-color:/);
    });

    it("hides only the drawer's brand header, never the collapsible section headers", () => {
        for (const presentation of ["docked", "float", "pinned"] as const) {
            const out = css(guide({ surface: "drawer-only", presentation }));
            expect(out).toContain("tp-yt-app-drawer#guide #header:has(#guide-button) { display: none !important; }");
            // * A bare `#guide #header` descendant match also hid collapsible section headers
            //   (e.g. "Mein YouTube") on drawer surfaces (2026-12-09 report).
            expect(out).not.toContain("tp-yt-app-drawer#guide #header {");
            // * The drawer header is not a masthead clone; the live masthead is never styled here.
            expect(out).not.toContain("tp-yt-app-drawer#guide ytd-masthead");
        }
    });

    it("owns the drawer band on the host and normalizes both native halves", () => {
        // * Live measurement 2026-12-10: the native reserve is layout-dependent — wide desktop
        //   reserves 56px through the host `top`, compact through `-120px` + 120px padding. The
        //   extension therefore normalizes both halves and owns one 55px band on the host.
        const host = "tp-yt-app-drawer#guide { top: 55px !important; height: calc(100vh - 55px) !important; }";
        const container =
            "tp-yt-app-drawer#guide #contentContainer { padding-top: 0 !important; padding-bottom: 0 !important; }";
        const scroller =
            "tp-yt-app-drawer#guide #guide-content { height: calc(100vh - 55px) !important; overscroll-behavior: contain !important; }";
        // * The live scroll container is the inner scroller; containment must sit on it.
        const inner = "tp-yt-app-drawer#guide #guide-inner-content { overscroll-behavior: contain !important; }";
        for (const presentation of ["docked", "float", "pinned"] as const) {
            const out = css(guide({ surface: "drawer-only", presentation }));
            expect(out).toContain(host);
            expect(out).toContain(container);
            expect(out).toContain(scroller);
            expect(out).toContain(inner);
            expect(out).not.toContain("margin-top: 55px");
            expect(out).not.toContain("--ytd-masthead-height");
            expect(out).not.toContain("ytd-guide-renderer { padding-top");
        }
        for (const surface of ["standard", "hidden"] as const) {
            const out = css(guide({ surface }));
            expect(out).not.toContain("tp-yt-app-drawer#guide { top: 55px");
            expect(out).not.toContain("#contentContainer { padding-top: 0");
            expect(out).not.toContain("overscroll-behavior");
            expect(out).not.toContain("#guide-inner-content");
        }
    });

    it("standard and hidden leave the drawer header untouched (native)", () => {
        for (const surface of ["standard", "hidden"] as const) {
            const out = css(guide({ surface }));
            expect(out).not.toContain("tp-yt-app-drawer#guide #header {");
            expect(out).not.toContain("#guide-content { margin-top");
        }
    });

    it("puts the docked/pinned drawer below the masthead layer", () => {
        expect(css(guide({ surface: "drawer-only", presentation: "docked" }))).toContain(
            "tp-yt-app-drawer#guide { z-index: 2015 !important; }",
        );
        expect(css(guide({ surface: "drawer-only", presentation: "pinned" }))).toContain(
            "tp-yt-app-drawer#guide { z-index: 2015 !important; }",
        );
        const float = css(guide({ surface: "drawer-only", presentation: "float" }));
        expect(float).toContain("tp-yt-app-drawer#guide { z-index: 2010 !important; }");
        expect(float).not.toContain("z-index: 2015");
    });

    it("float lets outside clicks reach the scrim (host passes pointer events)", () => {
        const out = css(guide({ surface: "drawer-only", presentation: "float" }));
        expect(out).toContain("tp-yt-app-drawer#guide[opened] { pointer-events: none !important; }");
        expect(out).toContain("tp-yt-app-drawer#guide[opened] #contentContainer { pointer-events: auto !important; }");
        const docked = css(guide({ surface: "drawer-only", presentation: "docked" }));
        expect(docked).not.toContain("pointer-events: none");
    });

    it("still hides the extension's own masthead bars inside the drawer", () => {
        const out = css(guide({ surface: "drawer-only", presentation: "float" }));
        expect(out).toContain("tp-yt-app-drawer#guide #yt-tweaks-leftbar");
        expect(out).toContain("tp-yt-app-drawer#guide #yt-tweaks-rightbar");
        expect(out).toContain("tp-yt-app-drawer#guide #yt-tweaks-homebar");
    });

    it("pins the masthead backdrop for every drawer surface, never for standard/hidden", () => {
        const rule =
            "ytd-app:has(tp-yt-app-drawer#guide[opened]) #frosted-glass { height: 56px !important; min-height: 0 !important; max-height: 56px !important; }";
        for (const presentation of ["docked", "float", "pinned"] as const) {
            expect(css(guide({ surface: "drawer-only", presentation }))).toContain(rule);
        }
        expect(css(guide({ surface: "standard" }))).not.toContain("#frosted-glass");
        expect(css(guide({ surface: "hidden" }))).not.toContain("#frosted-glass");
    });

    it("caps content stacking on non-watch pages for every drawer surface", () => {
        const cap = "ytd-app:has(tp-yt-app-drawer#guide[opened]) #page-manager { isolation: isolate !important; }";
        for (const presentation of ["docked", "float", "pinned"] as const) {
            expect(css(guide({ surface: "drawer-only", presentation }), "home")).toContain(cap);
            expect(css(guide({ surface: "drawer-only", presentation }), "watch")).not.toContain(cap);
        }
        expect(css(guide({ surface: "standard" }))).not.toContain("isolation: isolate");
        expect(css(guide({ surface: "hidden" }))).not.toContain("isolation: isolate");
    });

    it("pinned uses the preset offset permanently", () => {
        const out = css(guide({ surface: "drawer-only", presentation: "pinned", launcher: "native", width: "large" }));
        expect(out).toContain("ytd-app #page-manager { padding-left: 280px");
        expect(out).toContain("ytd-masthead #guide-button { display: none");
    });
});

describe("guideCss launcher + styling", () => {
    it("hides the hamburger when the launcher is hidden", () => {
        expect(css(guide({ surface: "standard", launcher: "hidden" }))).toContain(
            "ytd-masthead #guide-button { display: none",
        );
    });

    it("hides mini-guide text only for the standard surface", () => {
        const standard = css(guide({ surface: "standard", miniGuide: { iconOnly: true } }));
        expect(standard).toContain("ytd-mini-guide-entry-renderer #endpoint .title");
        expect(standard).toContain("ytd-mini-guide-entry-renderer .title");
        const drawer = css(guide({ surface: "drawer-only", miniGuide: { iconOnly: true } }));
        expect(drawer).not.toContain("ytd-mini-guide-entry-renderer #endpoint .title");
    });

    it("hides the footer and show-more independently", () => {
        const out = css(
            guide({
                surface: "standard",
                showFooter: false,
                showMoreButton: false,
                entries: { hidden: {}, order: [], groups: { hidden: {}, order: [] } },
            }),
        );
        expect(out).toContain("ytd-guide-renderer #footer");
        expect(out).toContain("ytd-guide-entry-renderer#expander-item");
        expect(out).not.toContain(".guide-icon");
    });
});

describe("guideCss page awareness", () => {
    it("emits the same drawer band on watch and home, only the cap differs", () => {
        const watch = css(guide({ surface: "drawer-only", presentation: "docked" }), "watch");
        const home = css(guide({ surface: "drawer-only", presentation: "docked" }), "home");
        const band = "tp-yt-app-drawer#guide { top: 55px !important; height: calc(100vh - 55px) !important; }";
        expect(watch).toContain(band);
        expect(home).toContain(band);
        // * Watch has no content-level chip bar; non-watch pages cap the content stack.
        expect(watch).not.toContain("isolation: isolate");
        expect(home).toContain("isolation: isolate");
    });
});

describe("guideCss entries", () => {
    it("hides a single entry through a generated :has rule", () => {
        const out = css(
            guide({
                surface: "standard",
                entries: {
                    hidden: { history: true },
                    order: [],
                    groups: { hidden: {}, order: [] },
                },
            }),
        );
        expect(out).toContain(entryHideRule("history"));
    });

    it("scopes myChannel to the 'Mein YouTube' section", () => {
        const rule = entryHideRule("myChannel");
        expect(rule).toContain('ytd-guide-section-renderer:has(a[href="/feed/you"])');
        expect(rule).toContain('a[href^="/@"]');
    });

    it("hides a whole group through its signature entry", () => {
        const out = css(
            guide({
                surface: "standard",
                entries: { hidden: {}, order: [], groups: { hidden: { subscriptions: true }, order: [] } },
            }),
        );
        expect(out).toContain(groupHideRule("subscriptions"));
    });

    it("hides a section when every known entry of the group is hidden", () => {
        const out = css(
            guide({
                surface: "standard",
                entries: {
                    hidden: { subscriptions: true },
                    order: [],
                    groups: { hidden: {}, order: [] },
                },
            }),
        );
        // * The subscriptions group's only known entry is hidden → section rule emitted twice
        //   (per-entry is irrelevant; the section rule is the observable behavior).
        expect(out).toContain('ytd-guide-section-renderer:has(a[href^="/feed/subscriptions"])');
    });
});
