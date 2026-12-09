import { store } from "./settings.svelte";
import {
    isSettingsObject,
    loadSettingsResult,
    sanitizeAutosaveDelay,
    SETTINGS_KEY,
    type Settings,
} from "../core/settings";
import { validateSettings } from "../core/registry";
import { applySystemLayers } from "../core/system-layers";
import log, { SCOPES } from "../core/log";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: Autosave — debounced persistence, gate, session snapshot, remote adoption
// ─────────────────────────────────────────────────────────────────────────────
// * The panel writes through the store on every edit (live-applied after 150 ms); this module
//   decides WHEN that working state becomes the persisted state.
// * Phase machine: idle → pending (timer armed) → idle (persisted) | paused (gate blocked).
// * The gate is evaluated when the timer FIRES, never per keystroke — typing an invalid hex
//   value re-arms the timer instead of flashing the paused state.
// * ! The store must never import this module (autosave → store, never the reverse).

/** Persistence phase shown by the header control. */
export type AutosavePhase = "idle" | "pending" | "paused";
/** Why persisting is blocked. */
export type AutosavePauseReason = "invalid" | "write" | "read";

/** Reactive autosave state (Svelte 5 `$state` singleton). */
export const autosave = $state({
    phase: "idle" as AutosavePhase,
    /** Why persisting is blocked (null while not paused). */
    pausedReason: null as AutosavePauseReason | null,
    /** ms epoch of the last successful write (null = none yet this session). */
    lastAppliedAt: null as number | null,
    /** Increments on every re-arm — keys the countdown ring so it restarts. */
    pendingSeq: 0,
    /** Delay of the CURRENT debounce (ms; 0 when nothing is pending). */
    pendingDelayMs: 0,
    /** A remote tab wrote settings while this tab was dirty (hint until the next apply). */
    remoteConflict: false,
    /** ms epoch of the session snapshot — the undo button's "state from opening". */
    snapshotAt: Date.now(),
});

/** Pending debounce timer handle (module scope — one autosave per panel context). */
let timer: ReturnType<typeof setTimeout> | null = null;
let pendingSeqCounter = 0;
/**
 * JSON of the state at panel open (null when the initial read failed).
 *
 * * Reactive: the footer derives the undo affordance from it — a plain module variable would
 *   leave the button hidden after the first capture until the next settings change.
 */
let sessionSnapshot = $state<string | null>(null);
let remoteSyncStarted = false;
let unloadFlushRegistered = false;

/** Clears the pending debounce timer (no phase change). */
function clearTimer(): void {
    if (timer !== null) {
        clearTimeout(timer);
        timer = null;
    }
}

/**
 * The configured debounce, sanitized at read time (junk imports cannot break the timer).
 *
 * * Delegates to the canonical sanitizer so the MIN/MAX/DEFAULT invariant lives in ONE place.
 */
function configuredDelay(): number {
    return sanitizeAutosaveDelay(store.settings.gui.autosaveDelayMs);
}

/** Gate: why persisting is blocked right now (null = allowed). */
function pauseReason(): AutosavePauseReason | null {
    // * ! A failed initial read means the in-memory tree is NOT a trusted baseline: writing it
    //   would overwrite intact storage with defaults.
    if (!store.initialReadOk) return "read";
    if (validateSettings(store.settings).length > 0) return "invalid";
    return null;
}

/** Marks the success state (shared by every path that persisted). */
function applied(): void {
    autosave.phase = "idle";
    autosave.pausedReason = null;
    autosave.pendingDelayMs = 0;
    autosave.remoteConflict = false;
    autosave.lastAppliedAt = Date.now();
}

/** Marks a blocked persistence (the reason drives ring colour + tooltip). */
function paused(reason: AutosavePauseReason): void {
    autosave.phase = "paused";
    autosave.pausedReason = reason;
    autosave.pendingDelayMs = 0;
}

/**
 * Persists now if the gate allows it — paused otherwise. The timer is already gone.
 *
 * @returns True when the state was persisted.
 */
export function commit(): boolean {
    // * Between arm and fire the store can become clean through an immediate path
    //   (kill-switch/anonymize toggle) — a redundant GM write with a stale payload would
    //   otherwise fire and emit a bogus cross-tab event (KOR-2).
    if (!store.dirty) {
        applied();
        return true;
    }
    const reason = pauseReason();
    if (reason !== null) {
        paused(reason);
        log.debug(SCOPES.SETTINGS, "autosave paused", { reason });
        return false;
    }
    if (!store.persist()) {
        paused("write");
        log.warn(SCOPES.SETTINGS, "autosave write failed — state stays dirty");
        return false;
    }
    applied();
    return true;
}

/**
 * Arms (or re-arms) the debounced persist for the current dirty state.
 *
 * ! Call from an effect only inside `untrack()`: this function writes reactive `autosave`
 *   fields, and a tracked caller would take its own writes as dependencies.
 */
export function schedule(): void {
    // * Read the arm flag from the module-local timer, NOT `autosave.phase`: this function
    //   writes that field.
    const wasPending = timer !== null;
    clearTimer();
    if (!store.dirty) {
        autosave.phase = "idle";
        autosave.pausedReason = null;
        autosave.pendingDelayMs = 0;
        return;
    }
    const delay = configuredDelay();
    autosave.phase = "pending";
    autosave.pausedReason = null;
    pendingSeqCounter += 1;
    autosave.pendingSeq = pendingSeqCounter;
    autosave.pendingDelayMs = delay;
    if (!wasPending) log.debug(SCOPES.SETTINGS, "autosave armed", { delay });
    timer = setTimeout(() => {
        timer = null;
        commit();
    }, delay);
}

