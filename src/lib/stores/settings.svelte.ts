import {
    DEFAULT_SETTINGS,
    deepMergeSettings,
    isSettingsObject,
    loadSettingsResult,
    migrateLegacySettings,
    migrateStoredPayload,
    sanitizeAutosaveDelay,
    sanitizeUnitFields,
    saveSettings,
    type Settings,
} from "../core/settings";
import log, { setLogLevel, SCOPES } from "../core/log";
import { validateSettings } from "../core/registry";
import {
    applyAllLive,
    scheduleLiveApply,
    flushLiveApply,
    setCurrentSettings,
    restoreAndRunAll,
} from "../core/observer";
import { validation } from "./validation.svelte";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: Settings store (Svelte 5 Runes)
// ─────────────────────────────────────────────────────────────────────────────
// * Single source of truth. The GUI binds reactively, core reads via getter.
//   The `.svelte.ts` file extension is required for runes in non-`.svelte` modules.
// * Persistence is owned by the autosave module (`stores/autosave.svelte.ts`) for automatic
//   writes; this store exposes `persist()` and the explicit whole-tree writers (import/
//   adoptRemote/restoreSnapshot). It must never import the autosave module (no cycle).

/** Reactive settings store (Svelte 5 Runes). Single source of truth for GUI and core. */
class SettingsStore {
    /** Reactive settings state (Svelte 5 `$state`). */
    settings = $state<Settings>(structuredClone(DEFAULT_SETTINGS));

    /**
     * JSON snapshot of the last persisted state — the "before" side of {@link dirty}.
     *
     * * Updated only by successful writes (or by a clean remote adoption), never by plain edits.
     */
    savedSnapshot = $state(JSON.stringify(this.settings));

    /** Serialized working state — one stringify per change, reused by {@link dirty}. */
    settingsJson = $derived(JSON.stringify(this.settings));

    /** Parsed mirror of {@link savedSnapshot} — the "before" side of the change counter. */
    savedSettings = $derived(JSON.parse(this.savedSnapshot) as Settings);

    /**
     * Whether the INITIAL storage read succeeded.
     *
     * ! A failed read serves defaults only as an in-memory shape — persisting them would
     *   overwrite intact storage. Automatic writes (`persist`) refuse while this is false;
     *   an explicit successful import, refresh or remote adoption clears the lock.
     */
    initialReadOk = $state(false);

    /**
     * Loads settings from GM storage into the reactive state and syncs the observer.
     *
     * @returns The loaded settings (falls back to defaults on error).
     */
    load(): Settings {
        const result = loadSettingsResult();
        this.settings = result.settings;
        this.initialReadOk = result.ok;
        this.savedSnapshot = JSON.stringify(this.settings);
        if (!result.ok) {
            log.warn(SCOPES.SETTINGS, "settings loaded without a trusted baseline — autosave disabled", {
                error: result.error,
            });
        }
        setCurrentSettings(this.settings);
        return this.settings;
    }

    /** Whether the working state differs from the last persisted snapshot. */
    get dirty(): boolean {
        return this.settingsJson !== this.savedSnapshot;
    }

    /**
     * Persists the current working state (write + snapshot refresh) — no DOM side effects.
     *
     * @returns True when the GM write succeeded; false when the read lock blocks it or the
     *          write failed (the state stays dirty).
     */
    persist(): boolean {
        if (!this.initialReadOk) {
            log.error(SCOPES.SETTINGS, "settings write refused — initial storage read failed");
            return false;
        }
        return this.write(this.settings);
    }

    /**
     * Flushes pending live-applies, persists, and re-applies immediately.
     *
     * ! Gate parity with the autosave commit: the immediate paths (TM kill-switch, anonymize
     *   toggle) must never persist an invalid tree either. Validation errors already reach
     *   the UI via the validation store, so a refused write stays visible and recoverable.
     */
    save(): boolean {
        flushLiveApply();
        if (validateSettings(this.settings).length > 0) {
            log.warn(SCOPES.SETTINGS, "settings save refused — validation errors present");
            return false;
        }
        const persisted = this.persist();
        setCurrentSettings(this.settings);
        applyAllLive(this.settings);
        return persisted;
    }

    /**
     * Replaces the whole settings object (undo/import snapshot), persists it and performs the
     * same full restore pass as import().
     *
     * ! A plain setByPath loop would leave DOM mutations from now-disabled features behind
     *   (e.g. a hidden badge or removed element).
     *
     * * Unlike import, a snapshot restore does NOT clear the read lock: it writes a state
     *   derived from the (possibly untrusted) in-memory object.
     *
     * @param snapshot - The complete settings object to restore.
     * @returns True when the restored state was persisted.
     */
    restoreSnapshot(snapshot: Settings): boolean {
        const next = structuredClone(snapshot);
        next.gui.autosaveDelayMs = sanitizeAutosaveDelay(next.gui.autosaveDelayMs);
        sanitizeUnitFields(next);
        this.settings = next;
        setLogLevel(next.debug.logLevel);
        setCurrentSettings(next);
        flushLiveApply();
        const persisted = this.persist();
        restoreAndRunAll(next);
        validation.revalidate(next);
        log.info(SCOPES.SETTINGS, "settings snapshot restored", { persisted });
        return persisted;
    }

