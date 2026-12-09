import type { FeatureV2 } from "../next/types";
import { guideCss } from "../guide/css";
import { disposeGuide, reconcileGuide } from "../guide/dom/reconcile";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: guide feature — one feature, one domain
// ─────────────────────────────────────────────────────────────────────────────
// * Replaces guide-visibility + guide-styling + guide-entries. The whole guide surface is one
//   domain: one resolver, one CSS emitter, one reconcile pass.
//
// * Scopes: the guide drawer/mini-guide and the masthead (launcher). A content mutation never
//   wakes this feature.

/** Guide sidebar feature (surface, presentation, launcher, entries). */
export const guideFeature: FeatureV2 = {
    id: "guide",
    scopes: ["guide", "masthead"],
    active: (ctx) => ctx.settings.guide.enabled,
    css: (ctx) => guideCss(ctx.settings.guide, ctx.page),
    apply: (_scope, ctx) => reconcileGuide(ctx.settings.guide),
    dispose: disposeGuide,
};