/**
 * Flushes a pending debounce: persists now (gate-checked) and clears the pending state.
 *
 * @returns True when nothing is left unsaved.
 */
export function flush(): boolean {
    clearTimer();
    if (!store.dirty) {
        // * A clean flush must not leave an idle-but-paused phase behind.
        autosave.phase = "idle";
        autosave.pausedReason = null;
        autosave.pendingDelayMs = 0;
        autosave.remoteConflict = false;
        return true;
    }
    return commit();
}

/**
 * Freezes the current state as the session snapshot ("state at panel open").
 *
 * * A failed initial read has no trustworthy baseline — the snapshot stays null and the undo
 *   affordance stays hidden.
 */
export function captureSessionSnapshot(): void {
    sessionSnapshot = store.initialReadOk ? JSON.stringify(store.settings) : null;
    autosave.snapshotAt = Date.now();
}

/**
 * Recaptures the undo baseline after the first successful storage adoption on a failed-read
 * boot — the recovered stored state replaces the unusable defaults.
 */
function recaptureSessionSnapshotIfMissing(): void {
    if (sessionSnapshot !== null) return;
    sessionSnapshot = store.savedSnapshot;
    autosave.snapshotAt = Date.now();
    log.debug(SCOPES.SETTINGS, "session snapshot recovered from storage");
}

/**
 * Whether the working state still equals the session snapshot.
 *
 * @returns True when there is nothing to undo for this session.
 */
export function isSessionCurrent(): boolean {
    if (sessionSnapshot === null) return true;
    return JSON.stringify(store.settings) === sessionSnapshot;
}

/**
 * Restores the state from panel open (session undo) and persists it.
 *
 * * A no-op when no trusted snapshot exists (failed initial read).
 * * Re-applies the kill-switch + anonymize layers because the whole tree is swapped.
 */
export function restoreSession(): void {
    if (sessionSnapshot === null) return;
    let parsed: unknown;
    try {
        parsed = JSON.parse(sessionSnapshot);
    } catch (e) {
        log.warn(SCOPES.SETTINGS, "session snapshot is not valid JSON — undo skipped", { error: String(e) });
        return;
    }
    if (!isSettingsObject(parsed)) return;
    clearTimer();
    store.restoreSnapshot(parsed as unknown as Settings);
    applySystemLayers(store.settings);
    if (store.dirty) commit();
    else applied();
}

/**
 * Manual refresh: discards the in-memory working state and reloads the persisted settings.
 *
 * * A failed read does NOT reload: the current state stays, autosave pauses with `read`, and
 *   intact storage stays untouched.
 * * The session snapshot is NOT recaptured (only recovered when missing): undo keeps restoring
 *   the state from panel open, even across a refresh.
 */
export function refreshFromStorage(): void {
    clearTimer();
    const read = loadSettingsResult();
    if (!read.ok) {
        log.error(SCOPES.SETTINGS, "refresh aborted — settings read failed; storage left untouched");
        paused("read");
        return;
    }
    if (!store.adoptRemote(read.settings)) {
        paused("read");
        return;
    }
    applySystemLayers(store.settings);
    recaptureSessionSnapshotIfMissing();
    autosave.phase = "idle";
    autosave.pausedReason = null;
    autosave.pendingDelayMs = 0;
    autosave.remoteConflict = false;
    log.debug(SCOPES.SETTINGS, "settings refreshed from storage");
}

/**
 * Handles a settings write from another tab.
 *
 * * Clean local state → adopt the remote value (and re-baseline the session snapshot: nothing
 *   was changed locally, so there is nothing to undo).
 * * Dirty local state → keep local edits and raise the conflict hint; this tab wins on its next
 *   successful write.
 *
 * @param raw - The listener's `newValue` (JSON string or already-parsed object).
 * @returns True when the remote value was adopted.
 */
export function onRemoteSettingsChange(raw: unknown): boolean {
    if (store.dirty) {
        autosave.remoteConflict = true;
        log.debug(SCOPES.SETTINGS, "remote settings write ignored — local tab is dirty");
        return false;
    }
    if (!store.adoptRemote(raw)) return false;
    applySystemLayers(store.settings);
    clearTimer();
    captureSessionSnapshot();
    autosave.phase = "idle";
    autosave.pausedReason = null;
    autosave.pendingDelayMs = 0;
    autosave.remoteConflict = false;
    autosave.lastAppliedAt = Date.now();
    return true;
}

/**
 * Registers the cross-tab settings listener (idempotent, tolerates a missing GM grant).
 */
export function startRemoteSync(): void {
    if (remoteSyncStarted) return;
    remoteSyncStarted = true;
    if (typeof GM_addValueChangeListener !== "function") {
        log.warn(SCOPES.SETTINGS, "remote settings sync unavailable — GM_addValueChangeListener missing");
        return;
    }
    try {
        GM_addValueChangeListener(SETTINGS_KEY, (_name, _oldValue, newValue, remote) => {
            if (!remote) return;
            onRemoteSettingsChange(newValue);
        });
        log.debug(SCOPES.SETTINGS, "remote settings sync started");
    } catch (e) {
        log.warn(SCOPES.SETTINGS, "remote settings sync unavailable — listener registration failed", {
            error: String(e),
        });
    }
}

/**
 * Flushes pending changes on page unload (idempotent).
 *
 * * Flushing is the primary path; the browser prompt is only requested when the gate still
 *   blocks the write (invalid value or failed storage) — then the change would be lost.
 */
export function registerUnloadFlush(): void {
    if (unloadFlushRegistered) return;
    if (typeof window === "undefined") return;
    unloadFlushRegistered = true;
    window.addEventListener("beforeunload", (event) => {
        if (flush()) return;
        event.preventDefault();
        event.returnValue = "";
    });
}
