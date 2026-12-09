// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
    computeTitleInsets,
    runTitleInset,
    restoreTitleInset,
    INSET_LEFT_PROP,
    INSET_RIGHT_PROP,
    INSET_MARKER,
} from "../title-inset";
import { DEFAULT_SETTINGS, type Settings } from "../settings";

/**
 * Tests for the measured title-inset pass (bug #1, design-contracts.md).
 *
 * The pass measures the text column's real insets (avatar left, menu button right) and pads the
 * SMALLER side up to the larger one, so both effective insets become equal and the text box is
 * centered on the card axis — independent of avatars/buttons being visible, hidden or repositioned.
 */

/** Centered settings (curated defaults already center title + meta). */
function centeredSettings(): Settings {
    const s = structuredClone(DEFAULT_SETTINGS);
    s.styling.enabled = true;
    s.styling.titleAlign = "center";
    s.styling.metaAlign = "center";
    return s;
}

/** One grid card: host with a text column. */
const CARD = `
<ytd-rich-item-renderer>
    <yt-lockup-metadata-view-model class="ytLockupMetadataViewModelHost ytLockupMetadataViewModelStandard">
        <div class="ytLockupMetadataViewModelAvatar"></div>
        <div class="ytLockupMetadataViewModelTextContainer"></div>
        <div class="ytLockupMetadataViewModelMenuButton"></div>
    </yt-lockup-metadata-view-model>
</ytd-rich-item-renderer>`;

/** Stubs `getBoundingClientRect` on an element (jsdom has no layout engine). */
function rect(el: Element, left: number, right: number): void {
    el.getBoundingClientRect = () =>
        ({
            left,
            right,
            top: 0,
            bottom: 0,
            width: right - left,
            height: 0,
            x: left,
            y: 0,
            toJSON: () => ({}),
        }) as DOMRect;
}

/** Mounts the card and returns host + text column. */
function mountCard(hostLeft: number, hostRight: number, colLeft: number, colRight: number) {
    document.body.innerHTML = CARD;
    const host = document.querySelector<HTMLElement>(".ytLockupMetadataViewModelHost")!;
    const column = document.querySelector<HTMLElement>(".ytLockupMetadataViewModelTextContainer")!;
    rect(host, hostLeft, hostRight);
    rect(column, colLeft, colRight);
    return { host, column };
}

/** Reads the published padding properties. */
function pads(host: HTMLElement): { left: string; right: string } {
    return {
        left: host.style.getPropertyValue(INSET_LEFT_PROP),
        right: host.style.getPropertyValue(INSET_RIGHT_PROP),
    };
}

beforeEach(() => {
    document.body.innerHTML = "";
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe("computeTitleInsets", () => {
    it("pads the LEFT side when the right inset is larger (menu column side)", () => {
        expect(computeTitleInsets(0, 52)).toEqual({ left: 52, right: 0 });
    });

    it("pads the RIGHT side when the left inset is larger (avatar side)", () => {
        expect(computeTitleInsets(44, 8)).toEqual({ left: 0, right: 36 });
    });

    it("pads nothing when both sides are equal", () => {
        expect(computeTitleInsets(24, 24)).toEqual({ left: 0, right: 0 });
    });

    it("keeps sub-pixel geometry at 0.1px precision and never goes negative", () => {
        expect(computeTitleInsets(0.4, 24.7)).toEqual({ left: 24.3, right: 0 });
        expect(computeTitleInsets(30, 30.04)).toEqual({ left: 0, right: 0 });
        expect(computeTitleInsets(-5, 10)).toEqual({ left: 15, right: 0 });
    });
});

describe("runTitleInset", () => {
    it("publishes the measured padding on the host (right side larger)", () => {
        const { host } = mountCard(100, 400, 100, 348);
        runTitleInset(centeredSettings());
        expect(pads(host)).toEqual({ left: "52px", right: "0px" });
        expect(host.getAttribute(INSET_MARKER)).toBe("0|52");
    });

    it("publishes the measured padding on the host (left side larger)", () => {
        const { host } = mountCard(100, 400, 150, 390);
        runTitleInset(centeredSettings());
        // * L = 50, R = 10 → the left side is larger, so the RIGHT side gets the padding.
        expect(pads(host)).toEqual({ left: "0px", right: "40px" });
    });

    it("writes only when a value actually changes (sub-pixel noise is ignored)", () => {
        const { host } = mountCard(100, 400, 100, 348);
        runTitleInset(centeredSettings());
        const spy = vi.spyOn(host.style, "setProperty");
        runTitleInset(centeredSettings());
        expect(spy).not.toHaveBeenCalled();
    });

    it("skips hosts without a text column and zero-width hosts", () => {
        document.body.innerHTML = `<ytd-rich-item-renderer><div class="ytLockupMetadataViewModelHost"></div></ytd-rich-item-renderer>`;
        const noColumn = document.querySelector<HTMLElement>(".ytLockupMetadataViewModelHost")!;
        runTitleInset(centeredSettings());
        expect(pads(noColumn)).toEqual({ left: "", right: "" });

        const { host } = mountCard(100, 100, 100, 100);
        runTitleInset(centeredSettings());
        expect(pads(host)).toEqual({ left: "", right: "" });
    });

    it("removes the properties when centering is off", () => {
        const { host } = mountCard(100, 400, 100, 348);
        runTitleInset(centeredSettings());
        expect(pads(host).left).toBe("52px");

        const s = centeredSettings();
        s.styling.titleAlign = "start";
        s.styling.metaAlign = "left";
        runTitleInset(s);
        expect(pads(host)).toEqual({ left: "", right: "" });
        expect(host.hasAttribute(INSET_MARKER)).toBe(false);
    });

    it("removes the properties when styling is disabled", () => {
        const { host } = mountCard(100, 400, 100, 348);
        runTitleInset(centeredSettings());

        const s = centeredSettings();
        s.styling.enabled = false;
        runTitleInset(s);
        expect(pads(host)).toEqual({ left: "", right: "" });
    });
});

describe("restoreTitleInset", () => {
    it("clears both properties and the marker", () => {
        const { host } = mountCard(100, 400, 100, 348);
        runTitleInset(centeredSettings());
        restoreTitleInset();
        expect(pads(host)).toEqual({ left: "", right: "" });
        expect(host.hasAttribute(INSET_MARKER)).toBe(false);
    });
});
