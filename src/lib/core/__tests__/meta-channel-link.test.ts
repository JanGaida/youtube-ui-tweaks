// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
    CHANNEL_LINK_MARKER,
    CHANNEL_MARKER,
    COLLAB_MARKER,
    ROW_MARKER,
    isChannelHref,
    markMetaChannelRows,
    restoreMetaChannelLink,
    runMetaChannelLink,
} from "../meta-channel-link";
import { metaChannelLinkFeature } from "../features/meta-channel-link";
import { DEFAULT_SETTINGS, type Settings } from "../settings";

/**
 * Tests for meta-channel-link (analysis 2026-11-18):
 * structural channel candidates, anchor-gated row marking, target resolution and the
 * deliberate no-op for plain channel x+1 (fixture-verified: no anchor).
 */

const ROW_SELECTOR = ".ytLockupMetadataViewModelMetadata .ytContentMetadataViewModelMetadataRow";

/** Single channel: the name is a real channel anchor. */
const SINGLE = `
<div class="ytLockupMetadataViewModelMetadata">
    <div class="ytContentMetadataViewModelMetadataRow">
        <span class="ytContentMetadataViewModelMetadataText"><span dir="auto"><a class="ytAttributedStringLink" href="/@zdf">ZDF MAGAZIN ROYALE</a></span></span>
        <span class="ytIconWrapperHost ytContentMetadataViewModelLeadingIcon"></span>
        <span class="ytContentMetadataViewModelMetadataText" data-views="1" aria-label="146.661 Aufrufe">146.7k</span>
        <span aria-hidden="true" class="ytContentMetadataViewModelDelimiter"> </span>
        <span class="ytContentMetadataViewModelMetadataText" data-date="1" aria-label="vor 10 Stunden">10h</span>
    </div>
</div>`;

/** Future-proof multi-channel shape: first name linked, x+1 plain text. */
const MULTI = `
<div class="ytLockupMetadataViewModelMetadata">
    <div class="ytContentMetadataViewModelMetadataRow">
        <span class="ytContentMetadataViewModelMetadataText"><span dir="auto"><a class="ytAttributedStringLink" href="/@pyotr">Pyotr Kurzin | Geopolitics</a></span></span>
        <span aria-hidden="true" class="ytContentMetadataViewModelDelimiter"></span>
        <span class="ytContentMetadataViewModelMetadataText">und Pjotr Kurzin | Geopolitik-Shorts</span>
        <span class="ytIconWrapperHost ytContentMetadataViewModelLeadingIcon"></span>
        <span class="ytContentMetadataViewModelMetadataText" data-views="1">64.3k</span>
        <span aria-hidden="true" class="ytContentMetadataViewModelDelimiter"> </span>
        <span class="ytContentMetadataViewModelMetadataText" data-date="1">12h</span>
    </div>
</div>`;

/** Live collab row (2026-11-17): BOTH names are plain text, no channel anchor at all. */
const MULTI_PLAIN = `
<div class="ytLockupMetadataViewModelMetadata">
    <div class="ytContentMetadataViewModelMetadataRow">
        <span class="ytContentMetadataViewModelMetadataText">Spud The King</span>
        <span aria-hidden="true" class="ytContentMetadataViewModelDelimiter"></span>
        <span class="ytContentMetadataViewModelMetadataText">und Schwingy</span>
        <span class="ytIconWrapperHost ytContentMetadataViewModelLeadingIcon"></span>
        <span class="ytContentMetadataViewModelMetadataText" data-views="1">153.829</span>
        <span aria-hidden="true" class="ytContentMetadataViewModelDelimiter"></span>
        <span class="ytContentMetadataViewModelMetadataText" data-date="1">vor 3 Monaten</span>
    </div>
</div>`;

/** Live collab lockup with the native avatar stack (the only entry to the channel menu). */
const COLLAB = `
<yt-lockup-metadata-view-model class="ytLockupMetadataViewModelHost ytLockupMetadataViewModelStandard">
    <div class="ytLockupMetadataViewModelAvatar">
        <yt-avatar-stack-view-model role="button" aria-label="Collab-Kanäle"></yt-avatar-stack-view-model>
    </div>
    <div class="ytLockupMetadataViewModelMetadata">
        <div class="ytContentMetadataViewModelMetadataRow">
            <span class="ytContentMetadataViewModelMetadataText">Polarity Ambient</span>
            <span aria-hidden="true" class="ytContentMetadataViewModelDelimiter"></span>
            <span class="ytContentMetadataViewModelMetadataText">und 2 weitere</span>
            <span class="ytIconWrapperHost ytContentMetadataViewModelLeadingIcon"></span>
            <span class="ytContentMetadataViewModelMetadataText" data-views="1">1,4 Mio.</span>
            <span aria-hidden="true" class="ytContentMetadataViewModelDelimiter"></span>
            <span class="ytContentMetadataViewModelMetadataText" data-date="1">vor 4 Monaten</span>
        </div>
    </div>
</yt-lockup-metadata-view-model>`;

