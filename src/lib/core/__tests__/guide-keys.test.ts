// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { detectEntryKey, isExcludedEntry } from "../guide/entries/keys";

/**
 * Guide entry key detection — title, hostname and parent-section fallbacks.
 *
 * The path-based strategies are exercised indirectly through guide-dom.test.ts; this suite pins
 * the fallback branches (entries without a usable href), hostname mapping and exclusion rules.
 * Synthetic entry elements are enough — no captured fixture is required.
 */

function entry(inner: string, attrs: Record<string, string> = {}): HTMLElement {
    const el = document.createElement("ytd-guide-entry-renderer");
    for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
    el.innerHTML = inner;
    return el;
}

beforeEach(() => {
    document.body.innerHTML = "";
});

describe("detectEntryKey — title fallback", () => {
    it("maps Shorts without an href", () => {
        expect(detectEntryKey(entry('<a class="yt-simple-endpoint" title="Shorts"></a>'))).toBe("shorts");
    });

    it("maps localized movies/shows and live titles", () => {
        expect(detectEntryKey(entry('<a class="yt-simple-endpoint" title="Filme &amp; Shows"></a>'))).toBe(
            "moviesShows",
        );
        expect(detectEntryKey(entry('<a class="yt-simple-endpoint" title="Films &amp; Shows"></a>'))).toBe(
            "moviesShows",
        );
        expect(detectEntryKey(entry('<a class="yt-simple-endpoint" title="Live"></a>'))).toBe("live");
    });

    it("falls back to the entry title when the anchor has none", () => {
        expect(detectEntryKey(entry("<a></a>", { title: "Shorts" }))).toBe("shorts");
    });
});

describe("detectEntryKey — hostname fallback", () => {
    it("maps external YouTube hostnames to entry keys", () => {
        expect(detectEntryKey(entry('<a href="https://studio.youtube.com/channel/UC123"></a>'))).toBe("myVideos");
        expect(detectEntryKey(entry('<a href="https://music.youtube.com/"></a>'))).toBe("ytMusic");
        expect(detectEntryKey(entry('<a href="https://www.youtubekids.com/"></a>'))).toBe("ytKids");
    });
});

describe("detectEntryKey — parent section fallback", () => {
    it("detects myChannel from a /@user link inside the /feed/you section", () => {
        const section = document.createElement("ytd-guide-collapsible-section-entry-renderer");
        section.innerHTML = `
          <div id="header-entry"><a class="yt-simple-endpoint" href="/feed/you"></a></div>
          <ytd-guide-entry-renderer><a class="yt-simple-endpoint" href="/@someuser"></a></ytd-guide-entry-renderer>
        `;
        document.body.appendChild(section);
        const target = section.querySelector<HTMLElement>("ytd-guide-entry-renderer")!;
        expect(detectEntryKey(target)).toBe("myChannel");
    });

    it("does not treat other section members as myChannel", () => {
        const section = document.createElement("ytd-guide-collapsible-section-entry-renderer");
        section.innerHTML = `
          <div id="header-entry"><a class="yt-simple-endpoint" href="/feed/you"></a></div>
          <ytd-guide-entry-renderer><a class="yt-simple-endpoint" href="/feed/history"></a></ytd-guide-entry-renderer>
        `;
        document.body.appendChild(section);
        const target = section.querySelector<HTMLElement>("ytd-guide-entry-renderer")!;
        // * /feed/history is matched by the path strategy before the parent fallback.
        expect(detectEntryKey(target)).toBe("history");
    });
});

describe("detectEntryKey — unknown entries", () => {
    it("returns null for an anchor without href and an unknown title", () => {
        expect(detectEntryKey(entry('<a class="yt-simple-endpoint" title="SomethingElse"></a>'))).toBeNull();
        expect(detectEntryKey(entry('<a class="yt-simple-endpoint"></a>'))).toBeNull();
    });
});

describe("isExcludedEntry", () => {
    it("excludes expander/collapser ids and role=button entries", () => {
        expect(isExcludedEntry(entry("", { id: "expander-item" }))).toBe(true);
        expect(isExcludedEntry(entry("", { id: "collapser-item" }))).toBe(true);
        expect(isExcludedEntry(entry("", { role: "button" }))).toBe(true);
    });

    it("keeps regular entries", () => {
        expect(isExcludedEntry(entry('<a href="/"></a>', { id: "regular" }))).toBe(false);
    });
});
