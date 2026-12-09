import { describe, it, expect } from "vitest";
import { DEFAULT_SETTINGS } from "../../../core/settings";
import { CATEGORIES } from "../../navigation/categories";
import { CATALOG } from "../catalog";
import { allFieldEntries, allSections, getAtPath } from "../catalog-utils";
import { dimWatchedFeature } from "../../../core/features/dim-watched";
import { previewDelayFeature } from "../../../core/features/preview-delay";
import { autoSyncBadgeFeature } from "../../../core/features/auto-sync-badge";
import { hypeBadgeFeature } from "../../../core/features/hype-badge";
import { streamedFeature } from "../../../core/features/streamed";
import { hideElementsFeature } from "../../../core/features/hide-elements";
import { metaChannelLinkFeature } from "../../../core/features/meta-channel-link";

/**
 * Zone hierarchy contract (design-contracts.md).
 *
 * * Every `video-item` section is a visible zone of the feed card and owns exactly one real
 *   switch: a `zones.*` leaf or the existing `styling.enabled` typography gate.
 * * `zones.*` leaves are section toggles only — never field rows (they carry no options).
 * * Area-gated features must point at a shipped boolean leaf, and the default must be on so
 *   existing installs keep their behavior.
 */

const VIDEO_ITEM_GATES = new Set([
    "zones.thumbnail",
    "zones.badges",
    "styling.enabled",
    "zones.metaRow",
    "zones.stats",
]);

describe("video-item zone hierarchy", () => {
    it("gives every section exactly one zone switch", () => {
        const sections = allSections().filter((entry) => entry.catId === "video-item");
        expect(sections.map((entry) => entry.section.id)).toEqual(CATEGORIES[0].sections.map((s) => s.id));
        for (const { section } of sections) {
            expect(section.toggleKey, section.id).toBeDefined();
            expect(VIDEO_ITEM_GATES.has(section.toggleKey!), `${section.id}: ${section.toggleKey}`).toBe(true);
        }
        const ids = sections.map((entry) => entry.section.toggleKey);
        expect(new Set(ids).size, "a zone switch must not gate two sections").toBe(ids.length);
    });

    it("keeps the five zone gates in the target order", () => {
        expect(CATALOG["video-item"].map((section) => section.id)).toEqual([
            "thumbnail",
            "badges",
            "typography",
            "meta-row",
            "views-date",
        ]);
    });

    it("declares zones as toggles only, never as fields", () => {
        const zoneFields = allFieldEntries().filter((entry) => entry.field.path.startsWith("zones."));
        expect(zoneFields).toEqual([]);
    });

    it("ships every zone gate as a true boolean", () => {
        for (const path of ["zones.thumbnail", "zones.badges", "zones.metaRow", "zones.stats"]) {
            expect(getAtPath(DEFAULT_SETTINGS, path), path).toBe(true);
        }
    });

    it("maps each area-gated feature to a shipped zone leaf", () => {
        const features = [
            dimWatchedFeature,
            previewDelayFeature,
            autoSyncBadgeFeature,
            hypeBadgeFeature,
            streamedFeature,
            hideElementsFeature,
            metaChannelLinkFeature,
        ];
        for (const feature of features) {
            expect(feature.areaKey, feature.id).toBeDefined();
            expect(feature.areaKey!.startsWith("zones."), feature.id).toBe(true);
            expect(getAtPath(DEFAULT_SETTINGS, feature.areaKey!), feature.id).toBe(true);
        }
    });

    it("keeps the badge zone's two mode controls together", () => {
        const fields = CATALOG["video-item"].find((section) => section.id === "badges")!.fields;
        expect(fields.map((field) => field.path)).toEqual(["autoSyncBadge.mode", "hypeBadge.mode"]);
        for (const field of fields) {
            expect(field.kind, field.path).toBe("select");
        }
    });

    it("treats streamed as a behavior-only feature (no settings slice)", () => {
        expect(streamedFeature.settingsPath).toBeUndefined();
    });
});
