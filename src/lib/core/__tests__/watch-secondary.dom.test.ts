// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { watchSecondaryFeature } from "../features/watch-secondary";
import type { PageCtx } from "../page";
import { DEFAULT_SETTINGS, type Settings } from "../settings";

/**
 * DOM-pass tests for the `vertical` arrangement.
 *
 * YouTube's own single-column state moves `#related` (chips + recommendations) into `#below`
 * directly before `ytd-comments`, and moves `#chat-container` into `#below` — verified on a
 * live watch page at 900 px, 2026-11-22. CSS cannot reorder across those parents, so the
 * feature reproduces the move and restores it. This suite pins the move, the idempotency and
 * the restore against the real element ids.
 */
const TWO_COLUMN_HTML = `
<ytd-watch-flexy is-two-columns_>
  <div id="columns">
    <div id="primary">
      <div id="primary-inner">
        <div id="player"><div id="player-container"></div></div>
        <div id="below">
          <div id="shopping-timely-shelf"></div>
          <div id="meta-wrapper"><ytd-watch-metadata></ytd-watch-metadata></div>
          <div id="comments-wrapper"><ytd-comments id="comments"></ytd-comments></div>
        </div>
      </div>
    </div>
    <div id="secondary">
      <div id="secondary-inner">
        <div id="panels"></div>
        <div id="chat-container"><div class="chat-frame"></div></div>
        <div id="related">
          <ytd-watch-next-secondary-results-renderer>
            <div id="items">
              <ytd-item-section-renderer>
                <div id="contents"><!--ITEMS--></div>
                <ytd-continuation-item-renderer><div id="button"><button type="button">Show more</button></div></ytd-continuation-item-renderer>
              </ytd-item-section-renderer>
            </div>
          </ytd-watch-next-secondary-results-renderer>
        </div>
      </div>
    </div>
  </div>
</ytd-watch-flexy>
`;

/** Metadata and media share one `#below` box (live single-column structure). */
const SHARED_BOX_HTML = `
<ytd-watch-flexy is-single-column>
  <div id="columns">
    <div id="primary">
      <div id="primary-inner">
        <div id="below">
          <div class="media-box">
            <ytd-watch-metadata></ytd-watch-metadata>
            <div id="related">
              <ytd-watch-next-secondary-results-renderer>
                <div id="items"><ytd-item-section-renderer><div id="contents"></div></ytd-item-section-renderer></div>
              </ytd-watch-next-secondary-results-renderer>
            </div>
            <div id="comments-wrapper"><ytd-comments id="comments"></ytd-comments></div>
          </div>
        </div>
      </div>
    </div>
  </div>
</ytd-watch-flexy>
`;

/** Metadata directly in `#primary-inner`; comments in `#below`, recommendations in `#secondary`. */
const METADATA_OUTSIDE_HTML = `
<ytd-watch-flexy is-two-columns_>
  <div id="columns">
    <div id="primary">
      <div id="primary-inner">
        <div id="player"></div>
        <ytd-watch-metadata></ytd-watch-metadata>
        <div id="below"><div id="comments-wrapper"><ytd-comments id="comments"></ytd-comments></div></div>
      </div>
    </div>
    <div id="secondary">
      <div id="secondary-inner">
        <div id="related">
          <ytd-watch-next-secondary-results-renderer>
            <div id="items"><ytd-item-section-renderer><div id="contents"></div></ytd-item-section-renderer></div>
          </ytd-watch-next-secondary-results-renderer>
        </div>
      </div>
    </div>
  </div>
</ytd-watch-flexy>
`;

/** Two-column page with a visible playlist panel inside the secondary column. */
const PLAYLIST_TWO_COLUMN_HTML = TWO_COLUMN_HTML.replace(
    '<div id="related">',
    '<ytd-playlist-panel-renderer id="playlist"><div class="playlist-content"></div></ytd-playlist-panel-renderer>' +
        '\n        <div id="related">',
);

/** Metadata outside `#below` with a playlist panel inside the secondary column. */
const PLAYLIST_METADATA_OUTSIDE_HTML = METADATA_OUTSIDE_HTML.replace(
    '<div id="related">',
    '<ytd-playlist-panel-renderer id="playlist"><div class="playlist-content"></div></ytd-playlist-panel-renderer>' +
        '\n        <div id="related">',
);

/**
 * YouTube's newer split-scroll/fixed-panel state (observed 2026-11-22): the renderer carries
 * the new attributes, the comments section is hidden, `#secondary` has the split-scroll
 * spacer, and the comments/description engagement panels are expanded.
 */
const MODERN_TWO_COLUMN_HTML = `
<ytd-watch-flexy is-two-columns_ split-scroll using-fixed-panel fixed-default-panels show-fixed-side-menu>
  <div id="columns">
    <div id="primary">
      <div id="primary-inner">
        <div id="player"><div id="player-container"></div></div>
        <div id="below">
          <div id="shopping-timely-shelf"></div>
          <div id="meta-wrapper"><ytd-watch-metadata></ytd-watch-metadata></div>
          <div id="comments-wrapper"><ytd-comments id="comments" hidden></ytd-comments></div>
        </div>
      </div>
    </div>
    <div id="secondary">
      <div id="secondary-split-scroll-spacer"></div>
      <div id="secondary-inner">
        <div id="panels"></div>
        <div id="chat-container"></div>
        <div id="related">
          <ytd-watch-next-secondary-results-renderer>
            <div id="items"><ytd-item-section-renderer><div id="contents"></div></ytd-item-section-renderer></div>
          </ytd-watch-next-secondary-results-renderer>
        </div>
      </div>
    </div>
  </div>
</ytd-watch-flexy>
<ytd-engagement-panel-section-list-renderer
  target-id="engagement-panel-comments-section"
  visibility="ENGAGEMENT_PANEL_VISIBILITY_EXPANDED"></ytd-engagement-panel-section-list-renderer>
<ytd-engagement-panel-section-list-renderer
  target-id="engagement-panel-structured-description"
  visibility="ENGAGEMENT_PANEL_VISIBILITY_HIDDEN"></ytd-engagement-panel-section-list-renderer>
`;

/**
 * Builds a page context for the watch page with the requested arrangement mode.
 *
 * @param layoutMode - The watchSecondary.layoutMode value.
 * @returns A PageCtx with defaults otherwise.
 */
