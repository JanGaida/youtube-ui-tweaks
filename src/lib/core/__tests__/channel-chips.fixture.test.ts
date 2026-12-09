// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { loadFixture, fixtureExists } from "./fixture-harness";
import { channelChipsFeature } from "../features/channel-chips";
import { DEFAULT_SETTINGS, type ChannelChipsSettings } from "../settings";
import type { PageCtx } from "../page";

/**
 * Fixture test for the channel-chips selector contract against a REAL captured channel-page
 * DOM (`channel-chips` scene, manual capture — no SPA anchor for channel pages).
 *
 * ! The color rules are page-wide (the feature only runs on `channel`), so this test proves the
 *   STATE selectors instead of an outer scope: the captured `.ytChipShapeActive` /
 *   `.ytChipShapeInactive` surfaces must be colored exactly once, and an active surface must
 *   never be recolored by the inactive rule. If the fixture shows a different chip surface
 *   (no `.ytChipShapeChip`), STOP and adapt the builder with the user — never guess.
 *
 * * Fixtures are gitignored — the whole file is skipped on a fresh clone/CI.
 */
const ctx: PageCtx = { page: "channel", locale: "de", settings: DEFAULT_SETTINGS };

function slice(): ChannelChipsSettings {
    return structuredClone(DEFAULT_SETTINGS.channelChips) as ChannelChipsSettings;
}

/** Injects the feature CSS into the fixture document. */
function injectCss(s: ChannelChipsSettings): void {
    const css = channelChipsFeature.pages.channel?.css?.(s, ctx) ?? [];
    const style = document.createElement("style");
    style.textContent = css.join("\n");
    document.head.append(style);
}

describe.skipIf(!fixtureExists("channel-chips"))("channel-chips fixture (channel-chips.fixture.html)", () => {
    beforeEach(() => {
        document.head.innerHTML = "";
        loadFixture("channel-chips");
    });

    it("captures the channel filter-chip surface, not only the tab bar", () => {
        const chips = document.querySelectorAll("yt-chip-cloud-chip-renderer");
        expect(chips.length, "yt-chip-cloud-chip-renderer").toBeGreaterThan(0);
        expect(document.querySelectorAll(".ytChipShapeChip").length).toBeGreaterThan(0);
    });

    it("colors every selected chip surface", () => {
        const s = slice();
        s.activeColor = "red";
        s.inactiveColor = "default";
        s.chipSize = "standard";
        injectCss(s);

        const active = [...document.querySelectorAll<HTMLElement>(".ytChipShapeActive")];
        expect(active.length, "active chip surface").toBeGreaterThan(0);
        for (const surface of active) {
            expect(getComputedStyle(surface).backgroundColor).toBe("rgb(204, 0, 0)");
        }
        for (const surface of document.querySelectorAll<HTMLElement>(".ytChipShapeInactive")) {
            expect(getComputedStyle(surface).backgroundColor).not.toBe("rgb(204, 0, 0)");
        }
    });

    it("colors every inactive chip surface without overriding the selected one", () => {
        const s = slice();
        s.activeColor = "default";
        s.inactiveColor = "red";
        s.chipSize = "standard";
        injectCss(s);

        const inactive = [...document.querySelectorAll<HTMLElement>(".ytChipShapeInactive")];
        expect(inactive.length, "inactive chip surface").toBeGreaterThan(0);
        for (const surface of inactive) {
            expect(getComputedStyle(surface).backgroundColor).toBe("rgb(122, 16, 16)");
        }
        for (const surface of document.querySelectorAll<HTMLElement>(".ytChipShapeActive")) {
            expect(getComputedStyle(surface).backgroundColor).not.toBe("rgb(122, 16, 16)");
        }
    });

    it("applies the custom chip height to the captured surface", () => {
        const s = slice();
        s.activeColor = "default";
        s.inactiveColor = "default";
        s.chipSize = "custom";
        s.chipSizeCustom = 44;
        injectCss(s);

        const surface = document.querySelector<HTMLElement>(".ytChipShapeChip");
        expect(surface, "chip surface").not.toBeNull();
        expect(getComputedStyle(surface!).height).toBe("44px");
    });
});
