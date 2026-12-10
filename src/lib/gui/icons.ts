// ─────────────────────────────────────────────────────────────────────────────
// MARK: GUI icons — SVG paths as strings (Feather-style, B/W via currentColor)
// ─────────────────────────────────────────────────────────────────────────────
// * Rendered in Svelte as a declarative <Icon path={...} /> component (no {@html}
//   due to YouTube's Trusted-Types CSP). 24x24 viewBox, stroke.

/** Stroke-style SVG path strings for the 11 navigation entries (10 categories + About). */
export const CAT_ICONS: Record<string, string> = {
    // * Video-Item — card with text lines (v12)
    "video-item": "M3 3h18v18H3z M7 7h5 M7 11h10 M7 15h10",
    // * Menubar — horizontal bar with menu lines (represents the topbar)
    menubar: "M3 5h18 M3 12h18 M3 19h18",
    // * Guide-Sidebar — left sidebar pane (vertical rectangle on left + menu lines)
    "guide-sidebar": "M3 3h6v18H3z M13 8h8 M13 12h8 M13 16h8",
    // * Feed-Chips — tag (v12)
    "feed-chips": "M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z M7 7h.01",
    // * Startpage — grid of video cards (home feed layout)
    startpage: "M3 3h18v18H3z M9 3v18 M15 3v18 M3 9h18 M3 15h18",
    // * History — clock with counterclockwise arrow (YouTube's watch-history glyph)
    history: "M3 2v6h6 M3.51 15a9 9 0 1 0 2.13-9.36L3 8 M12 8v4l3 2",
    // * Watch-Page — play triangle in a rectangle (watch/playback context)
    "watch-page": "M2 5h20v14H2z M10 9l5 3-5 3z",
    // * Ads & Promotions — block/banner (eye-off-style shield)
    "ads-promotions":
        "M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24 M1 1l22 22",
    // * Custom Features — sliders (user-defined extras)
    custom: "M4 21v-7 M4 10V3 M12 21v-9 M12 8V3 M20 21v-5 M20 12V3 M1 14h6 M9 8h6 M17 16h6",
    // * System — gear/settings
    system: "M12 15a3 3 0 100-6 3 3 0 000 6z M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 11-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 11-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 110-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 112.83-2.83l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 114 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 112.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 110 4h-.09a1.65 1.65 0 00-1.51 1z",
    // * About — info circle
    about: "M12 22c5.523 0 10-4.477 10-10S17.523 2 12 2 2 6.477 2 12s4.477 10 10 10z M12 16v-4 M12 8h.01",
};

/** Stroke-style SVG path strings for subsection icons + iconbar actions (GitHub logo is filled). */
export const SUB_ICONS: Record<string, string> = {
    // * Action icons (iconbar): stroke-style for reset/export/import; GitHub = filled.
    reset: "M3 12a9 9 0 1 0 3-6.7L3 8 M3 3v5h5",
    export: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4 M7 10l5 5 5-5 M12 15V3",
    import: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4 M17 8l-5-5-5 5 M12 3v12",
    // * GitHub logo (filled). Source: user-provided SVG, path extracted.
    github: "M12,2A10,10,0,0,0,8.84,21.5c.5.08.66-.23.66-.5V19.31C6.73,19.91,6.14,18,6.14,18A2.69,2.69,0,0,0,5,16.5c-.91-.62.07-.6.07-.6a2.1,2.1,0,0,1,1.53,1,2.15,2.15,0,0,0,2.91.83,2.16,2.16,0,0,1,.63-1.34C8,16.17,5.62,15.31,5.62,11.5a3.87,3.87,0,0,1,1-2.71,3.58,3.58,0,0,1,.1-2.64s.84-.27,2.75,1a9.63,9.63,0,0,1,5,0c1.91-1.29,2.75-1,2.75-1a3.58,3.58,0,0,1,.1,2.64,3.87,3.87,0,0,1,1,2.71c0,3.82-2.34,4.66-4.57,4.91a2.39,2.39,0,0,1,.69,1.85V21c0,.27.16.59.67.5A10,10,0,0,0,12,2Z",
};