function ctxFor(
    layoutMode: Settings["watchSecondary"]["layoutMode"],
    overrides: Partial<Settings["watchSecondary"]> = {},
): PageCtx {
    return {
        page: "watch",
        locale: "de",
        settings: {
            ...DEFAULT_SETTINGS,
            watchSecondary: { ...DEFAULT_SETTINGS.watchSecondary, layoutMode, ...overrides },
        },
    };
}

/**
 * Mounts the fixture markup as the document body.
 *
 * @param html - The markup to install.
 */
function mount(html = TWO_COLUMN_HTML): void {
    document.body.innerHTML = html;
}

/**
 * Mounts the two-column fixture with a given number of recommendation slots.
 *
 * @param itemCount - Number of item divs inside `#contents`.
 * @param layoutMode - Arrangement mode for the context.
 * @param overrides - Extra watchSecondary overrides.
 */
function mountWithItems(
    itemCount: number,
    layoutMode: Settings["watchSecondary"]["layoutMode"] = "vertical",
    overrides: Partial<Settings["watchSecondary"]> = {},
): PageCtx {
    const items = '<div class="item"></div>'.repeat(itemCount);
    mount(TWO_COLUMN_HTML.replace("<!--ITEMS-->", items));
    return {
        page: "watch",
        locale: "de",
        settings: {
            ...DEFAULT_SETTINGS,
            watchSecondary: { ...DEFAULT_SETTINGS.watchSecondary, layoutMode, ...overrides },
        },
    };
}

/**
 * Reads the recommendation section of the mounted fixture.
 *
 * @returns The section, its contents container and the injected button.
 */
function limitDom(): {
    renderer: HTMLElement;
    section: HTMLElement;
    contents: HTMLElement;
    button: HTMLButtonElement | null;
} {
    const renderer = document.querySelector<HTMLElement>("ytd-watch-next-secondary-results-renderer")!;
    const section = renderer.querySelector<HTMLElement>("ytd-item-section-renderer")!;
    const contents = section.querySelector<HTMLElement>("#contents")!;
    const button = section.querySelector<HTMLButtonElement>("button[data-yt-tweaks-secondary-more]");
    return { renderer, section, contents, button };
}

/**
 * Builds a fresh recommendation item section with a native continuation.
 *
 * @param itemCount - Number of item divs inside `#contents`.
 * @returns The new section (not yet attached).
 */
function freshSection(itemCount: number): HTMLElement {
    const fresh = document.createElement("ytd-item-section-renderer");
    fresh.innerHTML =
        '<div id="contents">' +
        '<div class="item"></div>'.repeat(itemCount) +
        "</div>" +
        '<ytd-continuation-item-renderer><div id="button"><button type="button">Show more</button></div></ytd-continuation-item-renderer>';
    return fresh;
}

