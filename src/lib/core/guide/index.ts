// ─────────────────────────────────────────────────────────────────────────────
// MARK: guide domain — barrel
// ─────────────────────────────────────────────────────────────────────────────
// * The feature registration lives in `core/features/guide.ts` (the docs gate resolves
//   feature ids from that directory). The domain itself is framework-free:
//   resolve → css → dom/reconcile → entries/{keys,selectors}.

export { resolveGuide, type GuidePlan } from "./resolve";
export { guideCss, GUIDE_SCRIM_ATTR } from "./css";
export { reconcileGuide, disposeGuide } from "./dom/reconcile";
export { GUIDE_ENTRY_KEYS, detectEntryKey } from "./entries/keys";
export { entryHideRule, groupHideRule, detectGroupId } from "./entries/selectors";
