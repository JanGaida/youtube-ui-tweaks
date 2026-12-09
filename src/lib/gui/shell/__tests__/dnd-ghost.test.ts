// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { createDragGhost, grabOffset, positionDragGhost, DRAG_GHOST_CLASS } from "../dnd-ghost";

/** Builds a minimal full row (zone + control) attached to the body. */
function makeRow(): HTMLElement {
    const row = document.createElement("div");
    row.className = "yt-tweaks-dnd-row is-dragging";
    row.dataset.rowId = "main";
    row.dataset.dragType = "group";
    row.innerHTML = `
        <div class="yt-tweaks-dnd-zone">
            <button class="yt-tweaks-dnd-handle"></button>
            <span class="yt-tweaks-field-label">Main</span>
        </div>
        <div class="yt-tweaks-field-control">
            <div class="yt-tweaks-segfield">
                <div class="yt-tweaks-segtrack" role="radiogroup">
                    <label class="yt-tweaks-segopt">
                        <input type="radio" name="visibility" value="visible" checked />
                        <span>Visible</span>
                    </label>
                    <label class="yt-tweaks-segopt">
                        <input type="radio" name="visibility" value="hidden" />
                        <span>Hidden</span>
                    </label>
                </div>
            </div>
        </div>`;
    document.body.append(row);
    row.getBoundingClientRect = () => ({ width: 320, height: 66 }) as DOMRect;
    return row;
}

afterEach(() => {
    document.body.innerHTML = "";
});

describe("createDragGhost", () => {
    it("clones the full row into an aria-hidden, inert, non-interactive ghost card", () => {
        const row = makeRow();
        const ghost = createDragGhost(row);

        expect(ghost.classList.contains(DRAG_GHOST_CLASS)).toBe(true);
        expect(ghost.dataset.act).toBe("drag-ghost");
        expect(ghost.getAttribute("aria-hidden")).toBe("true");
        expect(ghost.hasAttribute("inert")).toBe(true);
        expect(ghost.style.width).toBe("320px");
        expect(ghost.textContent).toContain("Main");
        expect(ghost.textContent).toContain("Visible");
        expect(ghost.parentElement).toBe(document.body);

        const clone = ghost.firstElementChild as HTMLElement;
        expect(clone.classList.contains("yt-tweaks-dnd-row")).toBe(true);
        expect(clone.classList.contains("is-dragging")).toBe(false);
        expect(clone.hasAttribute("data-row-id")).toBe(false);
        expect(clone.hasAttribute("data-drag-type")).toBe(false);
        expect(clone.querySelectorAll(".yt-tweaks-field-control")).toHaveLength(1);
        expect(clone.querySelectorAll(".yt-tweaks-segtrack")).toHaveLength(1);
        expect(clone.querySelector("button")?.getAttribute("tabindex")).toBe("-1");
        expect(Array.from(clone.querySelectorAll("input")).every((input) => !input.hasAttribute("name"))).toBe(true);
    });

    it("copies the live checked state instead of the initial attributes", () => {
        const row = makeRow();
        const inputs = row.querySelectorAll<HTMLInputElement>("input");
        inputs[1]!.checked = true;

        const ghost = createDragGhost(row);
        const cloneInputs = ghost.querySelectorAll<HTMLInputElement>("input");

        expect(cloneInputs[0]!.checked).toBe(false);
        expect(cloneInputs[1]!.checked).toBe(true);
    });
});

describe("grabOffset", () => {
    it("returns the rounded pointer position inside the row", () => {
        expect(grabOffset({ left: 100, top: 50 }, 132.4, 61.6)).toEqual({ x: 32, y: 12 });
    });
});

describe("positionDragGhost", () => {
    it("moves the card under the pointer with the grab offset applied", () => {
        const ghost = createDragGhost(makeRow());
        positionDragGhost(ghost, 200, 100, { x: 20, y: 10 });

        expect(ghost.style.left).toBe("0px");
        expect(ghost.style.top).toBe("0px");
        expect(ghost.style.transform).toBe("translate3d(180px, 90px, 0)");
    });
});
