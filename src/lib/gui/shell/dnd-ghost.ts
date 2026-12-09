// ─────────────────────────────────────────────────────────────────────────────
// MARK: Drag ghost — floating full-row preview for pointer-reordered rows
// ─────────────────────────────────────────────────────────────────────────────
// * The ghost is a clone of the whole row card (grip + label + control), wrapped
//   in a positioned shell. `DraggableRow` keeps the node and moves it with the
//   pointer via `positionDragGhost()`; it is removed when the gesture ends. No
//   `setDragImage()` (HTML5 drag-and-drop) is involved.
// * The node lives off-viewport in `document.body`, i.e. OUTSIDE `.yt-tweaks-panel`.
//   The panel tokens are declared for `.yt-tweaks-drag-ghost` as well (panel.css),
//   so the cloned segmented control resolves the same variables as the real row.
// * `pointer-events: none` (shell.css) and `inert` keep the ghost out of hit
//   testing, focus and the accessibility tree.

/** Class name of the transient drag-preview shell (shell.css). */
export const DRAG_GHOST_CLASS = "yt-tweaks-drag-ghost";

/** Pointer offset inside the ghost card, in CSS px. */
export interface GhostOffset {
    x: number;
    y: number;
}

/** State classes that must never be cloned into the floating preview. */
const STRIPPED_CLASSES = ["is-dragging", "is-drop-before", "is-drop-after"];
/** Attributes that would duplicate the live row's identity. */
const STRIPPED_ATTRIBUTES = ["id", "draggable", "data-row-id", "data-drag-type"];

/**
 * Clones a row into an off-viewport, non-interactive ghost shell.
 *
 * @param row - The row root element (`.yt-tweaks-dnd-row`).
 * @returns The appended ghost element; the caller positions it and removes it on end.
 */
export function createDragGhost(row: HTMLElement): HTMLElement {
    const ghost = document.createElement("div");
    ghost.className = DRAG_GHOST_CLASS;
    ghost.dataset.act = "drag-ghost";
    ghost.setAttribute("aria-hidden", "true");
    ghost.setAttribute("inert", "");

    const clone = row.cloneNode(true) as HTMLElement;
    clone.classList.remove(...STRIPPED_CLASSES);
    for (const attribute of STRIPPED_ATTRIBUTES) clone.removeAttribute(attribute);
    clone.querySelectorAll("[id]").forEach((el) => el.removeAttribute("id"));
    // * The preview is a picture: nothing inside it may take focus or keyboard input.
    clone.querySelectorAll("button, input, select, textarea, a").forEach((el) => {
        el.setAttribute("tabindex", "-1");
    });
    // * Strip the radio group name: the clone lives in the same document as the live
    //   control, and a shared name would couple their checked state.
    clone.querySelectorAll("input").forEach((el) => el.removeAttribute("name"));

    // * `cloneNode` copies attributes, not live input state or scroll offsets.
    syncCheckedState(row, clone);
    syncTrackScroll(row, clone);

    clone.style.height = "auto";
    clone.style.cursor = "default";
    clone.style.pointerEvents = "none";

    const width = Math.round(row.getBoundingClientRect().width);
    if (width > 0) ghost.style.width = `${width}px`;

    ghost.append(clone);
    document.body.append(ghost);
    return ghost;
}

/**
 * Copies the live checked state of every input into the clone.
 *
 * @param source - The live row element.
 * @param clone  - The cloned row element.
 */
function syncCheckedState(source: HTMLElement, clone: HTMLElement): void {
    const sourceInputs = source.querySelectorAll<HTMLInputElement>("input");
    const cloneInputs = clone.querySelectorAll<HTMLInputElement>("input");
    sourceInputs.forEach((input, index) => {
        const target = cloneInputs[index];
        if (target) target.checked = input.checked;
    });
}

/**
 * Copies each segmented track's horizontal scroll position into the clone.
 *
 * @param source - The live row element.
 * @param clone  - The cloned row element.
 */
function syncTrackScroll(source: HTMLElement, clone: HTMLElement): void {
    const sourceTracks = source.querySelectorAll<HTMLElement>(".yt-tweaks-segtrack");
    const cloneTracks = clone.querySelectorAll<HTMLElement>(".yt-tweaks-segtrack");
    sourceTracks.forEach((track, index) => {
        const target = cloneTracks[index];
        if (target) target.scrollLeft = track.scrollLeft;
    });
}

/**
 * Computes where the pointer sits inside the row (grab offset).
 *
 * @param rowRect - Bounding rect of the dragged row.
 * @param clientX - Pointer X at drag start.
 * @param clientY - Pointer Y at drag start.
 * @returns Rounded offsets so the ghost keeps the grabbed spot under the pointer.
 */
export function grabOffset(rowRect: { left: number; top: number }, clientX: number, clientY: number): GhostOffset {
    return { x: Math.round(clientX - rowRect.left), y: Math.round(clientY - rowRect.top) };
}

/**
 * Places the ghost under the pointer with the grab offset applied.
 *
 * @param ghost   - The ghost shell from {@link createDragGhost}.
 * @param clientX - Current pointer X.
 * @param clientY - Current pointer Y.
 * @param offset  - Grab offset from {@link grabOffset}.
 */
export function positionDragGhost(ghost: HTMLElement, clientX: number, clientY: number, offset: GhostOffset): void {
    ghost.style.left = "0";
    ghost.style.top = "0";
    ghost.style.transform = `translate3d(${clientX - offset.x}px, ${clientY - offset.y}px, 0)`;
}
