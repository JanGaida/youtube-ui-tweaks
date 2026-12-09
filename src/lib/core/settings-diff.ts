// ─────────────────────────────────────────────────────────────────────────────
// MARK: Settings diff — unsaved-change counting
// ─────────────────────────────────────────────────────────────────────────────
// * Leaf granularity: each changed/added/removed setting leaf counts 1.
// * Arrays are compared as one unit; a missing object subtree counts its leaves.
// * Pure: the store owns the saved mirror; the status bar derives the count.

import type { Settings } from "./settings";

/**
 * Counts leaf-level changes between the persisted and the working settings.
 *
 * @param saved - The last persisted settings (the store's saved mirror).
 * @param current - The live working settings.
 * @returns The number of changed (added/removed/modified) setting leaves.
 */
export function countChanges(saved: Settings, current: Settings): number {
    return countNode(saved as unknown, current as unknown);
}

/** True for plain objects (arrays are compared as values, not walked). */
function isPlainObject(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** Number of leaves in a subtree (arrays and primitives count 1, objects recurse). */
function countLeaves(value: unknown): number {
    if (Array.isArray(value)) return 1;
    if (isPlainObject(value)) {
        let count = 0;
        for (const child of Object.values(value)) count += countLeaves(child);
        return count;
    }
    return 1;
}

/** Recursive diff of two settings nodes. */
function countNode(saved: unknown, current: unknown): number {
    if (Array.isArray(saved) || Array.isArray(current)) {
        return JSON.stringify(saved ?? null) === JSON.stringify(current ?? null) ? 0 : 1;
    }
    const savedObject = isPlainObject(saved);
    const currentObject = isPlainObject(current);
    if (savedObject && currentObject) {
        const keys = new Set([...Object.keys(saved), ...Object.keys(current)]);
        let count = 0;
        for (const key of keys) {
            const inSaved = Object.prototype.hasOwnProperty.call(saved, key);
            const inCurrent = Object.prototype.hasOwnProperty.call(current, key);
            if (!inSaved) count += countLeaves(current[key]);
            else if (!inCurrent) count += countLeaves(saved[key]);
            else count += countNode(saved[key], current[key]);
        }
        return count;
    }
    // * One side is an object/array and the other is not: a replaced value counts 1.
    if (savedObject || currentObject) return 1;
    return saved === current ? 0 : 1;
}
