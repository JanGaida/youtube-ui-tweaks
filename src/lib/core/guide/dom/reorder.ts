import type { GuideSettings } from "../../settings";
import { detectEntryKey, findReorderContainer } from "../entries/keys";
import { detectGroupId } from "../entries/selectors";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: guide reorder — signature-checked DOM moves
// ─────────────────────────────────────────────────────────────────────────────
// * Reordering is the only remaining imperative guide mutation. It runs ONLY when the rendered
//   sequence differs from the desired sequence, so an unchanged guide costs one read pass.
//
// * The original child order is snapshotted per container on first touch and restored by
//   disposeGuide() (kill-switch / feature disabled). A re-rendered container is a new element,
//   so stale snapshots are dropped.
//
// * Untracked units (expander wrappers, unknown entries) keep their relative position and sort
//   to the end — the same rule as before, but without a settings hash or liveness heuristic.

const SECTIONS_SEL = '[id="guide-renderer"] [id="sections"], ytd-guide-renderer [id="sections"]';
const SECTION_TAG = "ytd-guide-section-renderer";

/** Original child order per touched container (restored on dispose). */
const originalOrder = new Map<HTMLElement, HTMLElement[]>();

/** Records the original child order once per container. */
function snapshot(container: HTMLElement): void {
    if (originalOrder.has(container)) return;
    originalOrder.set(container, Array.from(container.children) as HTMLElement[]);
}

/**
 * Moves `desired` into order with the minimum number of insertions.
 *
 * @param container - The parent element.
 * @param desired   - The target order (must contain the movable units).
 */
function applyOrder(container: HTMLElement, desired: HTMLElement[]): void {
    const current = Array.from(container.children) as HTMLElement[];
    if (current.length === desired.length && current.every((el, i) => el === desired[i])) return;
    snapshot(container);
    let cursor: Element | null = container.firstElementChild;
    for (const unit of desired) {
        if (cursor === unit) {
            cursor = cursor.nextElementSibling;
            continue;
        }
        container.insertBefore(unit, cursor);
    }
}

/**
 * Reorders guide sections (groups) according to `entries.groups.order`.
 *
 * @param g - The guide settings slice.
 */
export function reorderGroups(g: GuideSettings): void {
    const container = document.querySelector<HTMLElement>(SECTIONS_SEL);
    if (!container) return;
    const sections = (Array.from(container.children) as HTMLElement[]).filter(
        (el) => el.tagName.toLowerCase() === SECTION_TAG,
    );
    if (sections.length === 0) return;

    const order = g.entries.groups.order;
    const rank = (section: HTMLElement): number => {
        const groupId = detectGroupId(section);
        if (groupId === null) return Number.MAX_SAFE_INTEGER;
        const idx = order.indexOf(groupId);
        return idx === -1 ? Number.MAX_SAFE_INTEGER : idx;
    };
    const desired = sections
        .map((section, idx) => ({ section, idx, rank: rank(section) }))
        .sort((a, b) => (a.rank !== b.rank ? a.rank - b.rank : a.idx - b.idx))
        .map((entry) => entry.section);
    applyOrder(container, desired);
}

/**
 * Reorders guide entries inside their respective containers according to `entries.order`.
 *
 * @param g - The guide settings slice.
 */
export function reorderEntries(g: GuideSettings): void {
    const containers = new Map<HTMLElement, { unit: HTMLElement; key: string | null; idx: number }[]>();
    let idx = 0;
    for (const el of Array.from(document.querySelectorAll<HTMLElement>("ytd-guide-entry-renderer"))) {
        const container = findReorderContainer(el);
        if (!container) continue;
        const list = containers.get(container) ?? [];
        list.push({ unit: el, key: detectEntryKey(el), idx: idx++ });
        containers.set(container, list);
    }

    const order = g.entries.order;
    for (const [container, tracked] of containers) {
        const unitByKey = new Map<HTMLElement, string | null>();
        for (const { unit, key } of tracked) unitByKey.set(unit, key);

        const units: { unit: HTMLElement; key: string | null; idx: number }[] = [];
        let i = 0;
        for (const child of Array.from(container.children) as HTMLElement[]) {
            const direct = unitByKey.get(child);
            if (direct !== undefined) {
                units.push({ unit: child, key: direct, idx: i++ });
                continue;
            }
            // * Wrapper entries (e.g. ytd-guide-downloads-entry-renderer) expose their key via
            //   the contained entry; everything else is untracked (key null).
            const inner = child.querySelector<HTMLElement>("ytd-guide-entry-renderer");
            units.push({ unit: child, key: inner ? detectEntryKey(inner) : null, idx: i++ });
        }
        if (units.length === 0) continue;

        const rank = (key: string | null): number => {
            if (key === null) return Number.MAX_SAFE_INTEGER;
            const pos = order.indexOf(key);
            return pos === -1 ? Number.MAX_SAFE_INTEGER : pos;
        };
        const desired = units
            .slice()
            .sort((a, b) => (rank(a.key) !== rank(b.key) ? rank(a.key) - rank(b.key) : a.idx - b.idx))
            .map((entry) => entry.unit);
        applyOrder(container, desired);
    }
}

/** Restores every touched container to its original child order (best effort). */
export function restoreOrder(): void {
    for (const [container, units] of originalOrder) {
        if (!container.isConnected) continue;
        for (const unit of units) {
            if (unit.isConnected) container.appendChild(unit);
        }
    }
    originalOrder.clear();
}