describe("watch-secondary vertical DOM pass", () => {
    afterEach(() => {
        watchSecondaryFeature.pages.watch?.restore?.();
        document.body.innerHTML = "";
    });

    it("moves the recommendations before the comments and restores them", () => {
        mount();
        watchSecondaryFeature.pages.watch?.run?.(ctxFor("vertical"));

        const related = document.querySelector("#related")!;
        const comments = document.querySelector("ytd-comments")!;
        expect(related.nextElementSibling).toBe(comments);
        expect(related.closest("#secondary")).toBeNull();
        expect(document.querySelector("#chat-container")?.parentElement?.id).toBe("below");

        watchSecondaryFeature.pages.watch?.restore?.();

        expect(document.querySelector("#secondary-inner > #related")).not.toBeNull();
        expect(document.querySelector("#secondary-inner > #chat-container")).not.toBeNull();
        expect(document.querySelector("#secondary-inner")?.lastElementChild).toBe(related);
    });

    it("is idempotent across repeated runs", () => {
        mount();
        const run = watchSecondaryFeature.pages.watch?.run;
        run?.(ctxFor("vertical"));
        const related = document.querySelector("#related")!;
        const parentAfterFirst = related.parentElement;
        run?.(ctxFor("vertical"));

        expect(related.parentElement).toBe(parentAfterFirst);
        expect(document.querySelectorAll("#related")).toHaveLength(1);
    });

    it("moves a visible playlist beside the metadata and restores it", () => {
        mount(PLAYLIST_TWO_COLUMN_HTML);
        watchSecondaryFeature.pages.watch?.run?.(ctxFor("vertical"));

        const below = document.querySelector("#below")!;
        const metaWrapper = document.querySelector("#meta-wrapper")!;
        const playlist = document.querySelector("#playlist")!;
        const comments = document.querySelector("ytd-comments#comments")!;
        expect(playlist.parentElement).toBe(below);
        expect(playlist.previousElementSibling).toBe(metaWrapper);
        expect(document.querySelector("#related")?.nextElementSibling).toBe(comments);
        expect(below.getAttribute("data-yt-tweaks-secondary-split")).toBe("");
        expect(metaWrapper.getAttribute("data-yt-tweaks-secondary-split-meta")).toBe("");
        expect(playlist.getAttribute("data-yt-tweaks-secondary-split-playlist")).toBe("");
        expect(document.querySelector("#secondary-inner #playlist")).toBeNull();

        watchSecondaryFeature.pages.watch?.restore?.();

        const restored = document.querySelector("#secondary-inner #playlist")!;
        expect(restored.nextElementSibling).toBe(document.querySelector("#related"));
        for (const attr of [
            "data-yt-tweaks-secondary-split",
            "data-yt-tweaks-secondary-split-meta",
            "data-yt-tweaks-secondary-split-playlist",
        ]) {
            expect(document.querySelector(`[${attr}]`)).toBeNull();
        }
    });

    it("is idempotent for the playlist split", () => {
        mount(PLAYLIST_TWO_COLUMN_HTML);
        const run = watchSecondaryFeature.pages.watch?.run;
        run?.(ctxFor("vertical"));
        const playlist = document.querySelector("#playlist")!;
        const parentAfterFirst = playlist.parentElement;

        run?.(ctxFor("vertical"));

        expect(playlist.parentElement).toBe(parentAfterFirst);
        expect(document.querySelectorAll("[data-yt-tweaks-secondary-split]")).toHaveLength(1);
        expect(document.querySelectorAll("[data-yt-tweaks-secondary-split-playlist]")).toHaveLength(1);
    });

    it("ignores a hidden or empty playlist and emits no split", () => {
        mount(PLAYLIST_TWO_COLUMN_HTML);
        document.querySelector("#playlist")!.setAttribute("hidden", "");

        watchSecondaryFeature.pages.watch?.run?.(ctxFor("vertical"));

        expect(document.querySelector("#secondary-inner #playlist")).not.toBeNull();
        expect(document.querySelector("[data-yt-tweaks-secondary-split]")).toBeNull();
    });

    it("emits no split without a playlist", () => {
        mount();
        watchSecondaryFeature.pages.watch?.run?.(ctxFor("vertical"));

        expect(document.querySelector("[data-yt-tweaks-secondary-split]")).toBeNull();
    });

    it("splits on #primary-inner when the metadata sits outside #below", () => {
        mount(PLAYLIST_METADATA_OUTSIDE_HTML);
        watchSecondaryFeature.pages.watch?.run?.(ctxFor("vertical"));

        const primaryInner = document.querySelector("#primary-inner")!;
        const metadata = document.querySelector("ytd-watch-metadata")!;
        const playlist = document.querySelector("#playlist")!;
        expect(playlist.parentElement).toBe(primaryInner);
        expect(playlist.previousElementSibling).toBe(metadata);
        expect(primaryInner.getAttribute("data-yt-tweaks-secondary-split")).toBe("");
        expect(metadata.getAttribute("data-yt-tweaks-secondary-split-meta")).toBe("");
        expect(playlist.getAttribute("data-yt-tweaks-secondary-split-playlist")).toBe("");
        expect(document.querySelector("#below")?.parentElement).toBe(primaryInner);

        watchSecondaryFeature.pages.watch?.restore?.();
        expect(document.querySelector("#secondary-inner #playlist")).not.toBeNull();
        expect(document.querySelector("[data-yt-tweaks-secondary-split]")).toBeNull();
    });

    it("clears a stale split marker in the single-column state", () => {
        mount(PLAYLIST_TWO_COLUMN_HTML);
        const flexy = document.querySelector("ytd-watch-flexy")!;
        expect(flexy.hasAttribute("is-single-column")).toBe(false);
        watchSecondaryFeature.pages.watch?.run?.(ctxFor("vertical"));
        expect(document.querySelector("[data-yt-tweaks-secondary-split]")).not.toBeNull();

        flexy.setAttribute("is-single-column", "");
        watchSecondaryFeature.pages.watch?.run?.(ctxFor("vertical"));

        expect(document.querySelector("[data-yt-tweaks-secondary-split]")).toBeNull();
    });

    it("does not move anything in dynamic or horizontal", () => {
        mount();
        watchSecondaryFeature.pages.watch?.run?.(ctxFor("dynamic"));
        expect(document.querySelector("#secondary-inner > #related")).not.toBeNull();

        watchSecondaryFeature.pages.watch?.run?.(ctxFor("horizontal"));
        expect(document.querySelector("#secondary-inner > #related")).not.toBeNull();
    });

    it("does nothing when the feature is disabled", () => {
        mount();
        const ctx = ctxFor("vertical");
        ctx.settings.watchSecondary.enabled = false;
        watchSecondaryFeature.pages.watch?.run?.(ctx);
        expect(document.querySelector("#secondary-inner > #related")).not.toBeNull();
    });

    it("leaves YouTube's own single-column composition alone", () => {
        mount(TWO_COLUMN_HTML.replace("is-two-columns_", "is-single-column"));
        watchSecondaryFeature.pages.watch?.run?.(ctxFor("vertical"));
        expect(document.querySelector("#secondary-inner > #related")).not.toBeNull();
    });

    it("switches the recommendation container to YouTube's grid view", () => {
        mount();
        const renderer = document.querySelector("ytd-watch-next-secondary-results-renderer")!;
        const section = renderer.querySelector("ytd-item-section-renderer")!;
        renderer.setAttribute("lockup-container-type", "3");
        section.setAttribute("lockup-container-type", "6");

        watchSecondaryFeature.pages.watch?.run?.(ctxFor("vertical"));

        expect(renderer.getAttribute("is-grid-view-enabled")).toBe("");
        expect(renderer.getAttribute("lockup-container-type")).toBe("2");
        expect(section.getAttribute("is-grid-view-enabled")).toBe("");
        expect(section.getAttribute("lockup-container-type")).toBe("2");

        watchSecondaryFeature.pages.watch?.restore?.();

        expect(renderer.hasAttribute("is-grid-view-enabled")).toBe(false);
        expect(renderer.getAttribute("lockup-container-type")).toBe("3");
        expect(section.hasAttribute("is-grid-view-enabled")).toBe(false);
        expect(section.getAttribute("lockup-container-type")).toBe("6");
    });

    it("does not touch the grid attributes in dynamic or horizontal", () => {
        mount();
        const renderer = document.querySelector("ytd-watch-next-secondary-results-renderer")!;
        renderer.setAttribute("lockup-container-type", "3");

        watchSecondaryFeature.pages.watch?.run?.(ctxFor("dynamic"));
        expect(renderer.hasAttribute("is-grid-view-enabled")).toBe(false);
        expect(renderer.getAttribute("lockup-container-type")).toBe("3");

        watchSecondaryFeature.pages.watch?.run?.(ctxFor("horizontal"));
        expect(renderer.hasAttribute("is-grid-view-enabled")).toBe(false);
    });

    it("does not restore into the hidden column while single-column", () => {
        mount();
        watchSecondaryFeature.pages.watch?.run?.(ctxFor("vertical"));
        const related = document.querySelector("#related")!;

        // * YouTube shrank the window: it flips the attribute and owns the composition again.
        const flexy = document.querySelector("ytd-watch-flexy")!;
        flexy.removeAttribute("is-two-columns_");
        flexy.setAttribute("is-single-column", "");

        watchSecondaryFeature.pages.watch?.restore?.();
        expect(related.closest("#secondary")).toBeNull();
    });
});

