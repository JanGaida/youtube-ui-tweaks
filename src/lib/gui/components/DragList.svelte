<script lang="ts">
    /**
     * DragList: the list boundary for pointer-reordered cards.
     *
     * The committed order stays owned by the settings store (`items`); during a
     * drag this component derives a preview order from the shared drag session
     * and renders it with Svelte's `flip` animation. The dragged row stays in
     * the flow at its prospective slot and is dimmed by `DraggableRow`, so the
     * list physically shows its post-drop state.
     *
     * Only this component measures the rows (layout-space `offsetTop`, not the
     * animated rects) and decides the insertion index. Rows register their
     * element and drive the gesture lifecycle through the list context.
     */
    import { flip } from "svelte/animate";
    import { setContext, type Snippet } from "svelte";
    import {
        clampInsertion,
        INSERTION_HYSTERESIS,
        resolveInsertion,
        type DragType,
        type DropPosition,
        type SlotRect,
    } from "../shell/dnd-drop";
    import { dragSession } from "../shell/dnd-session.svelte";
    import { DND_LIST_CONTEXT, type DragListApi } from "./dnd-list-context";

    let {
        items,
        onReorder,
        children,
    }: {
        /** Committed row ids in display order. */
        items: string[];
        /** Commit callback; the target is the neighbour at the insertion point. */
        onReorder: (draggedId: string, targetId: string, position: DropPosition) => void;
        /** Row renderer, called once per id with the id as its parameter. */
        children: Snippet<[string]>;
    } = $props();

    const listId = $props.id();

    /** Registered row elements, keyed by stable row id. */
    const rows = new Map<string, HTMLElement>();

    /** Row that owns the active gesture in this list. */
    let draggedId = $state<string | null>(null);
    /** Committed index of the dragged row at gesture start. */
    let originalIndex = 0;
    /** Stable `offsetParent` for layout-space pointer conversion. */
    let offsetParent: HTMLElement | null = null;
    /** Committed order snapshot used to detect invalidating external changes. */
    let committedSnapshot = "";

    /** Preview order: committed items with the dragged row moved to the insertion. */
    const previewIds = $derived.by(() => {
        const dragged = dragSession.id;
        const insertion = dragSession.insertion;
        if (dragSession.listId !== listId || !dragged || insertion === null) return items;
        const remaining = items.filter((id) => id !== dragged);
        if (remaining.length === items.length) return items;
        const at = clampInsertion(insertion, remaining.length);
        return [...remaining.slice(0, at), dragged, ...remaining.slice(at)];
    });

    /**
     * Reflow duration in ms; respects `prefers-reduced-motion`.
     *
     * @param distance - Flip distance in px (Svelte's animate contract).
     */
    function flipDuration(distance: number): number {
        if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
            return 0;
        }
        return Math.min(160, 90 + distance * 0.35);
    }

    function register(id: string, row: HTMLElement): void {
        rows.set(id, row);
    }

    function unregister(id: string): void {
        rows.delete(id);
    }

    /**
     * Opens a drag session for this list.
     *
     * @param id   - Row id.
     * @param row  - Row root element.
     * @param type - Drag family of the row.
     * @returns True when the row now owns the session.
     */
    function begin(id: string, row: HTMLElement, type: DragType): boolean {
        if (!items.includes(id)) return false;
        if (!dragSession.begin(listId, type, id)) return false;
        draggedId = id;
        originalIndex = items.indexOf(id);
        offsetParent = (row.offsetParent as HTMLElement | null) ?? row.parentElement;
        committedSnapshot = items.join("\u0000");
        dragSession.update(listId, originalIndex);
        return true;
    }

    /**
     * Sums `offsetTop` up to the list's offsetParent.
     *
     * A flip transform turns the slot wrapper into an offsetParent, so a single
     * `row.offsetTop` would switch coordinate spaces mid-animation. Walking the
     * chain keeps every slot in the section body's layout space.
     *
     * @param el        - Row element.
     * @param container - The list's offsetParent (section body).
     */
    function layoutTop(el: HTMLElement, container: HTMLElement): number {
        let top = 0;
        let node: HTMLElement | null = el;
        while (node && node !== container) {
            top += node.offsetTop;
            node = node.offsetParent as HTMLElement | null;
        }
        return top;
    }

    /**
     * Recomputes the insertion index from the pointer's viewport Y.
     *
     * @param clientY - Pointer Y in viewport coordinates.
     */
    function update(clientY: number): void {
        if (draggedId === null || !offsetParent) return;
        const slots: SlotRect[] = [];
        for (const id of items) {
            if (id === draggedId) continue;
            const row = rows.get(id);
            if (!row) continue;
            slots.push({ top: layoutTop(row, offsetParent), height: row.offsetHeight });
        }
        slots.sort((a, b) => a.top - b.top);
        const pointerTop = clientY - offsetParent.getBoundingClientRect().top;
        const current = dragSession.insertion ?? originalIndex;
        dragSession.update(listId, resolveInsertion(slots, pointerTop, current, INSERTION_HYSTERESIS));
    }

    /**
     * Closes the session; commits the preview order when requested.
     *
     * @param commit - True on drop, false on cancel/unmount.
     */
    function end(commit: boolean): void {
        const dragged = draggedId;
        const insertion = dragSession.insertion;
        const active = dragSession.listId === listId;
        draggedId = null;
        offsetParent = null;
        committedSnapshot = "";
        if (
            commit &&
            active &&
            dragged &&
            insertion !== null &&
            insertion !== originalIndex &&
            items.includes(dragged)
        ) {
            const remaining = items.filter((id) => id !== dragged);
            const at = clampInsertion(insertion, remaining.length);
            if (at >= remaining.length) {
                const last = remaining[remaining.length - 1];
                if (last) onReorder(dragged, last, "after");
            } else {
                onReorder(dragged, remaining[at], "before");
            }
        }
        if (active) dragSession.clear();
    }

    /* * An external order change (import, reset, another list) invalidates the
         preview. Comparing the joined snapshot avoids cancelling on a new array
         with identical contents. */
    $effect(() => {
        const dragged = draggedId;
        if (!dragged) return;
        if (items.join("\u0000") !== committedSnapshot) end(false);
    });

    const api: DragListApi = { listId, register, unregister, begin, update, end };
    setContext(DND_LIST_CONTEXT, api);
</script>

{#each previewIds as id (id)}
    <div class="yt-tweaks-dnd-slot" animate:flip={{ duration: flipDuration }}>
        {@render children(id)}
    </div>
{/each}
