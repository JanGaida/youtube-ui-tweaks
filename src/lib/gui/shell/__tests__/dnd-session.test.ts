// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { dragSession } from "../dnd-session.svelte";

/**
 * Drag session — list-scoped pointer-reorder state machine shared across drag rows.
 *
 * The store is a singleton, so every test starts from a cleared session.
 */

beforeEach(() => {
    dragSession.clear();
});

describe("DragSessionStore", () => {
    it("opens a session with the owning list and row", () => {
        expect(dragSession.begin("list-a", "entry", "row-1")).toBe(true);
        expect(dragSession.listId).toBe("list-a");
        expect(dragSession.type).toBe("entry");
        expect(dragSession.id).toBe("row-1");
        expect(dragSession.insertion).toBeNull();
    });

    it("refuses a second concurrent drag and keeps the owner", () => {
        dragSession.begin("list-a", "entry", "row-1");
        expect(dragSession.begin("list-b", "group", "row-2")).toBe(false);
        expect(dragSession.listId).toBe("list-a");
        expect(dragSession.id).toBe("row-1");
        expect(dragSession.type).toBe("entry");
    });

    it("ignores insertion updates from a foreign list", () => {
        dragSession.begin("list-a", "entry", "row-1");
        dragSession.update("list-b", 5);
        expect(dragSession.insertion).toBeNull();
    });

    it("updates the insertion index for the owning list", () => {
        dragSession.begin("list-a", "entry", "row-1");
        dragSession.update("list-a", 2);
        expect(dragSession.insertion).toBe(2);
        dragSession.update("list-a", 4);
        expect(dragSession.insertion).toBe(4);
    });

    it("tolerates an unchanged insertion value", () => {
        dragSession.begin("list-a", "entry", "row-1");
        dragSession.update("list-a", 3);
        dragSession.update("list-a", 3);
        expect(dragSession.insertion).toBe(3);
    });

    it("clears the session idempotently and allows a fresh drag", () => {
        dragSession.begin("list-a", "button", "row-1");
        dragSession.update("list-a", 1);

        dragSession.clear();
        expect(dragSession.listId).toBeNull();
        expect(dragSession.type).toBeNull();
        expect(dragSession.id).toBeNull();
        expect(dragSession.insertion).toBeNull();

        dragSession.clear();
        expect(dragSession.begin("list-b", "group", "row-9")).toBe(true);
        expect(dragSession.listId).toBe("list-b");
    });
});