describe("watch-secondary horizontal modern layout", () => {
    afterEach(() => {
        watchSecondaryFeature.pages.watch?.restore?.();
        document.body.innerHTML = "";
    });

    /** Resolves the modern watch renderer with both element and property access. */
    function modernFlexy(): { el: HTMLElement; props: Record<string, unknown> } {
        const el = document.querySelector<HTMLElement>("ytd-watch-flexy")!;
        return { el, props: el as unknown as Record<string, unknown> };
    }

    it("clears the split-scroll state, unhides comments and keeps related in the column", () => {
        mount(MODERN_TWO_COLUMN_HTML);
        const { el, props } = modernFlexy();
        props.splitScroll = true;
        props.fixedDefaultPanels = true;
        props.fixedPanelWatchNext = true;
        props.sideRailDismissiblePanels = true;
        props.fixedSideMenu = { open: true };

        vi.useFakeTimers();
        try {
            const resized = vi.fn();
            window.addEventListener("resize", resized);
            watchSecondaryFeature.pages.watch?.run?.(ctxFor("horizontal"));
            vi.advanceTimersByTime(60);
            window.removeEventListener("resize", resized);

            expect(resized).toHaveBeenCalled();
        } finally {
            vi.useRealTimers();
        }

        const related = document.querySelector("#related")!;
        const comments = document.querySelector<HTMLElement>("ytd-comments#comments")!;
        const commentsPanel = document.querySelector<HTMLElement>(
            'ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-comments-section"]',
        )!;

        expect(el.getAttribute("data-yt-tweaks-secondary")).toBe("horizontal");
        for (const name of ["split-scroll", "using-fixed-panel", "fixed-default-panels", "show-fixed-side-menu"]) {
            expect(el.hasAttribute(name)).toBe(false);
        }
        expect(props.splitScroll).toBe(false);
        expect(props.fixedDefaultPanels).toBe(false);
        expect(props.fixedPanelWatchNext).toBe(false);
        expect(props.sideRailDismissiblePanels).toBe(false);
        expect(props.fixedSideMenu).toBeNull();
        expect(comments.hidden).toBe(false);
        expect(commentsPanel.getAttribute("visibility")).toBe("ENGAGEMENT_PANEL_VISIBILITY_HIDDEN");
        expect(related.parentElement?.id).toBe("secondary-inner");
        expect(document.querySelector("#secondary-split-scroll-spacer")).not.toBeNull();

        watchSecondaryFeature.pages.watch?.restore?.();

        expect(el.hasAttribute("data-yt-tweaks-secondary")).toBe(false);
        expect(el.hasAttribute("split-scroll")).toBe(true);
        expect(el.hasAttribute("using-fixed-panel")).toBe(true);
        expect(el.hasAttribute("fixed-default-panels")).toBe(true);
        expect(el.hasAttribute("show-fixed-side-menu")).toBe(true);
        expect(props.splitScroll).toBe(true);
        expect(props.fixedDefaultPanels).toBe(true);
        expect(props.fixedPanelWatchNext).toBe(true);
        expect(props.sideRailDismissiblePanels).toBe(true);
        expect(props.fixedSideMenu).toEqual({ open: true });
        expect(comments.hidden).toBe(true);
        expect(commentsPanel.getAttribute("visibility")).toBe("ENGAGEMENT_PANEL_VISIBILITY_EXPANDED");
    });

    it("pulls #related back into #secondary-inner and restores its position", () => {
        mount(MODERN_TWO_COLUMN_HTML);
        const related = document.querySelector("#related")!;
        const comments = document.querySelector("ytd-comments#comments")!;
        const commentsWrapper = comments.parentElement!;
        const below = document.querySelector("#below")!;
        below.insertBefore(related, commentsWrapper);

        watchSecondaryFeature.pages.watch?.run?.(ctxFor("horizontal"));
        expect(related.parentElement?.id).toBe("secondary-inner");
        expect(document.querySelector("#secondary-inner")?.lastElementChild).toBe(related);

        watchSecondaryFeature.pages.watch?.restore?.();

        expect(related.parentElement?.id).toBe("below");
        expect(related.nextElementSibling).toBe(commentsWrapper);
    });

    it("leaves YouTube's single-column composition and state untouched", () => {
        mount(MODERN_TWO_COLUMN_HTML.replace("is-two-columns_", "is-single-column"));
        const { el, props } = modernFlexy();
        props.splitScroll = true;

        watchSecondaryFeature.pages.watch?.run?.(ctxFor("horizontal"));

        expect(el.hasAttribute("data-yt-tweaks-secondary")).toBe(false);
        expect(el.hasAttribute("split-scroll")).toBe(true);
        expect(props.splitScroll).toBe(true);
        expect(document.querySelector<HTMLElement>("ytd-comments#comments")?.hidden).toBe(true);
    });

    it("is idempotent across repeated runs", () => {
        mount(MODERN_TWO_COLUMN_HTML);
        watchSecondaryFeature.pages.watch?.run?.(ctxFor("horizontal"));
        const related = document.querySelector("#related")!;
        watchSecondaryFeature.pages.watch?.run?.(ctxFor("horizontal"));

        expect(document.querySelectorAll("#related")).toHaveLength(1);
        expect(related.parentElement?.id).toBe("secondary-inner");
        expect(document.querySelector("ytd-watch-flexy")?.getAttribute("data-yt-tweaks-secondary")).toBe("horizontal");
    });
});

