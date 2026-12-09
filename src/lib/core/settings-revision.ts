// ─────────────────────────────────────────────────────────────────────────────
// MARK: settings-revision — monotonic token for the next-core CSS cache
// ─────────────────────────────────────────────────────────────────────────────
// * The next core regenerates its stylesheet only when the settings tree changed. Comparing
//   the whole tree via JSON.stringify on every applyNow (each observer/page/live-apply flush)
//   allocates a full serialization just to throw it away when the key matches.
// * A monotonic revision is bumped by the single mutation choke point every store write path
//   already passes through (`observer.setCurrentSettings` → `bumpSettingsRevision`), so the
//   cache key stays exact without serializing the tree.
//
// ! Every path that replaces or mutates settings must pass through setCurrentSettings:
//   setByPath, load, importJson, restoreSnapshot, adoptRemote (direct assignments are not
//   supported). Tests that mutate a context directly bump explicitly.

let revision = 0;

/** Marks the settings tree as changed and returns the new revision. */
export function bumpSettingsRevision(): number {
    return ++revision;
}

/** @returns The current settings revision. */
export function getSettingsRevision(): number {
    return revision;
}
