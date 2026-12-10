import { describe, expect, it } from "vitest";
import { mastheadCssFeature } from "../features/masthead-css";
import { DEFAULT_SETTINGS, type MastheadSettings } from "../settings";
import type { PageCtx } from "../page";

/**
 * Segment-gate isolation (design-contracts.md): turning one menubar section off must drop only that
 * section's CSS rules, never the other segments'.
 */
const build = (overrides: Partial<MastheadSettings>): string => {
    const slice: MastheadSettings = {
        ...DEFAULT_SETTINGS.styling.masthead,
        logoMode: "hide",
        hideSearchButton: true,
        hideMicButton: true,
        hideCreateButton: true,
        hideNotification: "always",
        searchWidthPct: 30,
        toprowOpacityIdle: 50,
        ...overrides,
    };
    const css = mastheadCssFeature.pages["*"]?.css;
    if (!css) throw new Error("masthead-css feature has no * css builder");
    return css(slice, {} as PageCtx).join("\n");
};

const LEFT = ["#logo"];
const SEARCH = ["#voice-search-button", ".ytSearchboxComponentSearchButton", "#center yt-searchbox"];
const RIGHT = ["ytd-button-renderer:first-child", "ytd-notification-topbar-button-renderer"];
const STYLING = ["#end { min-width: 0", "ytd-masthead #container { opacity:"];

describe("masthead-css segment gates", () => {
    it("emits every segment while all gates are on", () => {
        const css = build({});
        for (const selector of [...LEFT, ...SEARCH, ...RIGHT, ...STYLING]) expect(css).toContain(selector);
    });

    it("drops only the left rules when leftEnabled is off", () => {
        const css = build({ leftEnabled: false });
        for (const selector of LEFT) expect(css).not.toContain(selector);
        for (const selector of [...SEARCH, ...RIGHT, ...STYLING]) expect(css).toContain(selector);
    });

    it("drops only the search rules when searchEnabled is off", () => {
        const css = build({ searchEnabled: false });
        for (const selector of SEARCH) expect(css).not.toContain(selector);
        for (const selector of [...LEFT, ...RIGHT, ...STYLING]) expect(css).toContain(selector);
    });

    it("drops only the right rules when rightEnabled is off", () => {
        const css = build({ rightEnabled: false });
        for (const selector of RIGHT) expect(css).not.toContain(selector);
        for (const selector of [...LEFT, ...SEARCH, ...STYLING]) expect(css).toContain(selector);
    });

    it("drops only the styling rules when stylingEnabled is off", () => {
        const css = build({ stylingEnabled: false });
        for (const selector of STYLING) expect(css).not.toContain(selector);
        for (const selector of [...LEFT, ...SEARCH, ...RIGHT]) expect(css).toContain(selector);
    });
});