describe("watch-secondary tab view", () => {
    afterEach(() => {
        watchSecondaryFeature.pages.watch?.restore?.();
        document.body.innerHTML = "";
        history.replaceState({}, "", "/");
    });

    /** Resolves the injected tab host. */
    function tabsHost(): HTMLElement | null {
        return document.querySelector<HTMLElement>("[data-yt-tweaks-watch-tabs]");
    }

    /** Resolves a pane of the tab host. */
    function tabPane(key: string): HTMLElement | null {
        return tabsHost()?.querySelector<HTMLElement>(`[data-yt-tweaks-tab="${key}"]`) ?? null;
    }

    /** Resolves an edge rail button. */
    function tabRail(direction: "prev" | "next"): HTMLButtonElement | null {
        return tabsHost()?.querySelector<HTMLButtonElement>(`[data-yt-tweaks-tab-dir="${direction}"]`) ?? null;
    }

    it("builds the host, moves comments + recommendations, and starts on comments", () => {
        mount();
        watchSecondaryFeature.pages.watch?.run?.(ctxFor("tabs"));

        const host = tabsHost();
        expect(host).not.toBeNull();
        expect(document.querySelectorAll("[data-yt-tweaks-watch-tabs]")).toHaveLength(1);
        expect(host?.parentElement?.id).toBe("below");
        const metadata = document.querySelector("ytd-watch-metadata")!;
        expect(metadata.compareDocumentPosition(host!) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
            Node.DOCUMENT_POSITION_FOLLOWING,
        );
        expect(tabPane("comments")?.querySelector("ytd-comments#comments")).not.toBeNull();
        expect(tabPane("recommendations")?.querySelector("#related")).not.toBeNull();
        expect(document.querySelector("#secondary-inner > #related")).toBeNull();
        expect(host?.getAttribute("data-active-tab")).toBe("comments");
        expect(host?.style.getPropertyValue("--yt-tweaks-tabs-index")).toBe("0");
        expect(tabRail("prev")?.hidden).toBe(true);
        expect(tabRail("next")?.hidden).toBe(false);
    });

    it("mounts after metadata when metadata and media share one #below box", () => {
        mount(SHARED_BOX_HTML);
        watchSecondaryFeature.pages.watch?.run?.(ctxFor("tabs"));

        const host = tabsHost();
        const metadata = document.querySelector("ytd-watch-metadata")!;
        expect(host).not.toBeNull();
        expect(host?.parentElement?.className).toBe("media-box");
        expect(metadata.compareDocumentPosition(host!) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
            Node.DOCUMENT_POSITION_FOLLOWING,
        );
        expect(tabPane("comments")?.querySelector("ytd-comments#comments")).not.toBeNull();
        expect(tabPane("recommendations")?.querySelector("#related")).not.toBeNull();
    });

    it("mounts before #below when metadata is a direct #primary-inner child", () => {
        mount(METADATA_OUTSIDE_HTML);
        watchSecondaryFeature.pages.watch?.run?.(ctxFor("tabs"));

        const host = tabsHost()!;
        const below = document.querySelector("#below")!;
        const metadata = document.querySelector("ytd-watch-metadata")!;
        expect(host.parentElement?.id).toBe("primary-inner");
        expect(host.nextElementSibling).toBe(below);
        expect(metadata.compareDocumentPosition(host) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
            Node.DOCUMENT_POSITION_FOLLOWING,
        );
    });

    it("mounts only in the active watch tree, not in a cached hidden one", () => {
        const cached = `<ytd-watch-flexy hidden><div id="columns"><div id="primary"><div id="primary-inner"></div></div></div></ytd-watch-flexy>`;
        mount(cached + TWO_COLUMN_HTML);
        watchSecondaryFeature.pages.watch?.run?.(ctxFor("tabs"));

        const flexies = document.querySelectorAll("ytd-watch-flexy");
        const active = flexies[flexies.length - 1];
        expect(tabsHost()?.closest("ytd-watch-flexy")).toBe(active);
        expect(flexies[0].querySelector("[data-yt-tweaks-watch-tabs]")).toBeNull();
        expect(document.querySelectorAll("[data-yt-tweaks-watch-tabs]")).toHaveLength(1);
    });

    it("does not promise a rail when only comments are available", () => {
        mount(TWO_COLUMN_HTML);
        document.querySelector("#related")?.remove();
        watchSecondaryFeature.pages.watch?.run?.(ctxFor("tabs"));

        expect(tabPane("comments")).not.toBeNull();
        expect(tabPane("recommendations")).toBeNull();
        expect(tabsHost()?.style.getPropertyValue("--yt-tweaks-tabs-count")).toBe("1");
        expect(tabRail("prev")?.hidden).toBe(true);
        expect(tabRail("next")?.hidden).toBe(true);
    });

    it("switches via the host edge strip when the rail is unavailable", () => {
        mount();
        watchSecondaryFeature.pages.watch?.run?.(ctxFor("tabs"));
        const host = tabsHost()!;
        host.getBoundingClientRect = () =>
            ({ left: 0, top: 0, width: 1000, height: 600, right: 1000, bottom: 600, x: 0, y: 0 }) as unknown as DOMRect;

        host.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 990 }));
        expect(host.getAttribute("data-active-tab")).toBe("recommendations");

        host.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 10 }));
        expect(host.getAttribute("data-active-tab")).toBe("comments");
    });

    it("switches with the rails, moving only the reachable pane", () => {
        mount();
        watchSecondaryFeature.pages.watch?.run?.(ctxFor("tabs"));

        tabRail("next")!.click();
        const host = tabsHost()!;
        expect(host.getAttribute("data-active-tab")).toBe("recommendations");
        expect(host.style.getPropertyValue("--yt-tweaks-tabs-index")).toBe("1");
        expect(tabPane("comments")?.hasAttribute("inert")).toBe(true);
        expect(tabPane("comments")?.getAttribute("aria-hidden")).toBe("true");
        expect(tabPane("recommendations")?.hasAttribute("inert")).toBe(false);
        expect(tabRail("prev")?.hidden).toBe(false);
        expect(tabRail("next")?.hidden).toBe(true);

        tabRail("prev")!.click();
        expect(host.getAttribute("data-active-tab")).toBe("comments");
        expect(tabPane("comments")?.hasAttribute("inert")).toBe(false);
    });

    it("keeps live chat above the host by default", () => {
        mount();
        watchSecondaryFeature.pages.watch?.run?.(ctxFor("tabs"));

        const host = tabsHost()!;
        const extras = document.querySelector<HTMLElement>("[data-yt-tweaks-watch-extras]")!;
        expect(extras).not.toBeNull();
        expect(extras.nextElementSibling).toBe(host);
        expect(extras.querySelector("#chat-container")).not.toBeNull();
        expect(tabPane("extras")).toBeNull();
    });

    it("bundles chat into one extras tab when requested", () => {
        mount();
        watchSecondaryFeature.pages.watch?.run?.(ctxFor("tabs", { extrasMode: "tab" }));

        expect(document.querySelector("[data-yt-tweaks-watch-extras]")).toBeNull();
        expect(tabPane("extras")?.querySelector("#chat-container")).not.toBeNull();
        expect(tabsHost()?.style.getPropertyValue("--yt-tweaks-tabs-count")).toBe("3");

        tabRail("next")!.click();
        tabRail("next")!.click();
        expect(tabsHost()?.getAttribute("data-active-tab")).toBe("extras");
        expect(tabRail("next")?.hidden).toBe(true);
    });

    it("ignores hidden or empty extras panels", () => {
        mount(
            TWO_COLUMN_HTML.replace(
                '<div id="chat-container"><div class="chat-frame"></div></div>',
                '<div id="chat-container"></div>',
            ),
        );
        const playlist = document.createElement("ytd-playlist-panel-renderer");
        playlist.id = "playlist";
        playlist.setAttribute("hidden", "");
        document.querySelector("#below")!.appendChild(playlist);

        watchSecondaryFeature.pages.watch?.run?.(ctxFor("tabs", { extrasMode: "tab" }));

        expect(tabPane("extras")).toBeNull();
        expect(tabsHost()?.style.getPropertyValue("--yt-tweaks-tabs-count")).toBe("2");
        expect(document.querySelector("[data-yt-tweaks-watch-extras]")).toBeNull();
        expect(playlist.parentElement?.id).toBe("below");
    });

    it("includes a visible playlist in the extras tab", () => {
        mount();
        const playlist = document.createElement("ytd-playlist-panel-renderer");
        playlist.id = "playlist";
        playlist.innerHTML = '<div class="playlist-content"></div>';
        document.querySelector("#below")!.appendChild(playlist);

        watchSecondaryFeature.pages.watch?.run?.(ctxFor("tabs", { extrasMode: "tab" }));

        expect(tabPane("extras")?.querySelector("#playlist")).not.toBeNull();
        expect(tabsHost()?.style.getPropertyValue("--yt-tweaks-tabs-count")).toBe("3");
    });

    it("restores every moved node and removes the host", () => {
        mount();
        watchSecondaryFeature.pages.watch?.run?.(ctxFor("tabs", { extrasMode: "tab" }));
        const comments = document.querySelector("ytd-comments#comments")!;
        const related = document.querySelector("#related")!;
        const chat = document.querySelector("#chat-container")!;

        watchSecondaryFeature.pages.watch?.restore?.();

        expect(tabsHost()).toBeNull();
        expect(document.querySelector("[data-yt-tweaks-watch-extras]")).toBeNull();
        expect(comments.parentElement?.id).toBe("comments-wrapper");
        expect(related.parentElement?.id).toBe("secondary-inner");
        expect(chat.parentElement?.id).toBe("secondary-inner");
        expect(document.querySelector("#secondary-inner")?.lastElementChild).toBe(related);
    });

    it("is idempotent across repeated runs", () => {
        mount();
        const run = watchSecondaryFeature.pages.watch?.run;
        run?.(ctxFor("tabs"));
        const host = tabsHost();
        const commentsPane = tabPane("comments");
        run?.(ctxFor("tabs"));

        expect(tabsHost()).toBe(host);
        expect(document.querySelectorAll("[data-yt-tweaks-watch-tabs]")).toHaveLength(1);
        expect(tabPane("comments")).toBe(commentsPane);
        expect(document.querySelectorAll("ytd-comments#comments")).toHaveLength(1);
        expect(document.querySelectorAll("#related")).toHaveLength(1);
    });

    it("works in YouTube's single-column state", () => {
        mount(TWO_COLUMN_HTML.replace("is-two-columns_", "is-single-column"));
        watchSecondaryFeature.pages.watch?.run?.(ctxFor("tabs"));

        expect(tabPane("comments")?.querySelector("ytd-comments#comments")).not.toBeNull();
        expect(tabPane("recommendations")?.querySelector("#related")).not.toBeNull();

        watchSecondaryFeature.pages.watch?.restore?.();
        expect(document.querySelector("ytd-comments#comments")?.parentElement?.id).toBe("comments-wrapper");
        expect(document.querySelector("#related")?.parentElement?.id).toBe("below");
    });

    it("falls back to the first available tab when comments are missing", () => {
        mount(TWO_COLUMN_HTML);
        document.querySelector("ytd-comments#comments")?.remove();
        watchSecondaryFeature.pages.watch?.run?.(ctxFor("tabs"));

        expect(tabPane("comments")).toBeNull();
        expect(tabPane("recommendations")?.querySelector("#related")).not.toBeNull();
        expect(tabsHost()?.getAttribute("data-active-tab")).toBe("recommendations");
        expect(tabRail("prev")?.hidden).toBe(true);
        expect(tabRail("next")?.hidden).toBe(true);
    });

    it("resets to comments when the video changes", () => {
        history.replaceState({}, "", "/watch?v=first");
        mount();
        watchSecondaryFeature.pages.watch?.run?.(ctxFor("tabs"));
        tabRail("next")!.click();
        expect(tabsHost()?.getAttribute("data-active-tab")).toBe("recommendations");

        history.replaceState({}, "", "/watch?v=second");
        watchSecondaryFeature.pages.watch?.run?.(ctxFor("tabs"));
        expect(tabsHost()?.getAttribute("data-active-tab")).toBe("comments");
    });

    it("nudges the top-level comments continuation near the pane end", () => {
        mount();
        watchSecondaryFeature.pages.watch?.run?.(ctxFor("tabs"));
        const pane = tabPane("comments")!;

        const thread = document.createElement("ytd-comment-thread-renderer");
        const replyContinuation = document.createElement("ytd-continuation-item-renderer");
        const replyButton = document.createElement("button");
        replyContinuation.appendChild(replyButton);
        thread.appendChild(replyContinuation);
        pane.appendChild(thread);

        const continuation = document.createElement("ytd-continuation-item-renderer");
        const topButton = document.createElement("button");
        continuation.appendChild(topButton);
        pane.appendChild(continuation);

        const replyClick = vi.fn();
        replyButton.addEventListener("click", replyClick);
        const topClick = vi.fn();
        topButton.addEventListener("click", topClick);

        Object.defineProperty(pane, "scrollTop", { value: 800, configurable: true });
        Object.defineProperty(pane, "clientHeight", { value: 200, configurable: true });
        Object.defineProperty(pane, "scrollHeight", { value: 1000, configurable: true });

        vi.useFakeTimers();
        pane.dispatchEvent(new Event("scroll"));
        vi.advanceTimersByTime(500);
        vi.useRealTimers();

        expect(topClick).toHaveBeenCalledTimes(1);
        expect(replyClick).not.toHaveBeenCalled();
    });

    it("applies the item limit inside the recommendations pane", () => {
        const ctx = mountWithItems(20, "tabs", { itemCount: 6 });
        watchSecondaryFeature.pages.watch?.run?.(ctx);

        const section = tabPane("recommendations")?.querySelector<HTMLElement>("ytd-item-section-renderer");
        expect(section?.getAttribute("displayed-items-count")).toBe("6");
        const button = section?.querySelector<HTMLButtonElement>("button[data-yt-tweaks-secondary-more]");
        expect(button).not.toBeNull();
        expect(button!.hidden).toBe(false);
    });
});