/** Badge row inside a collab lockup — must never become a channel row. */
const COLLAB_BADGE = `
<yt-lockup-metadata-view-model class="ytLockupMetadataViewModelHost ytLockupMetadataViewModelStandard">
    <div class="ytLockupMetadataViewModelAvatar">
        <yt-avatar-stack-view-model role="button" aria-label="Collab-Kanäle"></yt-avatar-stack-view-model>
    </div>
    <div class="ytLockupMetadataViewModelMetadata">
        <div class="ytContentMetadataViewModelMetadataRow">
            <span class="ytContentMetadataViewModelBadge">Nur für Mitglieder</span>
            <span class="ytIconWrapperHost ytContentMetadataViewModelLeadingIcon"></span>
            <span class="ytContentMetadataViewModelMetadataText">1,2k</span>
        </div>
    </div>
</yt-lockup-metadata-view-model>`;

/** No channel anchor at all — must stay untouched (fail-safe). */
const NO_ANCHOR = `
<div class="ytLockupMetadataViewModelMetadata">
    <div class="ytContentMetadataViewModelMetadataRow">
        <span class="ytContentMetadataViewModelMetadataText">Some Channel</span>
        <span class="ytIconWrapperHost ytContentMetadataViewModelLeadingIcon"></span>
        <span class="ytContentMetadataViewModelMetadataText" data-views="1">1.2k</span>
        <span aria-hidden="true" class="ytContentMetadataViewModelDelimiter"> </span>
        <span class="ytContentMetadataViewModelMetadataText" data-date="1">2h</span>
    </div>
</div>`;

/** A video anchor is not a channel anchor. */
const VIDEO_ANCHOR = `
<div class="ytLockupMetadataViewModelMetadata">
    <div class="ytContentMetadataViewModelMetadataRow">
        <span class="ytContentMetadataViewModelMetadataText"><a href="/watch?v=abc">Video</a></span>
        <span class="ytIconWrapperHost ytContentMetadataViewModelLeadingIcon"></span>
        <span class="ytContentMetadataViewModelMetadataText">1.2k</span>
    </div>
</div>`;

/** Mounts a row snippet and returns the metadata row. */
function mount(html: string): HTMLElement {
    document.body.innerHTML = html;
    return document.querySelector<HTMLElement>(ROW_SELECTOR)!;
}

/** Settings with metaChannelLink enabled/disabled. */
function settings(enabled = true): Settings {
    const s = structuredClone(DEFAULT_SETTINGS);
    s.metaChannelLink.enabled = enabled;
    return s;
}

/** Channel candidates of a row. */
function candidates(row: HTMLElement): HTMLElement[] {
    return Array.from(row.querySelectorAll<HTMLElement>(`[${CHANNEL_MARKER}]`));
}

beforeEach(() => {
    restoreMetaChannelLink();
    document.body.innerHTML = "";
});

afterEach(() => {
    restoreMetaChannelLink();
    document.body.innerHTML = "";
});

describe("isChannelHref", () => {
    it("accepts every native channel path and absolute YouTube links", () => {
        expect(isChannelHref("/@zdf")).toBe(true);
        expect(isChannelHref("/channel/UC123")).toBe(true);
        expect(isChannelHref("/c/SomeName")).toBe(true);
        expect(isChannelHref("/user/someone")).toBe(true);
        expect(isChannelHref("https://www.youtube.com/@zdf")).toBe(true);
    });

    it("rejects videos, external hosts and garbage", () => {
        expect(isChannelHref("/watch?v=abc")).toBe(false);
        expect(isChannelHref("/results?search_query=x")).toBe(false);
        expect(isChannelHref("https://evil.example/@zdf")).toBe(false);
        expect(isChannelHref("javascript:alert(1)")).toBe(false);
        expect(isChannelHref("")).toBe(false);
    });
});

