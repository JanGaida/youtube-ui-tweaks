// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { DEFAULT_SETTINGS, type Settings } from "../settings";
import { hideMasthead, restoreMasthead } from "../masthead";

/**
 * Masthead — notification-empty hiding (title detection + SPA gate) and the full restore path.
 *
 * Exercises the parts the fixture-based home-button suite never touches: `document.title`
 * detection, the "re-evaluate only on URL change" gate, listener teardown, and
 * `restoreMasthead()` removing every extension-owned node/attribute.
 *
 * ! masthead.ts keeps module-global state (notifEmptyActive, lastNotifUrl, notifEmptyStyleEl,
 *   lastButtonsHash) — every test calls `restoreMasthead()` before and after to reset it.
 */

const NOTIF_EMPTY_ATTR = "data-yt-tweaks-notif-empty";
const MASTHEAD_ATTR = "data-yt-tweaks-masthead";
const STYLE_ID = "yt-tweaks-notif-empty-style";

const SHELL = `
  <ytd-masthead>
    <div id="container">
      <div id="start"></div>
      <div id="center"></div>
      <div id="end"></div>
    </div>
  </ytd-masthead>
  <ytd-notification-topbar-button-renderer></ytd-notification-topbar-button-renderer>
`;

let settings: Settings;
let addSpy: ReturnType<typeof vi.spyOn>;
let removeSpy: ReturnType<typeof vi.spyOn>;

/** Notification-only settings: both button segments off so no bars interfere. */
function notifOnlySettings(): Settings {
    const s = structuredClone(DEFAULT_SETTINGS);
    s.styling.masthead.rightEnabled = true;
    s.styling.masthead.hideNotification = "empty";
    s.styling.masthead.buttonsEnabled = false;
    s.styling.masthead.leftEnabled = false;
    return s;
}

function bell(): HTMLElement {
    return document.querySelector<HTMLElement>("ytd-notification-topbar-button-renderer")!;
}

function navListenerCalls(spy: ReturnType<typeof vi.spyOn>): unknown[][] {
    return spy.mock.calls.filter(([type]: unknown[]) => type === "yt-navigate-finish" || type === "popstate");
}

beforeEach(() => {
    restoreMasthead();
    document.body.innerHTML = SHELL;
    document.title = "YouTube";
    history.replaceState({}, "", "/");
    settings = notifOnlySettings();
    addSpy = vi.spyOn(window, "addEventListener");
    removeSpy = vi.spyOn(window, "removeEventListener");
});

afterEach(() => {
    restoreMasthead();
    vi.restoreAllMocks();
    document.title = "";
    document.body.innerHTML = "";
    history.replaceState({}, "", "/");
});

describe("hideMasthead — notification empty", () => {
    it("hides the bell without a count and registers both SPA listeners once", () => {
        hideMasthead(settings, "de");

        expect(bell().hasAttribute(NOTIF_EMPTY_ATTR)).toBe(true);
        expect(bell().getAttribute(MASTHEAD_ATTR)).toBe("notification-empty");
        expect(document.getElementById(STYLE_ID)).not.toBeNull();
        expect(navListenerCalls(addSpy)).toHaveLength(2);

        hideMasthead(settings, "de");
        expect(navListenerCalls(addSpy)).toHaveLength(2);
    });

    it("re-shows the bell on the next real URL change when the title has a count", () => {
        hideMasthead(settings, "de");
        expect(bell().hasAttribute(NOTIF_EMPTY_ATTR)).toBe(true);

        document.title = "(2) YouTube";
        history.pushState({}, "", "/watch?v=abc");
        window.dispatchEvent(new Event("popstate"));

        expect(bell().hasAttribute(NOTIF_EMPTY_ATTR)).toBe(false);
    });

    it("ignores a title change alone (same URL path)", () => {
        hideMasthead(settings, "de");
        document.title = "(1) YouTube";
        window.dispatchEvent(new Event("popstate"));
        expect(bell().hasAttribute(NOTIF_EMPTY_ATTR)).toBe(true);
    });

    it("strips the listener and all markers when the segment gate turns off", () => {
        hideMasthead(settings, "de");
        expect(bell().hasAttribute(NOTIF_EMPTY_ATTR)).toBe(true);

        const disabled = structuredClone(settings);
        disabled.styling.masthead.rightEnabled = false;
        hideMasthead(disabled, "de");

        expect(bell().hasAttribute(NOTIF_EMPTY_ATTR)).toBe(false);
        expect(navListenerCalls(removeSpy)).toHaveLength(2);
    });

    it("strips the listener and markers when the mode changes away from empty", () => {
        hideMasthead(settings, "de");
        const always = structuredClone(settings);
        always.styling.masthead.hideNotification = "always";
        hideMasthead(always, "de");

        expect(bell().hasAttribute(NOTIF_EMPTY_ATTR)).toBe(false);
        expect(navListenerCalls(removeSpy)).toHaveLength(2);
    });

    it("keeps showing the bell while the title already has a count", () => {
        document.title = "(3) YouTube";
        hideMasthead(settings, "de");
        expect(bell().hasAttribute(NOTIF_EMPTY_ATTR)).toBe(false);
        expect(document.getElementById(STYLE_ID)).not.toBeNull();
    });
});

describe("restoreMasthead", () => {
    it("removes the style, markers, bars and masthead attributes; is idempotent", () => {
        settings.styling.masthead.buttonsEnabled = true;
        settings.styling.masthead.leftEnabled = true;
        settings.styling.masthead.historyButton = "left";

        hideMasthead(settings, "de");
        expect(document.getElementById(STYLE_ID)).not.toBeNull();
        expect(bell().hasAttribute(NOTIF_EMPTY_ATTR)).toBe(true);
        expect(document.getElementById("yt-tweaks-leftbar")).not.toBeNull();

        restoreMasthead();

        expect(document.getElementById(STYLE_ID)).toBeNull();
        expect(document.querySelector(`[${NOTIF_EMPTY_ATTR}]`)).toBeNull();
        expect(document.getElementById("yt-tweaks-leftbar")).toBeNull();
        expect(document.querySelector(`[${MASTHEAD_ATTR}]`)).toBeNull();

        expect(() => restoreMasthead()).not.toThrow();
    });

    it("removes SPA listeners registered by an active notification gate", () => {
        hideMasthead(settings, "de");
        restoreMasthead();
        expect(navListenerCalls(removeSpy)).toHaveLength(2);
    });
});
