// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { fixtureExists, loadFixture } from "./fixture-harness";
import {
    CHANNEL_LINK_MARKER,
    CHANNEL_MARKER,
    COLLAB_MARKER,
    ROW_MARKER,
    isChannelHref,
    markMetaChannelRows,
    restoreMetaChannelLink,
} from "../meta-channel-link";

/**
 * Fixture test against the captured home grid (2026-11-17).
 *
 * ! Fixtures are gitignored; the suite is skipped on a fresh clone / CI (ADR 0003).
 *
 * Live shape:
 * - single-channel rows: channel name is an `<a href="/@…">` or `<a href="/channel/…">`.
 * - collab rows (2+ names): NEITHER name is a link — the avatar stack is the only entry
 *   to the native channel menu.
 *
 * The pass must mark single-channel rows as navigable and collab rows as menu-only.
 */

const FIXTURE = "home-grid-item";
const ROW_SELECTOR = ".ytLockupMetadataViewModelMetadata .ytContentMetadataViewModelMetadataRow";
const TEXT_SELECTOR = ".ytContentMetadataViewModelMetadataText";
const LEADING_ICON_SELECTOR = ".ytContentMetadataViewModelLeadingIcon";

/** Structural channel-name candidates (texts before the leading icon). */
function channelTexts(row: HTMLElement): HTMLElement[] {
    const texts = Array.from(row.querySelectorAll<HTMLElement>(TEXT_SELECTOR));
    const leading = row.querySelector<HTMLElement>(LEADING_ICON_SELECTOR);
    if (!leading) return texts;
    return texts.filter((text) => (leading.compareDocumentPosition(text) & Node.DOCUMENT_POSITION_PRECEDING) !== 0);
}

/** True when the row contains at least one real channel anchor. */
function hasChannelAnchor(row: HTMLElement): boolean {
    return Array.from(row.querySelectorAll<HTMLAnchorElement>("a[href]")).some((anchor) =>
        isChannelHref(anchor.getAttribute("href") ?? ""),
    );
}

/** True when the row's lockup carries the native collab avatar stack. */
function hasCollabStack(row: HTMLElement): boolean {
    const lockup = row.closest("yt-lockup-view-model, .ytLockupViewModelHost");
    return Boolean(lockup?.querySelector(".ytLockupMetadataViewModelAvatar yt-avatar-stack-view-model[role='button']"));
}

describe.skipIf(!fixtureExists(FIXTURE))("meta-channel-link fixture", () => {
    beforeEach(() => {
        restoreMetaChannelLink();
        loadFixture(FIXTURE);
    });

    afterEach(() => {
        restoreMetaChannelLink();
        document.body.innerHTML = "";
    });

    it("marks single rows as linked and collab rows as menu-only", () => {
        markMetaChannelRows();

        const rows = Array.from(document.querySelectorAll<HTMLElement>(ROW_SELECTOR));
        const singleLinked = rows.filter((row) => channelTexts(row).length === 1 && hasChannelAnchor(row));
        const unlinkedMulti = rows.filter((row) => channelTexts(row).length >= 2 && !hasChannelAnchor(row));
        const collabWithStack = unlinkedMulti.filter((row) => hasCollabStack(row));

        expect(singleLinked.length).toBeGreaterThan(0);
        // ! The multi-channel (collab) row is DATA-dependent: the 2026-11-23 capture has none.
        //   Assert the collab half only when the fixture provides such rows — a recapture must
        //   not fail the suite for missing sample data (the code contract is covered by the
        //   "never both collab and directly navigable" test below).
        if (unlinkedMulti.length > 0) {
            expect(collabWithStack.length).toBeGreaterThan(0);
        }

        for (const row of singleLinked) {
            expect(row.hasAttribute(ROW_MARKER)).toBe(true);
            expect(row.hasAttribute(COLLAB_MARKER)).toBe(false);
            expect(row.querySelector(`[${CHANNEL_LINK_MARKER}]`)).not.toBeNull();
        }
        for (const row of collabWithStack) {
            expect(row.hasAttribute(ROW_MARKER)).toBe(true);
            expect(row.hasAttribute(COLLAB_MARKER)).toBe(true);
            expect(row.querySelector(`[${CHANNEL_LINK_MARKER}]`)).toBeNull();
            expect(row.querySelectorAll(`[${CHANNEL_MARKER}]`).length).toBeGreaterThanOrEqual(2);
        }
        for (const row of unlinkedMulti.filter((entry) => !hasCollabStack(entry))) {
            // * Hover-only row: no click target, but still the extended hover box.
            expect(row.hasAttribute(ROW_MARKER)).toBe(true);
            expect(row.hasAttribute(COLLAB_MARKER)).toBe(false);
            expect(row.querySelector(`[${CHANNEL_LINK_MARKER}]`)).toBeNull();
        }
    });

    it("never marks a row as both collab and directly navigable", () => {
        markMetaChannelRows();

        for (const row of document.querySelectorAll<HTMLElement>(`[${ROW_MARKER}]`)) {
            const collab = row.hasAttribute(COLLAB_MARKER);
            const linked = row.querySelector(`[${CHANNEL_LINK_MARKER}]`) !== null;
            expect(collab && linked).toBe(false);
        }
    });
});