/** Chevron path used by accordion/group toggles. */
export const CHEVRON_PATH = "M9 18l6-6-6-6";

/** External-link arrow (Feather "external-link") for links that open in a new tab. */
export const EXTERNAL_ICON = "M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6 M15 3h6v6 M10 14L21 3";

/** Stroke-style SVG paths for the v12 shell (header, palette, surfaces, status bar). */
export const UI_ICONS: Record<string, string> = {
    search: "M11 19a8 8 0 100-16 8 8 0 000 16z M21 21l-4.35-4.35",
    chevron: CHEVRON_PATH,
    chevronDown: "M6 9l6 6 6-6",
    back: "M15 18l-6-6 6-6",
    // * Material Icons `arrow_back` (filled, 24×24) — the full back arrow for the
    //   data/info surfaces; the chevron above stays the scroll/next-category glyph.
    arrowBack: "M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z",
    close: "M18 6L6 18 M6 6l12 12",
    info: "M12 22c5.523 0 10-4.477 10-10S17.523 2 12 2 2 6.477 2 12s4.477 10 10 10z M12 16v-4 M12 8h.01",
    warning: "M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z M12 9v4 M12 17h.01",
    external: EXTERNAL_ICON,
    export: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4 M7 10l5 5 5-5 M12 15V3",
    import: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4 M17 8l-5-5-5 5 M12 3v12",
    file: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v6h6",
    code: "M16 18l6-6-6-6 M8 6l-6 6 6 6",
    floppy: "M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z M17 21v-8H7v8 M7 3v5h8",
    transfer: "M17 1l4 4-4 4 M3 11V9a4 4 0 0 1 4-4h14 M7 23l-4-4 4-4 M21 13v2a4 4 0 0 1-4 4H3",
    reset: "M3 12a9 9 0 1 0 3-6.7L3 8 M3 3v5h5",
    undo: "M12.5 8c-2.65 0-5.05.99-6.9 2.6L2 7v9h9l-3.62-3.62c1.39-1.16 3.16-1.88 5.12-1.88 3.54 0 6.55 2.31 7.6 5.5l2.37-.78C21.08 11.03 17.15 8 12.5 8z",
    refresh: "M23 4v6h-6 M1 20v-6h6 M20.49 9A9 9 0 0 0 5.64 5.64L1 10 M3.51 15a9 9 0 0 0 14.85 3.36L23 14",
    // * Material Icons `autorenew` (filled, 24×24) — the footer reload glyph; spins once while
    //   the refresh feedback runs. Same filled pattern as `undo` (design-contracts.md).
    autorenew:
        "M12 6v3l4-4-4-4v3c-4.42 0-8 3.58-8 8 0 1.57.46 3.03 1.24 4.26L6.7 14.8c-.45-.83-.7-1.79-.7-2.8 0-3.31 2.69-6 6-6zm6.76 1.74L17.3 9.2c.44.84.7 1.79.7 2.8 0 3.31-2.69 6-6 6v-3l-4 4 4 4v-3c4.42 0 8-3.58 8-8 0-1.57-.46-3.03-1.24-4.26z",
    bolt: "M13 2L3 14h7l-1 8 10-12h-7l1-8z",
    timer: "M12 22a8 8 0 100-16 8 8 0 000 16z M12 6V4 M9 4h6 M12 10v4l2.5 1.5",
    hourglass: "M6 2h12 M6 22h12 M6 2c0 5 6 6 6 10 0-4 6-5 6-10 M6 22c0-5 6-6 6-10 0 4 6 5 6 10",
    check: "M20 6L9 17l-5-5",
};

/**
 * 24x24 stroke glyphs: L-axes + curve shape for the dim-watched step intensity options.
 *
 * * Schematic, not to scale: the curves are exaggerated so `root` and `cbrt` stay
 *   distinguishable at 18 px. The axes subpath (`M4 4V20H20`) is identical in all three.
 */
export const CURVE_ICONS: Record<"linear" | "root" | "cbrt", string> = {
    linear: "M4 4V20H20 M4 20L20 4",
    root: "M4 4V20H20 M4 20C7 11 11 6.5 20 4",
    cbrt: "M4 4V20H20 M4 20C4 8 6 4 20 4",
};

