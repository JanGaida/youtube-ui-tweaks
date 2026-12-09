import type { Settings } from "./settings";
import { applyToggleState } from "./system-toggle";
import { applyAnonymize } from "./anonymize";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: System layers — kill-switch + anonymize re-apply
// ─────────────────────────────────────────────────────────────────────────────
// * Both layers sit OUTSIDE the registry (kill-switch restores everything and owns the
//   stylesheet; anonymize owns its own <style>). Any whole-tree swap (reset, snapshot restore,
//   import, remote adoption) must re-apply them, otherwise the page keeps the old state.

/**
 * Re-applies the kill-switch and anonymize layers from a complete settings object.
 *
 * @param settings - The settings whose `system.*` flags are now in effect.
 */
export function applySystemLayers(settings: Settings): void {
    applyToggleState(settings.system.tweaksEnabled);
    applyAnonymize(settings.system.anonymize);
}
