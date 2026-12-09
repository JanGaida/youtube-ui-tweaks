// ─────────────────────────────────────────────────────────────────────────────
// MARK: Drag list context
// ─────────────────────────────────────────────────────────────────────────────
// * `DragList` owns the committed order, the preview order and the layout
//   geometry. Rows only report their element and the gesture lifecycle through
//   this context, so a row never inspects foreign DOM or computes a drop target.

import type { DragType } from "../shell/dnd-drop";

/** Context key for the list controller that owns a draggable row. */
export const DND_LIST_CONTEXT = "yt-tweaks-dnd-list";

/** List-side API exposed to every `DraggableRow` inside a `DragList`. */
export interface DragListApi {
    /** Stable id of this list instance. */
    listId: string;
    /** Registers a row element so the list can measure it in layout space. */
    register(id: string, row: HTMLElement): void;
    /** Drops a row element from the measurement map. */
    unregister(id: string): void;
    /** Opens a session for `id`; false when another drag already owns the session. */
    begin(id: string, row: HTMLElement, type: DragType): boolean;
    /** Recomputes the insertion index from the pointer's viewport Y. */
    update(clientY: number): void;
    /** Closes the session; `commit` writes the reordered list. */
    end(commit: boolean): void;
}
