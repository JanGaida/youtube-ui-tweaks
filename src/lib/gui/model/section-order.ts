// ─────────────────────────────────────────────────────────────────────────────
// MARK: Section order — one source for the guide card, chip and scroll-spy order
// ─────────────────────────────────────────────────────────────────────────────
// * The guide tab renders its group cards in `guide.entries.groups.order` (drag-and-drop),
//   so the chip index and scroll-spy must read the same list. `categories.ts` keeps the
//   section definitions; its order is only the fallback documentation now.

import type { Settings } from "../../core/settings";
import { DEFAULT_GROUP_ORDER } from "../../core/features/guide-groups";

/** Fixed guide sections before the user-ordered group cards. */
const GUIDE_PREFIX_IDS = ["guide-verhalten", "guide-ausgeklappt", "guide-eingeklappt", "guide-group-order"] as const;

/** Fixed guide section after the user-ordered group cards. */
const GUIDE_SUFFIX_IDS = ["guide-showmore"] as const;

/**
 * Returns the guide section ids in rendered card order.
 *
 * @param settings - Live settings (the persisted group order wins; empty means default).
 * @returns Section ids: fixed prefix, one id per group in user order, fixed suffix.
 */
export function guideSectionIds(settings: Settings): string[] {
    const stored = settings.guide.entries.groups.order ?? [];
    const groups = stored.length > 0 ? stored : DEFAULT_GROUP_ORDER;
    return [...GUIDE_PREFIX_IDS, ...groups.map((group) => `guide-group-${group}`), ...GUIDE_SUFFIX_IDS];
}