describe("watch-secondary item limit", () => {
    afterEach(() => {
        watchSecondaryFeature.pages.watch?.restore?.();
        document.body.innerHTML = "";
    });

    it("limits the visible slots in vertical and injects the button", () => {
        const ctx = mountWithItems(20, "vertical", { itemCount: 9 });
        watchSecondaryFeature.pages.watch?.run?.(ctx);

        const { renderer, section, button } = limitDom();
        expect(renderer.hasAttribute("limit-results")).toBe(true);
        expect(section.getAttribute("data-yt-tweaks-item-limit")).toBe("1");
        expect(section.getAttribute("displayed-items-count")).toBe("9");
        expect(button).not.toBeNull();
        expect(button!.hidden).toBe(false);
        expect(button!.textContent).toBe("Mehr anzeigen");
    });

    it("applies the limit in vertical together with the relocation", () => {
        const ctx = mountWithItems(20, "vertical", { itemCount: 6 });
        watchSecondaryFeature.pages.watch?.run?.(ctx);

        expect(limitDom().section.getAttribute("displayed-items-count")).toBe("6");
        expect(document.querySelector("#related")?.closest("#secondary")).toBeNull();
    });

    it("leaves the section untouched in horizontal and when disabled", () => {
        watchSecondaryFeature.pages.watch?.run?.(mountWithItems(20, "horizontal"));
        expect(limitDom().section.hasAttribute("data-yt-tweaks-item-limit")).toBe(false);
        expect(limitDom().button).toBeNull();
        watchSecondaryFeature.pages.watch?.restore?.();

        const disabled = mountWithItems(20, "vertical");
        disabled.settings.watchSecondary.enabled = false;
        watchSecondaryFeature.pages.watch?.run?.(disabled);
        expect(limitDom().section.hasAttribute("data-yt-tweaks-item-limit")).toBe(false);
        expect(limitDom().button).toBeNull();
    });

    it("never lowers a count the user raised via show more", () => {
        const ctx = mountWithItems(20, "vertical", { itemCount: 4 });
        watchSecondaryFeature.pages.watch?.run?.(ctx);
        limitDom().section.setAttribute("displayed-items-count", "12");

        watchSecondaryFeature.pages.watch?.run?.(ctx);
        expect(limitDom().section.getAttribute("displayed-items-count")).toBe("12");
    });

    it("re-applies the limit to a re-created section", () => {
        const ctx = mountWithItems(20, "vertical", { itemCount: 5 });
        watchSecondaryFeature.pages.watch?.run?.(ctx);

        const fresh = document.createElement("ytd-item-section-renderer");
        fresh.innerHTML = '<div id="contents">' + '<div class="item"></div>'.repeat(20) + "</div>";
        limitDom().section.replaceWith(fresh);

        watchSecondaryFeature.pages.watch?.run?.(ctx);
        expect(fresh.getAttribute("displayed-items-count")).toBe("5");
    });

    it("marks a native continuation that lives outside the item section", () => {
        mount();
        const renderer = document.querySelector("ytd-watch-next-secondary-results-renderer")!;
        const section = renderer.querySelector("ytd-item-section-renderer")!;
        const continuation = section.querySelector("ytd-continuation-item-renderer")!;
        // * YouTube can re-create the continuation as a sibling of the renderer inside #related.
        document.querySelector("#related")!.appendChild(continuation);

        watchSecondaryFeature.pages.watch?.run?.(ctxFor("vertical"));

        expect(continuation.getAttribute("data-yt-tweaks-secondary-native-more")).toBe("");
    });

    it("marks and clicks a newer yt-continuation-item-renderer", () => {
        const ctx = mountWithItems(5, "vertical", { itemCount: 5 });
        const renderer = document.querySelector("ytd-watch-next-secondary-results-renderer")!;
        // * Remove the classic loader so only the newer tag can serve the click.
        renderer.querySelector("ytd-continuation-item-renderer")?.remove();
        const continuation = document.createElement("yt-continuation-item-renderer");
        continuation.innerHTML =
            '<div id="button"><button type="button" aria-label="Mehr anzeigen">Mehr anzeigen</button></div>';
        renderer.querySelector("#items")!.appendChild(continuation);
        const nativeClick = vi.fn();
        continuation.querySelector("button")!.addEventListener("click", nativeClick);

        watchSecondaryFeature.pages.watch?.run?.(ctx);

        expect(continuation.getAttribute("data-yt-tweaks-secondary-native-more")).toBe("");
        limitDom().button!.click();
        expect(nativeClick).toHaveBeenCalledTimes(1);
    });

    it("marks a plain continuations container with a show-more button", () => {
        const ctx = mountWithItems(20, "vertical", { itemCount: 5 });
        const box = document.createElement("div");
        box.id = "continuations";
        box.innerHTML = '<button type="button" aria-label="Mehr anzeigen">Mehr anzeigen</button>';
        limitDom().section.appendChild(box);

        watchSecondaryFeature.pages.watch?.run?.(ctx);

        expect(box.getAttribute("data-yt-tweaks-secondary-native-more")).toBe("");
    });

    it("marks a continuation sibling between related and comments", () => {
        const ctx = mountWithItems(20, "vertical", { itemCount: 5 });
        watchSecondaryFeature.pages.watch?.run?.(ctx);
        const related = document.querySelector("#related")!;
        const comments = document.querySelector("ytd-comments")!;
        const box = document.createElement("div");
        box.id = "continuations";
        box.innerHTML = '<button type="button" aria-label="Mehr anzeigen">Mehr anzeigen</button>';
        related.parentElement!.insertBefore(box, comments);

        watchSecondaryFeature.pages.watch?.run?.(ctx);

        expect(box.getAttribute("data-yt-tweaks-secondary-native-more")).toBe("");
    });

    it("hides only the stray button inside a real video grid item", () => {
        const ctx = mountWithItems(1, "vertical", { itemCount: 5 });
        const contents = limitDom().contents;
        contents.innerHTML = "";
        const videoItem = document.createElement("div");
        videoItem.innerHTML =
            '<a href="/watch?v=x">Video</a><button type="button" aria-label="Mehr anzeigen">Mehr anzeigen</button>';
        const continuationCell = document.createElement("div");
        continuationCell.innerHTML = '<button type="button" aria-label="Mehr anzeigen">Mehr anzeigen</button>';
        contents.append(videoItem, continuationCell);

        watchSecondaryFeature.pages.watch?.run?.(ctx);

        expect(videoItem.getAttribute("data-yt-tweaks-secondary-native-more")).toBeNull();
        expect(videoItem.querySelector("button")!.getAttribute("data-yt-tweaks-secondary-native-more")).toBe("");
        expect(continuationCell.getAttribute("data-yt-tweaks-secondary-native-more")).toBe("");
    });

    it("does not mark the comments continuation", () => {
        const ctx = mountWithItems(20, "vertical", { itemCount: 5 });
        const comments = document.querySelector("ytd-comments")!;
        const continuation = document.createElement("ytd-continuation-item-renderer");
        continuation.innerHTML = '<button type="button" aria-label="Mehr anzeigen">Mehr anzeigen</button>';
        comments.appendChild(continuation);

        watchSecondaryFeature.pages.watch?.run?.(ctx);

        expect(continuation.hasAttribute("data-yt-tweaks-secondary-native-more")).toBe(false);
    });

    it("keeps the revealed count when YouTube re-creates the section", () => {
        const ctx = mountWithItems(20, "vertical", { itemCount: 5 });
        watchSecondaryFeature.pages.watch?.run?.(ctx);
        limitDom().button!.click();
        expect(limitDom().section.getAttribute("displayed-items-count")).toBe("10");

        const fresh = freshSection(20);
        limitDom().section.replaceWith(fresh);
        watchSecondaryFeature.pages.watch?.run?.(ctx);

        expect(fresh.getAttribute("displayed-items-count")).toBe("10");
        expect(fresh.querySelector("button[data-yt-tweaks-secondary-more]")).not.toBeNull();
    });

    it("grows without collapsing when the native page lands in a new section", () => {
        vi.useFakeTimers();
        try {
            const ctx = mountWithItems(10, "vertical", { itemCount: 5 });
            watchSecondaryFeature.pages.watch?.run?.(ctx);
            const native = document.querySelector<HTMLButtonElement>("ytd-continuation-item-renderer button")!;
            const nativeClick = vi.fn();
            native.addEventListener("click", nativeClick);

            limitDom().button!.click();
            expect(limitDom().section.getAttribute("displayed-items-count")).toBe("10");

            limitDom().button!.click();
            expect(nativeClick).toHaveBeenCalledTimes(1);

            const fresh = freshSection(20);
            limitDom().section.replaceWith(fresh);
            vi.advanceTimersByTime(300);

            expect(fresh.getAttribute("displayed-items-count")).toBe("15");
            expect(fresh.querySelector("button[data-yt-tweaks-secondary-more]")).not.toBeNull();
            expect(document.querySelectorAll("button[data-yt-tweaks-secondary-more]")).toHaveLength(1);
        } finally {
            vi.useRealTimers();
        }
    });

    it("removes a stray duplicate show-more button", () => {
        const ctx = mountWithItems(20, "vertical", { itemCount: 5 });
        watchSecondaryFeature.pages.watch?.run?.(ctx);

        const stray = document.createElement("button");
        stray.setAttribute("data-yt-tweaks-secondary-more", "");
        document.querySelector("#related")!.appendChild(stray);

        watchSecondaryFeature.pages.watch?.run?.(ctx);
        expect(document.querySelectorAll("button[data-yt-tweaks-secondary-more]")).toHaveLength(1);
    });

    it("removes native markers and every injected button on restore", () => {
        const ctx = mountWithItems(20, "vertical", { itemCount: 5 });
        watchSecondaryFeature.pages.watch?.run?.(ctx);

        const continuation = document.querySelector("ytd-continuation-item-renderer")!;
        expect(continuation.getAttribute("data-yt-tweaks-secondary-native-more")).toBe("");

        watchSecondaryFeature.pages.watch?.restore?.();

        expect(document.querySelector("[data-yt-tweaks-secondary-native-more]")).toBeNull();
        expect(document.querySelector("button[data-yt-tweaks-secondary-more]")).toBeNull();
        expect(document.querySelector("ytd-item-section-renderer")?.hasAttribute("data-yt-tweaks-item-limit")).toBe(
            false,
        );
    });

    it("resets the revealed count when the video changes", () => {
        const ctx = mountWithItems(20, "vertical", { itemCount: 5 });
        const flexy = document.querySelector("ytd-watch-flexy")!;
        flexy.setAttribute("video-id", "first");
        watchSecondaryFeature.pages.watch?.run?.(ctx);
        limitDom().button!.click();
        expect(limitDom().section.getAttribute("displayed-items-count")).toBe("10");

        flexy.setAttribute("video-id", "second");
        watchSecondaryFeature.pages.watch?.run?.(ctx);

        // * YouTube may reuse the section element; the marker survives, the count must reset.
        expect(limitDom().section.getAttribute("displayed-items-count")).toBe("5");
    });

    it("removes the injected button and marker in YouTube's single-column state", () => {
        const ctx = mountWithItems(20, "vertical", { itemCount: 5 });
        watchSecondaryFeature.pages.watch?.run?.(ctx);
        expect(limitDom().button).not.toBeNull();

        document.querySelector("ytd-watch-flexy")!.setAttribute("is-single-column", "");
        watchSecondaryFeature.pages.watch?.run?.(ctx);

        expect(limitDom().button).toBeNull();
        expect(document.querySelector("[data-yt-tweaks-secondary-native-more]")).toBeNull();
    });

    it("reveals the next batch on click and hides the button when exhausted", () => {
        vi.useFakeTimers();
        try {
            const ctx = mountWithItems(20, "vertical", { itemCount: 9 });
            watchSecondaryFeature.pages.watch?.run?.(ctx);

            limitDom().button!.click();
            expect(limitDom().section.getAttribute("displayed-items-count")).toBe("18");

            limitDom().button!.click();
            expect(limitDom().section.getAttribute("displayed-items-count")).toBe("20");

            // * Everything loaded is visible: the hidden native continuation is clicked, and
            //   because nothing loads here the button retires after the growth timeout.
            limitDom().button!.click();
            vi.advanceTimersByTime(3100);
            expect(limitDom().button!.hidden).toBe(true);
        } finally {
            vi.useRealTimers();
        }
    });

    it("scales the count with the viewport in the dynamic count mode", () => {
        vi.useFakeTimers();
        try {
            Object.defineProperty(window, "innerWidth", { configurable: true, value: 1920 });
            const ctx = mountWithItems(20, "vertical", {
                itemCount: 9,
                itemCountMode: "dynamic",
                itemBaseWidth: 1920,
            });
            watchSecondaryFeature.pages.watch?.run?.(ctx);
            expect(limitDom().section.getAttribute("displayed-items-count")).toBe("9");

            Object.defineProperty(window, "innerWidth", { configurable: true, value: 960 });
            window.dispatchEvent(new Event("resize"));
            vi.advanceTimersByTime(200);

            // * round(9 × 960 / 1920) = round(4.5) = 5
            expect(limitDom().section.getAttribute("displayed-items-count")).toBe("5");
        } finally {
            vi.useRealTimers();
        }
    });
});