describe("markMetaChannelRows", () => {
    it("marks a single-channel row, its candidate and the link", () => {
        const row = mount(SINGLE);
        markMetaChannelRows();

        expect(row.hasAttribute(ROW_MARKER)).toBe(true);
        const found = candidates(row);
        expect(found).toHaveLength(1);
        expect(found[0].hasAttribute(CHANNEL_LINK_MARKER)).toBe(true);
    });

    it("marks both channel candidates, but only the linked one as navigable", () => {
        const row = mount(MULTI);
        markMetaChannelRows();

        const found = candidates(row);
        expect(found).toHaveLength(2);
        expect(found[0].hasAttribute(CHANNEL_LINK_MARKER)).toBe(true);
        expect(found[1].hasAttribute(CHANNEL_LINK_MARKER)).toBe(false);
    });

    it("marks a plain multi row for hover without an avatar stack (no target)", () => {
        const row = mount(MULTI_PLAIN);
        markMetaChannelRows();

        expect(row.hasAttribute(ROW_MARKER)).toBe(true);
        expect(row.hasAttribute(COLLAB_MARKER)).toBe(false);
        expect(candidates(row)).toHaveLength(2);
        expect(row.querySelector(`[${CHANNEL_LINK_MARKER}]`)).toBeNull();
    });

    it("marks a collab row with an avatar stack (no link marker)", () => {
        const row = mount(COLLAB);
        markMetaChannelRows();

        expect(row.hasAttribute(ROW_MARKER)).toBe(true);
        expect(row.hasAttribute(COLLAB_MARKER)).toBe(true);
        const found = candidates(row);
        expect(found).toHaveLength(2);
        expect(row.querySelector(`[${CHANNEL_LINK_MARKER}]`)).toBeNull();
    });

    it("never marks a badge row inside a collab lockup", () => {
        const row = mount(COLLAB_BADGE);
        markMetaChannelRows();

        expect(row.hasAttribute(ROW_MARKER)).toBe(false);
        expect(row.hasAttribute(COLLAB_MARKER)).toBe(false);
        expect(candidates(row)).toHaveLength(0);
    });

    it("marks a plain single row for hover but publishes no click target", () => {
        const row = mount(NO_ANCHOR);
        markMetaChannelRows();

        expect(row.hasAttribute(ROW_MARKER)).toBe(true);
        expect(row.hasAttribute(COLLAB_MARKER)).toBe(false);
        expect(candidates(row)).toHaveLength(1);
        expect(row.querySelector(`[${CHANNEL_LINK_MARKER}]`)).toBeNull();
    });

    it("does not treat a video link as a channel link", () => {
        const row = mount(VIDEO_ANCHOR);
        markMetaChannelRows();

        expect(row.hasAttribute(ROW_MARKER)).toBe(true);
        expect(row.querySelector(`[${CHANNEL_LINK_MARKER}]`)).toBeNull();
    });

    it("is idempotent and repairs stale marker sets", () => {
        const row = mount(MULTI);
        markMetaChannelRows();
        const firstCandidate = candidates(row)[0];
        // * Simulate a partial re-render: candidate marker lost, row marker kept.
        firstCandidate.removeAttribute(CHANNEL_MARKER);

        markMetaChannelRows();

        expect(candidates(row)).toHaveLength(2);
        expect(row.hasAttribute(ROW_MARKER)).toBe(true);
    });
});

