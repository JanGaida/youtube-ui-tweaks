// ─────────────────────────────────────────────────────────────────────────────
// MARK: Option description sources
// ─────────────────────────────────────────────────────────────────────────────
// * Shared description keys for option sources that are resolved at render time.
//   The palette indexes these strings as search metadata; the segmented control no
//   longer renders them (design-contracts.md).

/** Description key per log level label. */
export const LOG_DESC_KEYS: Record<string, string> = {
    debug: "optdesc.logDebug",
    info: "optdesc.logInfo",
    warn: "optdesc.logWarn",
    error: "optdesc.logError",
    silent: "optdesc.logSilent",
};