describe("masthead-css logo mode", () => {
    it("hides the whole logo link in hide mode", () => {
        const css = build({ logoMode: "hide" });
        expect(css).toContain(`ytd-masthead #logo { display: none !important; }`);
    });

    it("keeps the play icon and drops wordmark, country code and wordmark width in logo-only mode", () => {
        const css = build({ logoMode: "logo-only" });
        expect(css).toContain(`g[id^="youtube-paths"] { display: none !important; }`);
        expect(css).toContain(`ytd-topbar-logo-renderer #country-code { display: none !important; }`);
        expect(css).toContain(`ytd-logo { width: 30px !important; overflow: hidden !important; }`);
        expect(css).toContain(`ytd-logo svg { width: 93px !important;`);
        expect(css).not.toContain(`ytd-masthead #logo { display: none !important; }`);
    });

    it("shrinks the logo host without moving the native anchor in logo-only mode", () => {
        const css = build({ logoMode: "logo-only" });
        expect(css).toContain(
            `ytd-masthead ytd-topbar-logo-renderer a#logo { width: auto !important; min-width: 0 !important; }`,
        );
        expect(css).toContain(`ytd-logo { width: 30px !important; overflow: hidden !important; }`);
        expect(css).toContain(
            `yt-icon#logo-icon { width: 30px !important; overflow: hidden !important; justify-content: flex-start !important;`,
        );
        // ! Regression guard: resetting the anchor padding/height or centering the icon in a
        //   40px box shifted the play icon left compared to no-country.
        expect(css).not.toContain(`a#logo { margin: 0`);
        expect(css).not.toContain(`a#logo { padding: 0`);
        expect(css).not.toContain(`height: 40px !important; display: flex`);
    });

    it("keeps the logo-only geometry and recolors both icon paths in logo-only-muted mode", () => {
        const css = build({ logoMode: "logo-only-muted" });
        expect(css).toContain(`g[id^="youtube-paths"] { display: none !important; }`);
        expect(css).toContain(
            `ytd-masthead ytd-topbar-logo-renderer a#logo { width: auto !important; min-width: 0 !important; }`,
        );
        expect(css).toContain(`ytd-logo svg { width: 93px !important;`);
        expect(css).toContain(`path[fill="#FF0033"] { fill: var(--yt-spec-text-primary, #f1f1f1) !important; }`);
        expect(css).toContain(`path[fill="white"] { fill: var(--yt-spec-base-background, #0f0f0f) !important; }`);
        expect(css).not.toContain(`ytd-masthead #logo { display: none !important; }`);
    });

    it("keeps the red icon in logo-only mode (no neutral fill override)", () => {
        const css = build({ logoMode: "logo-only" });
        expect(css).not.toContain(`--yt-spec-text-primary`);
        expect(css).not.toContain(`--yt-spec-base-background`);
    });

    it("drops only the country code in no-country mode", () => {
        const css = build({ logoMode: "no-country" });
        expect(css).toContain(`ytd-topbar-logo-renderer #country-code { display: none !important; }`);
        expect(css).toContain(`ytd-topbar-logo-renderer { width: auto !important; min-width: 0 !important; }`);
        expect(css).not.toContain(`g[id^="youtube-paths"]`);
        expect(css).not.toContain(`ytd-masthead #logo { display: none !important; }`);
    });

    it("hides the native logo in custom-home mode", () => {
        const css = build({ logoMode: "custom-home" });
        expect(css).toContain(`ytd-masthead #logo { display: none !important; }`);
        expect(css).not.toContain(`#country-code`);
    });

    it("emits no logo rule in default mode", () => {
        const css = build({ logoMode: "default" });
        expect(css).not.toContain(`ytd-masthead #logo`);
        expect(css).not.toContain(`#country-code`);
    });
});

/**
 * Regression: a fixed, non-shrinking host basis overflowed YT's 732px #center slot on wide
 * viewports, pushing the search and clear buttons under #end.
 */
describe("masthead-css search sizing", () => {
    it("sizes the shrinkable #center slot and lets the search host fill it", () => {
        const css = build({ searchWidthPct: 50 });
        expect(css).toContain(`ytd-masthead #center { flex: 0 1 50vw !important; min-width: 0 !important;`);
        expect(css).toContain(
            `ytd-masthead #center yt-searchbox, ytd-masthead #center ytd-searchbox { flex: 1 1 auto !important;`,
        );
        expect(css).not.toContain(`flex: 0 0 50vw`);
    });

    it("reserves clear-button space when the search button is hidden", () => {
        const hidden = build({ hideSearchButton: true });
        expect(hidden).toContain(`padding-right: 12px !important`);

        const shown = build({ hideSearchButton: false });
        expect(shown).not.toContain(`padding-right: 12px !important`);
    });
});

describe("masthead-css touch", () => {
    it("neutralizes the idle opacity on touch-only devices", () => {
        const css = build({ toprowOpacityIdle: 50 });
        expect(css).toContain(`@media (hover: none) { ytd-masthead #container { opacity: 1 !important; } }`);
        // * The override must come after the dimmed base rule so equal !important wins.
        expect(css.indexOf("@media (hover: none)")).toBeGreaterThan(css.indexOf("opacity: 0.5 !important"));
    });

    it("emits no opacity rules at the default 100", () => {
        const css = build({ toprowOpacityIdle: 100 });
        expect(css).not.toContain(`ytd-masthead #container { opacity:`);
        expect(css).not.toContain(`@media (hover: none)`);
    });
});