describe("click delegation", () => {
    it("opens the first channel on a row click (views text)", () => {
        const row = mount(MULTI);
        runMetaChannelLink(settings());
        const anchor = row.querySelector<HTMLAnchorElement>('a[href="/@pyotr"]')!;
        let anchorClicks = 0;
        anchor.addEventListener("click", (event) => {
            event.preventDefault();
            anchorClicks++;
        });

        row.querySelector<HTMLElement>('[data-views="1"]')!.click();

        expect(anchorClicks).toBe(1);
    });

    it("opens the native collab menu on row and x+1 clicks", () => {
        const row = mount(COLLAB);
        runMetaChannelLink(settings());
        const stack = document.querySelector<HTMLElement>("yt-avatar-stack-view-model")!;
        let stackClicks = 0;
        stack.addEventListener("click", (event) => {
            event.preventDefault();
            stackClicks++;
        });

        row.querySelector<HTMLElement>('[data-views="1"]')!.click();
        row.querySelectorAll<HTMLElement>(".ytContentMetadataViewModelMetadataText")[1].click();

        expect(stackClicks).toBe(2);
    });

    it("opens channel x+1 when it has its own anchor", () => {
        const row = mount(`
            <div class="ytLockupMetadataViewModelMetadata">
                <div class="ytContentMetadataViewModelMetadataRow">
                    <span class="ytContentMetadataViewModelMetadataText"><a href="/@first">First</a></span>
                    <span aria-hidden="true" class="ytContentMetadataViewModelDelimiter"></span>
                    <span class="ytContentMetadataViewModelMetadataText"><a href="/@second">und Second</a></span>
                    <span class="ytIconWrapperHost ytContentMetadataViewModelLeadingIcon"></span>
                    <span class="ytContentMetadataViewModelMetadataText">1.2k</span>
                </div>
            </div>`);
        runMetaChannelLink(settings());
        const second = row.querySelector<HTMLAnchorElement>('a[href="/@second"]')!;
        const first = row.querySelector<HTMLAnchorElement>('a[href="/@first"]')!;
        let secondClicks = 0;
        let firstClicks = 0;
        second.addEventListener("click", (event) => {
            event.preventDefault();
            secondClicks++;
        });
        first.addEventListener("click", (event) => {
            event.preventDefault();
            firstClicks++;
        });

        row.querySelectorAll<HTMLElement>(".ytContentMetadataViewModelMetadataText")[1].click();

        expect(secondClicks).toBe(1);
        expect(firstClicks).toBe(0);
    });

    it("consumes a click on a plain channel x+1 without navigating", () => {
        const row = mount(MULTI);
        runMetaChannelLink(settings());
        const anchor = row.querySelector<HTMLAnchorElement>('a[href="/@pyotr"]')!;
        let anchorClicks = 0;
        let bubbled = 0;
        anchor.addEventListener("click", (event) => {
            event.preventDefault();
            anchorClicks++;
        });
        document.addEventListener("click", () => bubbled++);

        row.querySelectorAll<HTMLElement>(".ytContentMetadataViewModelMetadataText")[1].click();

        expect(anchorClicks).toBe(0);
        expect(bubbled).toBe(0);
    });

    it("keeps native navigation when the channel anchor itself is clicked", () => {
        const row = mount(SINGLE);
        runMetaChannelLink(settings());
        const anchor = row.querySelector<HTMLAnchorElement>("a")!;
        let anchorClicks = 0;
        let bubbled = 0;
        anchor.addEventListener("click", (event) => {
            event.preventDefault();
            anchorClicks++;
        });
        document.addEventListener("click", () => bubbled++);

        anchor.click();

        expect(anchorClicks).toBe(1);
        expect(bubbled).toBe(1);
    });

    it("ignores modified clicks", () => {
        const row = mount(SINGLE);
        runMetaChannelLink(settings());
        const anchor = row.querySelector<HTMLAnchorElement>("a")!;
        let anchorClicks = 0;
        anchor.addEventListener("click", (event) => {
            event.preventDefault();
            anchorClicks++;
        });

        row.querySelector<HTMLElement>('[data-views="1"]')!.dispatchEvent(
            new MouseEvent("click", { bubbles: true, ctrlKey: true }),
        );

        expect(anchorClicks).toBe(0);
    });

    it("ignores clicks while text is selected", () => {
        const row = mount(SINGLE);
        runMetaChannelLink(settings());
        const anchor = row.querySelector<HTMLAnchorElement>("a")!;
        let anchorClicks = 0;
        anchor.addEventListener("click", (event) => {
            event.preventDefault();
            anchorClicks++;
        });

        const range = document.createRange();
        range.selectNodeContents(row.querySelector<HTMLElement>('[data-views="1"]')!);
        const selection = window.getSelection()!;
        selection.removeAllRanges();
        selection.addRange(range);

        row.querySelector<HTMLElement>('[data-views="1"]')!.click();

        expect(anchorClicks).toBe(0);
        selection.removeAllRanges();
    });

    it("does nothing when the feature is disabled", () => {
        const row = mount(SINGLE);
        runMetaChannelLink(settings(false));
        let bubbled = 0;
        document.addEventListener("click", () => bubbled++);

        row.querySelector<HTMLElement>('[data-views="1"]')!.click();

        expect(row.hasAttribute(ROW_MARKER)).toBe(false);
        expect(bubbled).toBe(1);
    });
});

describe("restore", () => {
    it("removes markers and the listener", () => {
        const row = mount(SINGLE);
        runMetaChannelLink(settings());
        restoreMetaChannelLink();

        expect(document.querySelector(`[${ROW_MARKER}]`)).toBeNull();
        expect(document.querySelector(`[${CHANNEL_MARKER}]`)).toBeNull();
        expect(document.querySelector(`[${CHANNEL_LINK_MARKER}]`)).toBeNull();
        expect(document.querySelector(`[${COLLAB_MARKER}]`)).toBeNull();

        let bubbled = 0;
        document.addEventListener("click", () => bubbled++);
        row.querySelector<HTMLElement>('[data-views="1"]')!.click();
        expect(bubbled).toBe(1);
    });
});

describe("feature CSS", () => {
    it("changes only the metadata text color — no background, no underline", () => {
        const css = metaChannelLinkFeature.pages["*"]!.css!(settings().metaChannelLink, {} as never).join("\n");

        expect(css).toContain("color: var(--yt-spec-text-primary");
        expect(css).toContain("html[dark]");
        expect(css).toContain("#f1f1f1");
        expect(css).toContain("html:not([dark])");
        expect(css).toContain("#0f0f0f");
        expect(css).toContain(".ytContentMetadataViewModelMetadataRow:hover");
        expect(css).toContain(".ytContentMetadataViewModelMetadataText");
        expect(css).not.toContain(":has(");
        expect(css).not.toContain("data-yt-tweaks-meta-channel");
        expect(css).not.toContain("background");
        expect(css).not.toContain("Highlight");
        expect(css).not.toContain("text-decoration");
        expect(css).not.toContain("border-radius");
    });
});
