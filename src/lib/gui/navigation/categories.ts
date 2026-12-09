// ─────────────────────────────────────────────────────────────────────────────
// MARK: Category definitions — 10 navigable categories (+ About surface)
// ─────────────────────────────────────────────────────────────────────────────
// * Replaces the old TABS definition in App.svelte. Each category maps to a set of
//   flat sections (rendered via Section.svelte) and an i18n label key + icon key.
// * Section ids become the `data-section` anchors for the chip bar and scroll-spy.
// * The old "about" category is now the info surface (status bar), keeping the icon.

/** i18n key prefix for category labels (e.g. "cat.video-item"). */
export type CategoryId =
    | "video-item"
    | "menubar"
    | "guide-sidebar"
    | "feed-chips"
    | "startpage"
    | "history"
    | "ads-promotions"
    | "watch-page"
    | "custom"
    | "system"
    | "about";

/** A flat section within a category (id → i18n label key + scroll-spy anchor). */
export interface SectionDef {
    /** Section id — used as `data-section` anchor + scroll-spy target. */
    id: string;
    /** i18n label key (e.g. "sec.thumbnail"). */
    labelKey: string;
    /** i18n description key (e.g. "sec.thumbnail.desc") — optional, rendered under the title. */
    descKey?: string;
}

/** A top-level navigation category (sidebar entry). */
export interface CategoryDef {
    /** Category id — also the active-state key. */
    id: CategoryId;
    /** i18n label key (e.g. "cat.video-item"). */
    labelKey: string;
    /** Icon key into CAT_ICONS (icons.ts). */
    icon: CategoryId;
    /** Flat sections rendered in the content area when this category is active. */
    sections: SectionDef[];
}

/** All navigable categories in display order. */
export const CATEGORIES: CategoryDef[] = [
    {
        id: "video-item",
        labelKey: "cat.video-item",
        icon: "video-item",
        sections: [
            { id: "thumbnail", labelKey: "sec.thumbnail", descKey: "sec.thumbnail.desc" },
            { id: "badges", labelKey: "sec.badges", descKey: "sec.badges.desc" },
            { id: "typography", labelKey: "sec.typography", descKey: "sec.typography.desc" },
            { id: "meta-row", labelKey: "sec.meta-row", descKey: "sec.meta-row.desc" },
            { id: "views-date", labelKey: "sec.views-date", descKey: "sec.views-date.desc" },
        ],
    },
    {
        id: "menubar",
        labelKey: "cat.menubar",
        icon: "menubar",
        sections: [
            { id: "masthead-left", labelKey: "sec.masthead-left", descKey: "sec.masthead-left.desc" },
            { id: "masthead-search", labelKey: "sec.masthead-search", descKey: "sec.masthead-search.desc" },
            { id: "masthead-right", labelKey: "sec.masthead-right", descKey: "sec.masthead-right.desc" },
            { id: "masthead-buttons", labelKey: "sec.masthead-buttons", descKey: "sec.masthead-buttons.desc" },
            { id: "masthead-styling", labelKey: "sec.masthead-styling", descKey: "sec.masthead-styling.desc" },
        ],
    },
    {
        id: "feed-chips",
        labelKey: "cat.feed-chips",
        icon: "feed-chips",
        sections: [
            { id: "chips-mode", labelKey: "sec.chips-mode", descKey: "sec.chips-mode.desc" },
            {
                id: "chips-home-scroll",
                labelKey: "sec.chips-home-scroll",
                descKey: "sec.chips-home-scroll.desc",
            },
            { id: "chips-uniform", labelKey: "sec.chips-uniform", descKey: "sec.chips-uniform.desc" },
            { id: "chips-home", labelKey: "sec.chips-home", descKey: "sec.chips-home.desc" },
            { id: "chips-watch", labelKey: "sec.chips-watch", descKey: "sec.chips-watch.desc" },
        ],
    },
    {
        id: "startpage",
        labelKey: "cat.startpage",
        icon: "startpage",
        sections: [{ id: "startpage-grid", labelKey: "sec.startpage-grid", descKey: "sec.startpage-grid.desc" }],
    },
    {
        id: "watch-page",
        labelKey: "cat.watch-page",
        icon: "watch-page",
        sections: [{ id: "watch-layout", labelKey: "sec.watch-layout", descKey: "sec.watch-layout.desc" }],
    },
    {
        id: "ads-promotions",
        labelKey: "cat.ads-promotions",
        icon: "ads-promotions",
        sections: [
            { id: "promo-hide", labelKey: "sec.promo-hide", descKey: "sec.promo-hide.desc" },
            { id: "shelves", labelKey: "sec.shelves", descKey: "sec.shelves.desc" },
            { id: "survey", labelKey: "sec.survey", descKey: "sec.survey.desc" },
            { id: "membership", labelKey: "sec.membership", descKey: "sec.membership.desc" },
        ],
    },
    {
        id: "system",
        labelKey: "cat.system",
        icon: "system",
        sections: [
            { id: "tweaks", labelKey: "sec.tweaks", descKey: "sec.tweaks.desc" },
            { id: "panel", labelKey: "sec.panel", descKey: "sec.panel.desc" },
            { id: "logging", labelKey: "sec.logging", descKey: "sec.logging.desc" },
        ],
    },
];

/**
 * Looks up a category definition by id.
 *
 * @param id - The category id.
 * @returns The matching CategoryDef, or undefined if not found.
 */
export function getCategory(id: CategoryId): CategoryDef | undefined {
    return CATEGORIES.find((c) => c.id === id);
}

/**
 * Returns the first category id (the default active category on panel open).
 *
 * @returns The first category id.
 */
export function getDefaultCategoryId(): CategoryId {
    return CATEGORIES[0].id;
}
