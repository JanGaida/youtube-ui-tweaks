/** Live statistics rendered by the About surface's status card. */
export type StatusSignalId = "tweaks" | "anonymize" | "css" | "observer";

/** Context values that describe the current page/session rather than a state. */
export type StatusContextId = "level" | "locale" | "page";

/** One on/off signal; `on` comes from real runtime state, never from localized text. */
export interface StatusSignal {
    id: StatusSignalId;
    value: string;
    on: boolean;
}

/** One compact context value (log level, locale, page). */
export interface StatusContextItem {
    id: StatusContextId;
    value: string;
}

/** Structured snapshot shown by the About status card. */
export interface DebugStats {
    activeFeatures: string;
    textsShortened: string;
    elementsHidden: string;
    signals: StatusSignal[];
    context: StatusContextItem[];
}