// ─────────────────────────────────────────────────────────────────────────────
// MARK: Material Symbols glyphs (filled, 0 -960 960 960)
// ─────────────────────────────────────────────────────────────────────────────
// * Copied from the checked-in Material Symbols SVGs used by redirect-rules. They are
//   FILLED glyphs on a -960..0 viewBox, so consumers pass `filled` and
//   `viewBox={MATERIAL_ICON_VIEWBOX}` to <Icon />.
export const MATERIAL_ICON_VIEWBOX = "0 -960 960 960";

export const MATERIAL_ICONS: Record<string, string> = {
    // * Changelog group tones
    add: "M440-440H200v-80h240v-240h80v240h240v80H520v240h-80v-240Z",
    // * Stepper decrement cell (design-contracts.md)
    remove: "M200-440v-80h560v80H200Z",
    // * Header panel-size chip — Material Symbols Outlined `fit_screen`
    //   (FILL 0, wght 400, GRAD 0, opsz 24; viewBox 0 -960 960 960).
    fitScreen:
        "M800-600v-120H680v-80h120q33 0 56.5 23.5T880-720v120h-80Zm-720 0v-120q0-33 23.5-56.5T160-800h120v80H160v120H80Zm600 440v-80h120v-120h80v120q0 33-23.5 56.5T800-160H680Zm-520 0q-33 0-56.5-23.5T80-240v-120h80v120h120v80H160Zm80-160v-320h480v320H240Zm80-80h320v-160H320v160Zm0 0v-160 160Z",
    bugReport:
        "M480-200q66 0 113-47t47-113v-160q0-66-47-113t-113-47q-66 0-113 47t-47 113v160q0 66 47 113t113 47Zm-80-120h160v-80H400v80Zm0-160h160v-80H400v80Zm80 40Zm0 320q-65 0-120.5-32T272-240H160v-80h84q-3-20-3.5-40t-.5-40h-80v-80h80q0-20 .5-40t3.5-40h-84v-80h112q14-23 31.5-43t40.5-35l-64-66 56-56 86 86q28-9 57-9t57 9l88-86 56 56-66 66q23 15 41.5 34.5T688-640h112v80h-84q3 20 3.5 40t.5 40h80v80h-80q0 20-.5 40t-3.5 40h84v80H688q-32 56-87.5 88T480-120Z",
    bolt: "m422-232 207-248H469l29-227-185 267h139l-30 208ZM320-80l40-280H160l360-520h80l-40 320h240L400-80h-80Zm151-390Z",
    developerGuide:
        "M200-120q-33 0-56.5-23.5T120-200v-560q0-33 23.5-56.5T200-840h560q33 0 56.5 23.5T840-760v560q0 33-23.5 56.5T760-120H200Zm0-640v560h560v-560h-80v280l-100-60-100 60v-280H200Zm0 560v-560 560Z",
    info: "M440-280h80v-240h-80v240Zm68.5-331.5Q520-623 520-640t-11.5-28.5Q497-680 480-680t-28.5 11.5Q440-657 440-640t11.5 28.5Q463-600 480-600t28.5-11.5ZM480-80q-83 0-156-31.5T197-197q-54-54-85.5-127T80-480q0-83 31.5-156T197-763q54-54 127-85.5T480-880q83 0 156 31.5T763-763q54 54 85.5 127T880-480q0 83-31.5 156T763-197q-54 54-127 85.5T480-80Zm0-80q134 0 227-93t93-227q0-134-93-227t-227-93q-134 0-227 93t-93 227q0 134 93 227t227 93Zm0-320Z",
    // * About details actions
    balance:
        "M80-120v-80h360v-447q-26-9-45-28t-28-45H240l120 280q0 50-41 85t-99 35q-58 0-99-35t-41-85l120-280h-80v-80h247q12-35 43-57.5t70-22.5q39 0 70 22.5t43 57.5h247v80h-80l120 280q0 50-41 85t-99 35q-58 0-99-35t-41-85l120-280H593q-9 26-28 45t-45 28v447h360v80H80Zm585-320h150l-75-174-75 174Zm-520 0h150l-75-174-75 174Zm335-280q17 0 28.5-11.5T520-760q0-17-11.5-28.5T480-800q-17 0-28.5 11.5T440-760q0 17 11.5 28.5T480-720Z",
    contentCopy:
        "M360-240q-33 0-56.5-23.5T280-320v-480q0-33 23.5-56.5T360-880h360q33 0 56.5 23.5T800-800v480q0 33-23.5 56.5T720-240H360Zm0-80h360v-480H360v480ZM200-80q-33 0-56.5-23.5T120-160v-560h80v560h440v80H200Zm160-240v-480 480Z",
    openInNew:
        "M200-120q-33 0-56.5-23.5T120-200v-560q0-33 23.5-56.5T200-840h280v80H200v560h560v-280h80v280q0 33-23.5 56.5T760-120H200Zm188-212-56-56 372-372H560v-80h280v280h-80v-144L388-332Z",
    // * Header autosave glyph — Material Symbols Outlined `save` (FILL 0, wght 400,
    //   opsz 24, viewBox 0 -960 960 960). Source: fonts.gstatic.com short-term release.
    save: "M840-680v480q0 33-23.5 56.5T760-120H200q-33 0-56.5-23.5T120-200v-560q0-33 23.5-56.5T200-840h480l160 160Zm-80 34L646-760H200v560h560v-446ZM565-275q35-35 35-85t-35-85q-35-35-85-35t-85 35q-35 35-35 85t35 85q35 35 85 35t85-35ZM240-560h360v-160H240v160Zm-40-86v446-560 114Z",
    // * Data export format row — Material Symbols Outlined `file_json` (FILL 0, wght 400,
    //   opsz 24, viewBox 0 -960 960 960).
    fileJson:
        "M170-360h76q12 0 21-9t9-21v-210h-48v192h-40v-52h-48v70q0 12 9 21t21 9Zm176 0h76q12 0 21-9t9-21v-79q0-12-9-21t-21-9h-58v-53h40v32h48v-50q0-12-9-21t-21-9h-76q-12 0-21 9t-9 21v79q0 12 9 21t21 9h58v53h-40v-32h-48v50q0 12 9 21t21 9Zm194-45v-150h44v150h-44Zm-18 48h80q12 0 21-9t9-21v-186q0-12-9-21t-21-9h-80q-12 0-21 9t-9 21v186q0 12 9 21t21 9Zm150 0h45v-132l53 132h50v-246h-45v133l-53-133h-50v246ZM100-160q-24 0-42-18t-18-42v-520q0-24 18-42t42-18h760q24.75 0 42.38 18Q920-764 920-740v520q0 24-17.62 42-17.63 18-42.38 18H100Zm0-60h760v-520H100v520Zm0 0v-520 520Z",
    // * Drag-row handle (design-contracts.md)
    dragIndicator:
        "M360-160q-33 0-56.5-23.5T280-240q0-33 23.5-56.5T360-320q33 0 56.5 23.5T440-240q0 33-23.5 56.5T360-160Zm240 0q-33 0-56.5-23.5T520-240q0-33 23.5-56.5T600-320q33 0 56.5 23.5T680-240q0 33-23.5 56.5T600-160ZM360-400q-33 0-56.5-23.5T280-480q0-33 23.5-56.5T360-560q33 0 56.5 23.5T440-480q0 33-23.5 56.5T360-400Zm240 0q-33 0-56.5-23.5T520-480q0-33 23.5-56.5T600-560q33 0 56.5 23.5T680-480q0 33-23.5 56.5T600-400ZM360-640q-33 0-56.5-23.5T280-720q0-33 23.5-56.5T360-800q33 0 56.5 23.5T440-720q0 33-23.5 56.5T360-640Zm240 0q-33 0-56.5-23.5T520-720q0-33 23.5-56.5T600-800q33 0 56.5 23.5T680-720q0 33-23.5 56.5T600-640Z",
};