    /**
     * Sets a value at a dot-path (e.g. "styling.titleFontSize"), syncs the observer, and
     * schedules a debounced live-apply.
     *
     * @param path  - Dot-notation path into the settings object.
     * @param value - The new value.
     */
    setByPath(path: string, value: unknown): void {
        const parts = path.split(".");
        let o: Record<string, unknown> = this.settings as unknown as Record<string, unknown>;
        for (let i = 0; i < parts.length - 1; i++) {
            if (o[parts[i]] === undefined || o[parts[i]] === null) o[parts[i]] = {};
            o = o[parts[i]] as Record<string, unknown>;
        }
        o[parts[parts.length - 1]] = value;
        if (path === "debug.logLevel") setLogLevel(String(value));
        log.debug(SCOPES.SETTINGS, "setByPath", { path });
        setCurrentSettings(this.settings);
        validation.revalidate(this.settings);
        scheduleLiveApply(this.settings, path);
    }

    /**
     * Reads a value at a dot-path.
     *
     * @param path - Dot-notation path into the settings object.
     * @returns The value at the path (or undefined if absent).
     */
    getByPath(path: string): unknown {
        let node: unknown = this.settings;
        for (const key of path.split(".")) {
            if (node == null || typeof node !== "object") return undefined;
            node = (node as Record<string, unknown>)[key];
        }
        return node;
    }

    /**
     * Applies effects immediately (no debounce) for the changed key, with registry-driven
     * restore+rerun for affected features. Used by fast UI controls.
     *
     * @param changedKey - Dot-path of the changed key.
     */
    applyImmediate(changedKey: string): void {
        setCurrentSettings(this.settings);
        // * scheduleLiveApply with the changed key drives the registry's key-based restore+rerun;
        //   for immediate effect we call applyAllLive (CSS) then schedule the restore pass.
        applyAllLive(this.settings);
        scheduleLiveApply(this.settings, changedKey);
    }

    /**
     * Exports the current settings as a pretty-printed JSON string.
     *
     * @returns The settings JSON.
     */
    exportJson(): string {
        return JSON.stringify(this.settings, null, 2);
    }

    /**
     * Imports settings from a JSON string, deep-merging over defaults, and applies.
     *
     * ! Same full restore pass as import(): DOM mutations from now-disabled features are
     *   reverted (flushLiveApply pending keys + restoreAndRunAll wholesale).
     *
     * * An explicit import is the documented recovery path for an unreadable stored value, so a
     *   successful write clears the read lock.
     *
     * @param json - The settings JSON string.
     * @throws {SyntaxError} If the JSON is invalid. Throws for non-object payloads too.
     */
    importJson(json: string): void {
        const parsed = JSON.parse(json);
        if (!isSettingsObject(parsed)) {
            log.error(SCOPES.SETTINGS, "import rejected — payload is not a plain object", {
                kind: Array.isArray(parsed) ? "array" : typeof parsed,
            });
            throw new Error("Invalid settings JSON: not an object");
        }
        // * Deep-merge over defaults (broken/missing keys fall back to defaults).
        // ! Payload migrations run on EVERY entry path (load/import/adopt) — see
        //   migrateStoredPayload. Without this, an old export silently lost migrated keys.
        migrateLegacySettings(parsed);
        migrateStoredPayload(parsed);
        const merged = deepMergeSettings(DEFAULT_SETTINGS, parsed) as Settings;
        merged.gui.autosaveDelayMs = sanitizeAutosaveDelay(merged.gui.autosaveDelayMs);
        sanitizeUnitFields(merged);
        this.settings = merged;
        setLogLevel(merged.debug.logLevel);
        setCurrentSettings(merged);
        flushLiveApply();
        this.write(merged);
        restoreAndRunAll(merged);
        validation.revalidate(merged);
        log.info(SCOPES.SETTINGS, "settings imported", { topLevelKeys: Object.keys(parsed).length });
    }

    /**
     * Adopts a settings object written by another tab (GM value-change listener).
     *
     * * Ends up CLEAN by construction: the value IS the persisted state, so the snapshot is
     *   refreshed together with the assignment (no write-back, no ping-pong). Re-applies the
     *   DOM because the store drives the page, not just the panel.
     *
     * @param raw - The remotely stored settings (JSON string or already-parsed object).
     * @returns True when the value was adopted.
     */
    adoptRemote(raw: unknown): boolean {
        let parsed: unknown = raw;
        try {
            if (typeof raw === "string") parsed = JSON.parse(raw);
        } catch (e) {
            log.warn(SCOPES.SETTINGS, "remote settings ignored — invalid JSON", { error: String(e) });
            return false;
        }
        if (!isSettingsObject(parsed)) {
            log.warn(SCOPES.SETTINGS, "remote settings ignored — unexpected shape", {
                kind: Array.isArray(parsed) ? "array" : typeof parsed,
            });
            return false;
        }
        migrateLegacySettings(parsed);
        migrateStoredPayload(parsed);
        const merged = deepMergeSettings(DEFAULT_SETTINGS, parsed) as Settings;
        merged.gui.autosaveDelayMs = sanitizeAutosaveDelay(merged.gui.autosaveDelayMs);
        sanitizeUnitFields(merged);
        this.settings = merged;
        this.initialReadOk = true;
        this.savedSnapshot = JSON.stringify(this.settings);
        setLogLevel(merged.debug.logLevel);
        setCurrentSettings(merged);
        restoreAndRunAll(merged);
        validation.revalidate(merged);
        log.info(SCOPES.SETTINGS, "settings adopted from remote write");
        return true;
    }

    /**
     * Writes a whole settings tree and refreshes the persisted snapshot.
     *
     * @param next - The complete settings object that is now in effect.
     * @returns True when the GM write succeeded.
     */
    private write(next: Settings): boolean {
        try {
            saveSettings(next);
        } catch {
            // * saveSettings already logged at error level; the state stays dirty and the
            //   caller surfaces a save-failure state instead of crashing.
            return false;
        }
        this.initialReadOk = true;
        this.savedSnapshot = JSON.stringify(next);
        return true;
    }
}

/** Singleton settings store instance, imported across GUI and core. */
export const store = new SettingsStore();
