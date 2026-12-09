// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { watchPageFeature, restoreWatchPage } from "../features/watch-page";
import type { PageCtx } from "../page";
import type { Settings } from "../settings";
import { DEFAULT_SETTINGS } from "../settings";

/**
 * Tests for the watch-page feature — CSS rule generation + description click-fold
 * document-delegation (jsdom).
 *
 * * DOM-Fixture: none — the description box DOM is built inline per test (minimal: just
 *   the selectors the feature reads: `ytd-watch-metadata #description`,
 *   `#description-inline-expander[is-expanded]`, `tp-yt-paper-button#expand`/`#collapse`).
 *   Selector correctness against real YouTube DOM is covered by manual verification
 *   (user-provided ytd-watch-metadata HTML, 2026-08-27).
 *
 * ~ DECISION-LOG: click-fold uses a single capture listener delegated on `document`
 *   (re-render-immune), not a per-`#description` marker listener (lost on Polymer re-render).
 *   State detection via `#description-inline-expander[is-expanded]`.
 */
describe("watch-page feature", () => {
    let settings: Settings;
    let ctx: PageCtx;

    beforeEach(() => {
        settings = structuredClone(DEFAULT_SETTINGS);
        settings.watchPage.enabled = true;
        settings.watchPage.descriptionClickFold = true;
        ctx = { page: "watch", locale: "de", settings };
        // * Ensure a clean DOM + no leftover document listener between tests.
        restoreWatchPage();
        document.body.innerHTML = "";
    });

    /**
     * Builds a watch-page description box fixture with the given expand state.
     *
     * @param expanded - true → expanded (`is-expanded` on the expander, #collapse visible);
     *                   false → collapsed (#expand visible, no `is-expanded`).
     * @returns the #description element.
     */
    function buildDescription(expanded: boolean): HTMLElement {
        document.body.innerHTML = `
            <ytd-watch-metadata ${expanded ? "" : "description-collapsed"}>
                <div id="description">
                    <div id="description-inner">
                        <ytd-text-inline-expander id="description-inline-expander" ${expanded ? 'is-expanded=""' : ""}>
                            <tp-yt-paper-button id="expand" ${expanded ? 'hidden=""' : ""}>...mehr</tp-yt-paper-button>
                            <tp-yt-paper-button id="collapse" ${expanded ? "" : 'hidden=""'}>Weniger anzeigen</tp-yt-paper-button>
                        </ytd-text-inline-expander>
                    </div>
                </div>
            </ytd-watch-metadata>`;
        return document.querySelector("#description") as HTMLElement;
    }

    describe("CSS: descriptionClickFold hover rule", () => {
        it("emits the theme-color hover rule for the expanded box when enabled", () => {
            const slice = settings.watchPage as unknown;
            const rules = watchPageFeature.pages.watch!.css!(slice, ctx);
            const hoverRule = rules.find((r) =>
                r.includes("ytd-watch-metadata:not([description-collapsed]) #description:hover"),
            );
            expect(hoverRule).toBeDefined();
            // * Reuses YT's own ambient/theme color custom property (not an opacity hack).
            expect(hoverRule).toContain("--yt-saturated-raised-background");
            expect(hoverRule).toContain("!important");
        });

        it("does NOT emit the old yt-interaction opacity:1 overlay rules", () => {
            const slice = settings.watchPage as unknown;
            const rules = watchPageFeature.pages.watch!.css!(slice, ctx);
            const joined = rules.join("\n");
            expect(joined).not.toContain("yt-interaction");
            expect(joined).not.toContain("opacity: 1");
        });

        it("emits no hover rule when descriptionClickFold is disabled", () => {
            settings.watchPage.descriptionClickFold = false;
            const slice = settings.watchPage as unknown;
            const rules = watchPageFeature.pages.watch!.css!(slice, ctx);
            expect(rules.some((r) => r.includes("#description:hover"))).toBe(false);
        });

        it("emits no rules at all when the feature is disabled", () => {
            settings.watchPage.enabled = false;
            const slice = settings.watchPage as unknown;
            const rules = watchPageFeature.pages.watch!.css!(slice, ctx);
            expect(rules).toEqual([]);
        });

        it("scopes descriptionLines to the collapsed description", () => {
            settings.watchPage.descriptionLines = "2";
            const slice = settings.watchPage as unknown;
            const rules = watchPageFeature.pages.watch!.css!(slice, ctx);
            const lineRule = rules.find((rule) => rule.includes("#snippet"));
            expect(lineRule).toContain("ytd-watch-metadata[description-collapsed]");
            expect(lineRule).not.toContain("ytd-watch-metadata #description");
        });
    });

    describe("CSS: action-bar alignment", () => {
        it("emits no #top-row rules for the native right alignment", () => {
            settings.watchPage.actionsAlign = "right";
            const rules = watchPageFeature.pages.watch!.css!(settings.watchPage as unknown, ctx);
            expect(rules.some((rule) => rule.includes("#top-row"))).toBe(false);
        });

        it("packages owner and actions at the start for the left alignment", () => {
            settings.watchPage.actionsAlign = "left";
            const rules = watchPageFeature.pages.watch!.css!(settings.watchPage as unknown, ctx);

            const row = rules.find((rule) => rule.includes("ytd-watch-metadata #top-row {"));
            expect(row).toContain("justify-content: flex-start !important");
            expect(row).toContain("column-gap: 16px !important");

            const owner = rules.find((rule) => rule.includes("#top-row #owner"));
            expect(owner).toContain("flex: 0 1 auto !important");
            expect(owner).toContain("margin-right: 0 !important");

            const actions = rules.find((rule) => rule.includes("#top-row #actions"));
            expect(actions).toContain("flex: 0 0 auto !important");
            expect(actions).toContain("margin-left: 0 !important");
        });

        it("uses the configured gap between owner and actions", () => {
            settings.watchPage.actionsAlign = "left";
            for (const [gap, expected] of [
                [0, "0px"],
                [8, "8px"],
                [48, "48px"],
            ] as const) {
                settings.watchPage.actionsGap = gap;
                const rules = watchPageFeature.pages.watch!.css!(settings.watchPage as unknown, ctx);
                const row = rules.find((rule) => rule.includes("ytd-watch-metadata #top-row {"));
                expect(row, `gap ${gap}`).toContain(`column-gap: ${expected} !important`);
            }
        });

        it("clamps the gap into 0–48px", () => {
            settings.watchPage.actionsAlign = "left";
            for (const [gap, expected] of [
                [99, "48px"],
                [-5, "0px"],
            ] as const) {
                settings.watchPage.actionsGap = gap;
                const rules = watchPageFeature.pages.watch!.css!(settings.watchPage as unknown, ctx);
                const row = rules.find((rule) => rule.includes("ytd-watch-metadata #top-row {"));
                expect(row, `gap ${gap}`).toContain(`column-gap: ${expected} !important`);
            }
        });

        it("falls back to the default gap for non-finite values", () => {
            settings.watchPage.actionsAlign = "left";
            for (const gap of [Number.NaN, "8" as unknown as number]) {
                settings.watchPage.actionsGap = gap;
                const rules = watchPageFeature.pages.watch!.css!(settings.watchPage as unknown, ctx);
                const row = rules.find((rule) => rule.includes("ytd-watch-metadata #top-row {"));
                expect(row).toContain("column-gap: 16px !important");
            }
        });

        it("ignores the gap in right mode", () => {
            settings.watchPage.actionsAlign = "right";
            settings.watchPage.actionsGap = 0;
            const rules = watchPageFeature.pages.watch!.css!(settings.watchPage as unknown, ctx);
            expect(rules.some((rule) => rule.includes("#top-row"))).toBe(false);
        });

        it("emits no alignment rules when the feature is disabled", () => {
            settings.watchPage.actionsAlign = "left";
            settings.watchPage.enabled = false;
            const rules = watchPageFeature.pages.watch!.css!(settings.watchPage as unknown, ctx);
            expect(rules.some((rule) => rule.includes("#top-row"))).toBe(false);
        });
    });

    describe("CSS: cinema expanded player height", () => {
        it("emits the theater height rule when enabled", () => {
            settings.watchPage.cinemaExpanded = true;
            const rules = watchPageFeature.pages.watch!.css!(settings.watchPage as unknown, ctx);
            const rule = rules.find((r) => r.includes("#full-bleed-container {"));
            expect(rule).toBeDefined();
            expect(rule).toContain("calc(100vh - var(--ytd-masthead-height, 56px))");
            expect(rule).toContain("!important");
        });

        it("scopes the rule to theater and excludes fullscreen", () => {
            settings.watchPage.cinemaExpanded = true;
            const rules = watchPageFeature.pages.watch!.css!(settings.watchPage as unknown, ctx);
            const joined = rules.join("\n");
            expect(joined).toContain("[theater]");
            expect(joined).toContain(":not([fullscreen])");
        });

        it("forces the inner video box to fill and keeps the video undistorted", () => {
            settings.watchPage.cinemaExpanded = true;
            const rules = watchPageFeature.pages.watch!.css!(settings.watchPage as unknown, ctx);
            const joined = rules.join("\n");
            expect(joined).toContain(".html5-video-container");
            expect(joined).toContain("video.html5-main-video");
            expect(joined).toContain("object-fit: contain");
            expect(joined).toContain("width: 100% !important");
            expect(joined).toContain("height: 100% !important");
            expect(joined).toContain("transform: none !important");
        });

        it("emits no cinema rules by default and when disabled", () => {
            settings.watchPage.cinemaExpanded = false;
            let rules = watchPageFeature.pages.watch!.css!(settings.watchPage as unknown, ctx);
            expect(rules.some((r) => r.includes("#full-bleed-container"))).toBe(false);
            settings.watchPage.cinemaExpanded = true;
            settings.watchPage.enabled = false;
            rules = watchPageFeature.pages.watch!.css!(settings.watchPage as unknown, ctx);
            expect(rules.some((r) => r.includes("#full-bleed-container"))).toBe(false);
        });

        it("re-applies live when cinemaExpanded changes", () => {
            expect(watchPageFeature.liveApplyKeys).toContain("watchPage.cinemaExpanded");
        });
    });

    describe("JS: description click-fold (document delegation)", () => {
        it("installs a single document-level capture click listener on run", () => {
            const addSpy = vi.spyOn(document, "addEventListener");
            watchPageFeature.pages.watch!.run!(ctx);
            // * Exactly one capture click listener on document (delegation).
            const clickCalls = addSpy.mock.calls.filter((c) => c[0] === "click" && c[2] === true);
            expect(clickCalls).toHaveLength(1);
            addSpy.mockRestore();
        });

        it("is idempotent — a second run does not add a second listener", () => {
            const addSpy = vi.spyOn(document, "addEventListener");
            watchPageFeature.pages.watch!.run!(ctx);
            watchPageFeature.pages.watch!.run!(ctx);
            const clickCalls = addSpy.mock.calls.filter((c) => c[0] === "click" && c[2] === true);
            expect(clickCalls).toHaveLength(1);
            addSpy.mockRestore();
        });

        it("taps #expand when the description is collapsed (background click)", async () => {
            buildDescription(false);
            const desc = document.querySelector("#description") as HTMLElement;
            const expand = document.querySelector("tp-yt-paper-button#expand") as HTMLElement;
            const tapSpy = vi.spyOn(expand, "dispatchEvent");
            watchPageFeature.pages.watch!.run!(ctx);
            // * Simulate a background click (a plain div inside #description, not a button/link).
            const bg = document.createElement("div");
            desc.querySelector("#description-inner")!.appendChild(bg);
            bg.click();
            // * The synthetic gesture is deferred via setTimeout(0) out of the real click's
            //   processing (re-entrant dispatch would starve Polymer's gesture recognizer).
            await new Promise((r) => setTimeout(r, 10));
            // * pointerdown, pointerup, click dispatched on #expand (synthetic gesture).
            expect(tapSpy).toHaveBeenCalled();
            const types = tapSpy.mock.calls.map((c) => (c[0] as Event).type);
            expect(types).toEqual(["pointerdown", "pointerup", "click"]);
            tapSpy.mockRestore();
        });

        it("taps #collapse when the description is expanded (background click)", async () => {
            buildDescription(true);
            const desc = document.querySelector("#description") as HTMLElement;
            const collapse = document.querySelector("tp-yt-paper-button#collapse") as HTMLElement;
            const tapSpy = vi.spyOn(collapse, "dispatchEvent");
            watchPageFeature.pages.watch!.run!(ctx);
            const bg = document.createElement("div");
            desc.querySelector("#description-inner")!.appendChild(bg);
            bg.click();
            // * Deferred tap — wait for the setTimeout(0) to flush.
            await new Promise((r) => setTimeout(r, 10));
            expect(tapSpy).toHaveBeenCalled();
            const types = tapSpy.mock.calls.map((c) => (c[0] as Event).type);
            expect(types).toEqual(["pointerdown", "pointerup", "click"]);
            tapSpy.mockRestore();
        });

        it("ignores clicks on links and buttons inside the description", async () => {
            buildDescription(true);
            const collapse = document.querySelector("tp-yt-paper-button#collapse") as HTMLElement;
            const tapSpy = vi.spyOn(collapse, "dispatchEvent");
            watchPageFeature.pages.watch!.run!(ctx);
            const link = document.createElement("a");
            link.href = "https://example.com";
            link.textContent = "link";
            document.querySelector("#description-inner")!.appendChild(link);
            link.click();
            // * Even after the deferred flush, no tap (links/buttons excluded).
            await new Promise((r) => setTimeout(r, 10));
            expect(tapSpy).not.toHaveBeenCalled();
            tapSpy.mockRestore();
        });

        it("ignores clicks outside any description box", async () => {
            buildDescription(true);
            const collapse = document.querySelector("tp-yt-paper-button#collapse") as HTMLElement;
            const tapSpy = vi.spyOn(collapse, "dispatchEvent");
            watchPageFeature.pages.watch!.run!(ctx);
            const outside = document.createElement("div");
            outside.id = "not-the-description";
            document.body.appendChild(outside);
            outside.click();
            await new Promise((r) => setTimeout(r, 10));
            expect(tapSpy).not.toHaveBeenCalled();
            tapSpy.mockRestore();
        });

        it("ignores clicks that finalize a text selection (drag-select copy bug)", async () => {
            buildDescription(true);
            const collapse = document.querySelector("tp-yt-paper-button#collapse") as HTMLElement;
            const tapSpy = vi.spyOn(collapse, "dispatchEvent");
            watchPageFeature.pages.watch!.run!(ctx);
            const bg = document.createElement("div");
            bg.textContent = "selected description text";
            document.querySelector("#description-inner")!.appendChild(bg);
            // * Simulate a drag-select: window.getSelection() is non-collapsed when the
            //   click fires after mouseup (jsdom: add a real Range to the default selection).
            const sel = window.getSelection()!;
            sel.removeAllRanges();
            const range = document.createRange();
            range.selectNodeContents(bg);
            sel.addRange(range);
            bg.click();
            await new Promise((r) => setTimeout(r, 10));
            expect(tapSpy).not.toHaveBeenCalled();
            sel.removeAllRanges();
            tapSpy.mockRestore();
        });

        it("ignores double clicks (word selection, detail >= 2)", async () => {
            buildDescription(true);
            const collapse = document.querySelector("tp-yt-paper-button#collapse") as HTMLElement;
            const tapSpy = vi.spyOn(collapse, "dispatchEvent");
            watchPageFeature.pages.watch!.run!(ctx);
            const bg = document.createElement("div");
            document.querySelector("#description-inner")!.appendChild(bg);
            bg.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 2 }));
            await new Promise((r) => setTimeout(r, 10));
            expect(tapSpy).not.toHaveBeenCalled();
            tapSpy.mockRestore();
        });

        it("does not install a listener when descriptionClickFold is disabled", () => {
            settings.watchPage.descriptionClickFold = false;
            const addSpy = vi.spyOn(document, "addEventListener");
            watchPageFeature.pages.watch!.run!(ctx);
            const clickCalls = addSpy.mock.calls.filter((c) => c[0] === "click" && c[2] === true);
            expect(clickCalls).toHaveLength(0);
            addSpy.mockRestore();
        });

        it("survives a Polymer-style re-render of #description (delegation re-render-immunity)", async () => {
            buildDescription(false);
            watchPageFeature.pages.watch!.run!(ctx);
            // * Simulate Polymer replacing #description-inner's children (marker/attr gone, but
            //   the document-delegated listener must still catch clicks on the new content).
            const meta = document.querySelector("ytd-watch-metadata") as HTMLElement;
            meta.innerHTML = `
                <div id="description">
                    <div id="description-inner">
                        <ytd-text-inline-expander id="description-inline-expander" is-expanded="">
                            <tp-yt-paper-button id="expand" hidden="">...mehr</tp-yt-paper-button>
                            <tp-yt-paper-button id="collapse">Weniger anzeigen</tp-yt-paper-button>
                        </ytd-text-inline-expander>
                    </div>
                </div>`;
            const newCollapse = document.querySelector("tp-yt-paper-button#collapse") as HTMLElement;
            const tapSpy = vi.spyOn(newCollapse, "dispatchEvent");
            const bg = document.createElement("div");
            document.querySelector("#description-inner")!.appendChild(bg);
            bg.click();
            await new Promise((r) => setTimeout(r, 10));
            expect(tapSpy).toHaveBeenCalled();
            tapSpy.mockRestore();
        });

        it("restore removes the document click listener", () => {
            const removeSpy = vi.spyOn(document, "removeEventListener");
            watchPageFeature.pages.watch!.run!(ctx);
            restoreWatchPage();
            const clickCalls = removeSpy.mock.calls.filter((c) => c[0] === "click" && c[2] === true);
            expect(clickCalls).toHaveLength(1);
            removeSpy.mockRestore();
        });

        it("restore makes subsequent background clicks no-op", async () => {
            buildDescription(true);
            const collapse = document.querySelector("tp-yt-paper-button#collapse") as HTMLElement;
            watchPageFeature.pages.watch!.run!(ctx);
            restoreWatchPage();
            const tapSpy = vi.spyOn(collapse, "dispatchEvent");
            const bg = document.createElement("div");
            document.querySelector("#description-inner")!.appendChild(bg);
            bg.click();
            await new Promise((r) => setTimeout(r, 10));
            expect(tapSpy).not.toHaveBeenCalled();
            tapSpy.mockRestore();
        });
    });

    describe("JS: share/save hide (regression — unchanged)", () => {
        it("marks a Share button by aria-label when shareButton=verstecken (locale de)", () => {
            settings.watchPage.shareButton = "verstecken";
            document.body.innerHTML = `
                <ytd-watch-metadata>
                    <div id="actions">
                        <div id="top-level-buttons-computed">
                            <yt-button-view-model>
                                <button aria-label="Teilen">Teilen</button>
                            </yt-button-view-model>
                        </div>
                    </div>
                </ytd-watch-metadata>`;
            watchPageFeature.pages.watch!.run!(ctx);
            const vm = document.querySelector("yt-button-view-model") as HTMLElement;
            expect(vm.hasAttribute("data-yt-tweaks-watch-hidden")).toBe(true);
        });
    });

    describe("JS: chat replay teaser → native action-bar toggle", () => {
        interface ChatFrameProbe extends HTMLElement {
            collapsed?: boolean;
            data?: {
                liveChatRenderer?: { isReplay?: boolean };
                conversationBarRenderer?: { availabilityMessage?: unknown };
            };
            onShowHideChat?: () => void;
        }

        const CHAT_TEASER = `
            <div id="teaser-carousel">
                <yt-video-metadata-carousel-view-model>
                    <yt-carousel-item-view-model>
                        <yt-text-carousel-item-view-model>
                            <span class="yt-icon-shape"><svg>
                                <path d="M16 2H4a3 3 0 00-3 3v8a3 3 0 003 3h1v2.14a.8.8 0 001.188.7L11.3 16H16a3 3 0 003-3V5a3 3 0 00-3-3Z"></path>
                            </svg></span>
                        </yt-text-carousel-item-view-model>
                    </yt-carousel-item-view-model>
                </yt-video-metadata-carousel-view-model>
            </div>`;

        /**
         * Builds a watch metadata action bar + chat frame + optional chat teaser.
         *
         * @param options - Replay flag, teaser presence, initial collapse, native method presence.
         * @returns The fake chat frame.
         */
        function buildChatReplay(
            options: {
                isReplay?: boolean;
                teaser?: boolean;
                collapsed?: boolean;
                nativeMethod?: boolean;
                frame?: boolean;
            } = {},
        ): ChatFrameProbe {
            document.body.innerHTML = `
                <ytd-watch-metadata>
                    <div id="actions">
                        <div id="top-level-buttons-computed">
                            <segmented-like-dislike-button-view-model></segmented-like-dislike-button-view-model>
                            <yt-button-view-model><button aria-label="Share"></button></yt-button-view-model>
                        </div>
                    </div>
                    ${options.teaser === false ? "" : CHAT_TEASER}
                </ytd-watch-metadata>
                ${
                    options.frame === false
                        ? ""
                        : '<div id="chat-container"><ytd-live-chat-frame id="chat"></ytd-live-chat-frame></div>'
                }`;
            const frame = document.querySelector("#chat") as ChatFrameProbe | null;
            if (frame) {
                frame.collapsed = options.collapsed ?? true;
                frame.data = { liveChatRenderer: { isReplay: options.isReplay ?? true } };
                if (options.nativeMethod !== false) {
                    frame.onShowHideChat = vi.fn(() => {
                        frame.collapsed = !frame.collapsed;
                    });
                }
            }
            return frame as ChatFrameProbe;
        }

        const button = (): HTMLButtonElement | null =>
            document.querySelector(`button[data-yt-tweaks-chat-replay-button]`);

        it("injects the icon button directly after like/dislike and hides the teaser", () => {
            settings.watchPage.chatReplayButton = true;
            buildChatReplay();
            watchPageFeature.pages.watch!.run!(ctx);
            const like = document.querySelector("segmented-like-dislike-button-view-model")!;
            const injected = button();
            expect(injected).not.toBeNull();
            expect(like.nextElementSibling).toBe(injected);
            expect(document.querySelector("#teaser-carousel")!.hasAttribute("data-yt-tweaks-chat-teaser")).toBe(true);
            expect(injected!.getAttribute("aria-pressed")).toBe("false");
            expect(injected!.getAttribute("aria-label")).toBe("Chatwiedergabe anzeigen");
        });

        it("calls YouTube's own onShowHideChat() and syncs the pressed state", async () => {
            settings.watchPage.chatReplayButton = true;
            const frame = buildChatReplay();
            watchPageFeature.pages.watch!.run!(ctx);
            const injected = button()!;
            injected.click();
            expect(frame.onShowHideChat).toHaveBeenCalledTimes(1);
            // * The sync runs after Polymer's computed `collapsed` settles (setTimeout 0).
            await new Promise((r) => setTimeout(r, 10));
            expect(injected.getAttribute("aria-pressed")).toBe("true");
            expect(injected.getAttribute("aria-label")).toBe("Chatwiedergabe ausblenden");
        });

        it("does not inject for a non-replay without a teaser", () => {
            settings.watchPage.chatReplayButton = true;
            buildChatReplay({ isReplay: false, teaser: false });
            watchPageFeature.pages.watch!.run!(ctx);
            expect(button()).toBeNull();
        });

        it("does not replace an unavailable replay, even when the teaser is present", () => {
            settings.watchPage.chatReplayButton = true;
            const frame = buildChatReplay();
            frame.data = {
                liveChatRenderer: { isReplay: true },
                conversationBarRenderer: { availabilityMessage: {} },
            };
            watchPageFeature.pages.watch!.run!(ctx);
            expect(button()).toBeNull();
            expect(document.querySelector("#teaser-carousel")!.hasAttribute("data-yt-tweaks-chat-teaser")).toBe(false);
        });

        it("works from the teaser before the chat frame is stamped (native teaser fallback)", () => {
            settings.watchPage.chatReplayButton = true;
            buildChatReplay({ frame: false });
            watchPageFeature.pages.watch!.run!(ctx);
            const injected = button();
            expect(injected).not.toBeNull();
            const item = document.querySelector<HTMLElement>("yt-carousel-item-view-model")!;
            const clickSpy = vi.spyOn(item, "click");
            injected!.click();
            expect(clickSpy).toHaveBeenCalledTimes(1);
            clickSpy.mockRestore();
        });

        it("is idempotent — repeated passes keep exactly one button", () => {
            settings.watchPage.chatReplayButton = true;
            buildChatReplay();
            watchPageFeature.pages.watch!.run!(ctx);
            watchPageFeature.pages.watch!.run!(ctx);
            const buttons = document.querySelectorAll(`button[data-yt-tweaks-chat-replay-button]`);
            expect(buttons).toHaveLength(1);
        });

        it("does not inject when the setting is off", () => {
            buildChatReplay();
            watchPageFeature.pages.watch!.run!(ctx);
            expect(button()).toBeNull();
            expect(document.querySelector("#teaser-carousel")!.hasAttribute("data-yt-tweaks-chat-teaser")).toBe(false);
        });

        it("restore removes the button, the teaser marker and the collapse listener", () => {
            settings.watchPage.chatReplayButton = true;
            const frame = buildChatReplay();
            const removeSpy = vi.spyOn(frame, "removeEventListener");
            watchPageFeature.pages.watch!.run!(ctx);
            restoreWatchPage();
            expect(button()).toBeNull();
            expect(document.querySelector("#teaser-carousel")!.hasAttribute("data-yt-tweaks-chat-teaser")).toBe(false);
            expect(removeSpy).toHaveBeenCalledWith("yt-chat-collapsed-changed", expect.any(Function));
            removeSpy.mockRestore();
        });
    });

    describe("CSS: chat replay teaser hide rule", () => {
        it("emits the teaser hide rule only when chatReplayButton is enabled", () => {
            const slice = settings.watchPage as unknown;
            const enabledRules = watchPageFeature.pages.watch!.css!(slice, ctx);
            expect(enabledRules.some((rule) => rule.includes("#teaser-carousel[data-yt-tweaks-chat-teaser]"))).toBe(
                false,
            );

            settings.watchPage.chatReplayButton = true;
            const rules = watchPageFeature.pages.watch!.css!(settings.watchPage as unknown, ctx);
            const rule = rules.find((r) => r.includes("#teaser-carousel[data-yt-tweaks-chat-teaser]"));
            expect(rule).toBeDefined();
            expect(rule).toContain("display: none !important");
        });
    });

    describe("CSS: Super Thanks hide (non-localized aria-label)", () => {
        it("emits a :has() hide rule when thanksButton=verstecken", () => {
            const slice = settings.watchPage as unknown;
            const rules = watchPageFeature.pages.watch!.css!(slice, ctx);
            const rule = rules.find((r) => r.includes('button[aria-label="Thanks"]'));
            expect(rule).toBeDefined();
            expect(rule).toContain("yt-button-view-model:has(");
            expect(rule).toContain("display: none !important");
        });

        it("emits no Thanks rule when thanksButton=standard", () => {
            settings.watchPage.thanksButton = "standard";
            const slice = settings.watchPage as unknown;
            const rules = watchPageFeature.pages.watch!.css!(slice, ctx);
            expect(rules.some((r) => r.includes('button[aria-label="Thanks"]'))).toBe(false);
        });
    });

    describe("cinema expanded pre-apply", () => {
        const KEY = "ytTweaksCinemaLastActive";
        let store: Record<string, unknown>;

        /** Builds a `ytd-watch-flexy` whose `theater` property reflects to the attribute. */
        function makeRoot(inTheater: boolean): HTMLElement & { theater: boolean } {
            const root = document.createElement("ytd-watch-flexy") as HTMLElement & { theater: boolean };
            Object.defineProperty(root, "theater", {
                get: () => root.hasAttribute("theater"),
                set: (v: boolean) => root.toggleAttribute("theater", Boolean(v)),
                configurable: true,
            });
            if (inTheater) root.setAttribute("theater", "");
            document.body.appendChild(root);
            return root;
        }

        const run = () => watchPageFeature.pages.watch!.run!(ctx);

        beforeEach(() => {
            settings.watchPage.cinemaExpanded = true;
            store = {};
            vi.stubGlobal("GM_getValue", (key: string, def: unknown) => (key in store ? store[key] : def));
            vi.stubGlobal("GM_setValue", (key: string, value: unknown) => {
                store[key] = value;
            });
        });

        afterEach(() => vi.unstubAllGlobals());

        it("pre-applies theater when the last session was cinema", () => {
            store[KEY] = "1";
            const root = makeRoot(false);
            run();
            expect(root.hasAttribute("theater")).toBe(true);
        });

        it("does not pre-apply when the last session was not cinema", () => {
            store[KEY] = "0";
            const root = makeRoot(false);
            run();
            expect(root.hasAttribute("theater")).toBe(false);
        });

        it("remembers cinema once theater is observed on", () => {
            store[KEY] = "0";
            makeRoot(true);
            run();
            expect(store[KEY]).toBe("1");
        });

        it("clears the remembered state when theater is left", () => {
            store[KEY] = "0";
            const root = makeRoot(true);
            run();
            root.removeAttribute("theater");
            run();
            expect(store[KEY]).toBe("0");
        });

        it("does nothing when cinemaExpanded is off", () => {
            settings.watchPage.cinemaExpanded = false;
            store[KEY] = "1";
            const root = makeRoot(false);
            run();
            expect(root.hasAttribute("theater")).toBe(false);
        });
    });

    describe("feature metadata", () => {
        it("declares the expected liveApplyKeys", () => {
            expect(watchPageFeature.liveApplyKeys).toContain("watchPage.descriptionClickFold");
            expect(watchPageFeature.liveApplyKeys).toContain("watchPage.thanksButton");
            expect(watchPageFeature.liveApplyKeys).toContain("watchPage.chatReplayButton");
            expect(watchPageFeature.liveApplyKeys).toContain("watchPage.enabled");
            expect(watchPageFeature.liveApplyKeys).toContain("watchPage.actionsAlign");
            expect(watchPageFeature.liveApplyKeys).toContain("watchPage.actionsGap");
            expect(watchPageFeature.liveApplyKeys).not.toContain("watchPage.hideMemberButton");
        });

        it("does not emit the Join-button rule (owned by ads-hide membership)", () => {
            const rules = watchPageFeature.pages.watch!.css!(settings.watchPage as unknown, ctx);
            expect(rules.some((rule) => rule.includes("#sponsor-button"))).toBe(false);
        });

        it("is scoped to the watch page only", () => {
            expect(Object.keys(watchPageFeature.pages)).toEqual(["watch"]);
        });
    });
});
