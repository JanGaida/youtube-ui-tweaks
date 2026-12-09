// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { createMeasureGate, getLayoutVersion, markLayoutDirty } from "../layout-version";
import { touchesMeasuredLayout } from "../observer";

/** Minimal MutationRecord-shaped input for the pure filter (no live MutationObserver needed). */
function record(target: Node, added: Node[] = [], removed: Node[] = []): MutationRecord {
    return {
        target,
        addedNodes: added as unknown as NodeList,
        removedNodes: removed as unknown as NodeList,
    } as unknown as MutationRecord;
}

describe("layout-version measure gate", () => {
    it("always runs for non-incremental callers", () => {
        const gate = createMeasureGate(60_000);
        expect(gate.shouldRun(undefined)).toBe(true);
        expect(gate.shouldRun(undefined)).toBe(true);
        expect(gate.shouldRun(false)).toBe(true);
    });

    it("skips incremental passes while the version is unchanged", () => {
        const gate = createMeasureGate(60_000);
        expect(gate.shouldRun(true)).toBe(true);
        expect(gate.shouldRun(true)).toBe(false);
        markLayoutDirty();
        expect(gate.shouldRun(true)).toBe(true);
        expect(gate.shouldRun(true)).toBe(false);
    });

    it("bumps the version monotonically", () => {
        const before = getLayoutVersion();
        markLayoutDirty();
        markLayoutDirty();
        expect(getLayoutVersion()).toBe(before + 2);
    });

    it("re-measures after the safety interval even without a version bump", () => {
        vi.useFakeTimers();
        try {
            const gate = createMeasureGate(1500);
            expect(gate.shouldRun(true)).toBe(true);
            vi.advanceTimersByTime(1499);
            expect(gate.shouldRun(true)).toBe(false);
            vi.advanceTimersByTime(2);
            expect(gate.shouldRun(true)).toBe(true);
        } finally {
            vi.useRealTimers();
        }
    });

    it("reset forces the next incremental pass", () => {
        const gate = createMeasureGate(60_000);
        expect(gate.shouldRun(true)).toBe(true);
        expect(gate.shouldRun(true)).toBe(false);
        gate.reset();
        expect(gate.shouldRun(true)).toBe(true);
    });
});

describe("observer layout-dirty filter", () => {
    it("ignores text mutations inside a grid card", () => {
        const grid = document.createElement("ytd-rich-grid-renderer");
        const card = document.createElement("ytd-rich-item-renderer");
        const title = document.createElement("span");
        card.append(title);
        grid.append(card);
        document.body.append(grid);

        expect(touchesMeasuredLayout([record(title)])).toBe(false);
        expect(touchesMeasuredLayout([record(title, [document.createTextNode("live count")])])).toBe(false);
        // * The card ITSELF as target is not a renderer change either (the old filter matched
        //   `target.closest(card)` and forced a measurement on every in-card update).
        expect(touchesMeasuredLayout([record(card)])).toBe(false);

        grid.remove();
    });

    it("marks card insertions and removals as layout-dirty", () => {
        const grid = document.createElement("ytd-rich-grid-renderer");
        const card = document.createElement("ytd-rich-item-renderer");
        const title = document.createElement("span");
        card.append(title);
        grid.append(card);
        document.body.append(grid);

        expect(touchesMeasuredLayout([record(grid, [document.createElement("ytd-rich-item-renderer")])])).toBe(true);
        expect(touchesMeasuredLayout([record(title, [], [document.createElement("ytd-rich-item-renderer")])])).toBe(
            true,
        );
        // * A direct childList change on the grid/shelf renderer is a geometry change even when
        //   the added node is not a card (e.g. a renderer swap).
        expect(touchesMeasuredLayout([record(grid)])).toBe(true);
        expect(touchesMeasuredLayout([record(document.createElement("ytd-rich-shelf-renderer"))])).toBe(true);

        grid.remove();
    });
});
