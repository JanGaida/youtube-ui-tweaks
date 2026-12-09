// ─────────────────────────────────────────────────────────────────────────────
// MARK: Drag session — shared pointer-reorder state across drag rows
// ─────────────────────────────────────────────────────────────────────────────
// * One session at a time. The list that owns the gesture writes the state; every
//   row derives its dragged state from it, so no other component mutates foreign
//   DOM. `update` ignores unchanged values: the drag loop runs per animation frame
//   and a no-op write would re-render every row on every frame.
// * The session is list-scoped (`listId`): a row only accepts a drag from its own
//   DragList, so a group entry can never target another group's list.

import type { DragType } from "./dnd-drop";

class DragSessionStore {
    /** List owning the active drag (`null` while idle). */
    listId = $state<string | null>(null);
    /** Family of the row being dragged (`null` while idle). */
    type = $state<DragType | null>(null);
    /** Stable row id being dragged. */
    id = $state<string | null>(null);
    /** Insertion index among the list's non-dragged rows. */
    insertion = $state<number | null>(null);

    /**
     * Opens a session; ignored while another drag is already active.
     *
     * @param listId - Stable id of the list that owns the drag.
     * @param type   - Drag family of the row.
     * @param id     - Stable row id.
     * @returns True when this row now owns the session.
     */
    begin(listId: string, type: DragType, id: string): boolean {
        if (this.id) return false;
        this.listId = listId;
        this.type = type;
        this.id = id;
        this.insertion = null;
        return true;
    }

    /**
     * Updates the insertion index (per-frame safe).
     *
     * @param listId    - List that owns the active drag.
     * @param insertion - Insertion index among the non-dragged rows.
     */
    update(listId: string, insertion: number): void {
        if (this.listId !== listId) return;
        if (this.insertion === insertion) return;
        this.insertion = insertion;
    }

    /** Ends the session (drop, cancel or unmount). Idempotent. */
    clear(): void {
        this.listId = null;
        this.type = null;
        this.id = null;
        this.insertion = null;
    }
}

/** The single shared drag session used by every `DraggableRow`. */
export const dragSession = new DragSessionStore();
