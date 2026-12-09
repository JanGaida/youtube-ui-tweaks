// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { markClampRelease } from "../features/grid-styling";

const ATTR = "data-yt-tweaks-clamp-release";

/** Renders a grid card whose text container holds the given title markup. */
function fixture(inner: string): void {
    document.body.innerHTML = `
        <ytd-rich-item-renderer>
            <div class="ytLockupMetadataViewModelStandard ytLockupMetadataViewModelRichGridLegacyTypography">
                <div class="ytLockupMetadataViewModelTextContainer">${inner}</div>
            </div>
        </ytd-rich-item-renderer>`;
}

describe("grid-styling clamp-release markers", () => {
    beforeEach(() => {
        document.body.innerHTML = "";
    });

    it("marks every ancestor between the text container and the title anchor", () => {
        fixture(`
            <h3 class="ytLockupMetadataViewModelHeadingReset">
                <div id="unknown-wrapper">
                    <a class="ytLockupMetadataViewModelTitle"><span>Title</span></a>
                </div>
            </h3>`);
        markClampRelease(false);

        // * Unknown native wrapper + heading are released …
        expect(document.getElementById("unknown-wrapper")?.hasAttribute(ATTR)).toBe(true);
        expect(document.querySelector("h3")?.hasAttribute(ATTR)).toBe(true);
        // * … the anchor keeps OUR clamp and the container keeps YouTube's box.
        expect(document.querySelector(".ytLockupMetadataViewModelTitle")?.hasAttribute(ATTR)).toBe(false);
        expect(document.querySelector(".ytLockupMetadataViewModelTextContainer")?.hasAttribute(ATTR)).toBe(false);
    });

    it("drops stale markers when the title disappears", () => {
        fixture(`
            <h3 id="heading" class="ytLockupMetadataViewModelHeadingReset">
                <a class="ytLockupMetadataViewModelTitle"><span>Title</span></a>
            </h3>`);
        markClampRelease(false);
        expect(document.getElementById("heading")?.hasAttribute(ATTR)).toBe(true);

        document.querySelector(".ytLockupMetadataViewModelTitle")?.remove();
        markClampRelease(false);
        expect(document.getElementById("heading")?.hasAttribute(ATTR)).toBe(false);
        expect(document.querySelectorAll(`[${ATTR}]`)).toHaveLength(0);
    });
});
