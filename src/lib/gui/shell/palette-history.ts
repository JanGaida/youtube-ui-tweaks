// ─────────────────────────────────────────────────────────────────────────────
// MARK: Palette history — pure ranking helpers for the empty-query groups
// ─────────────────────────────────────────────────────────────────────────────
// * Section visits are recorded from App.scrollToSection (chip clicks + palette jumps).
// * "Recently visited" is the newest slice; "Most used" ranks the remaining records by
//   visit count, so the two groups never repeat the same section.

import { PALETTE_HISTORY_MAX, type PaletteHistoryEntry } from "../../core/settings";

/** Entries shown per palette group. */
export const PALETTE_GROUP_MAX = 3;
/** Upper bound for a single section's visit counter. */
const COUNT_MAX = 999;

/** Stable dedupe key for a section. */
export function historyKey(catId: string, secId: string): string {
    return `${catId}|${secId}`;
}

/**
 * Records one section visit (insert or update) and keeps the list newest-first.
 *
 * @param entries - Current history entries.
 * @param catId - Category id of the visited section.
 * @param secId - Section id of the visited section.
 * @param now - Visit timestamp (epoch ms).
 * @returns A new capped list with the visit applied.
 */
export function recordVisit(
    entries: PaletteHistoryEntry[],
    catId: string,
    secId: string,
    now: number,
): PaletteHistoryEntry[] {
    const key = historyKey(catId, secId);
    const existing = entries.find((entry) => historyKey(entry.catId, entry.secId) === key);
    const next: PaletteHistoryEntry = existing
        ? { ...existing, lastVisit: now, count: Math.min(existing.count + 1, COUNT_MAX) }
        : { catId, secId, lastVisit: now, count: 1 };
    return [next, ...entries.filter((entry) => historyKey(entry.catId, entry.secId) !== key)]
        .sort((a, b) => b.lastVisit - a.lastVisit)
        .slice(0, PALETTE_HISTORY_MAX);
}

/**
 * Returns the newest distinct sections.
 *
 * @param entries - History entries.
 * @param max - Maximum entries to return.
 * @returns Newest-first slice.
 */
export function toRecent(entries: PaletteHistoryEntry[], max = PALETTE_GROUP_MAX): PaletteHistoryEntry[] {
    return [...entries].sort((a, b) => b.lastVisit - a.lastVisit).slice(0, max);
}

/**
 * Returns the most-visited sections, excluding the ones already shown elsewhere.
 *
 * @param entries - History entries.
 * @param excludeKeys - Section keys already rendered in another group.
 * @param max - Maximum entries to return.
 * @returns Highest-count-first slice (last visit breaks ties).
 */
export function toMostUsed(
    entries: PaletteHistoryEntry[],
    excludeKeys: Set<string>,
    max = PALETTE_GROUP_MAX,
): PaletteHistoryEntry[] {
    return entries
        .filter((entry) => !excludeKeys.has(historyKey(entry.catId, entry.secId)))
        .sort((a, b) => b.count - a.count || b.lastVisit - a.lastVisit)
        .slice(0, max);
}
