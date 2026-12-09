// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS, type GuideSettings } from "../settings";
import { disposeGuide, reconcileGuide } from "../guide/dom/reconcile";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: guide DOM reconcile — scrim, forced state, expander guard, reorder
// ─────────────────────────────────────────────────────────────────────────────

const SHELL = `
  <ytd-app>
    <ytd-masthead><button id="guide-button"></button></ytd-masthead>
    <ytd-mini-guide-renderer></ytd-mini-guide-renderer>
    <tp-yt-app-drawer id="guide">
      <ytd-guide-renderer>
        <div id="guide-renderer">
          <div id="sections">
            <ytd-guide-section-renderer id="sec-main">
              <div id="items">
                <ytd-guide-entry-renderer id="e-history"><a class="yt-simple-endpoint" href="/feed/history">History</a></ytd-guide-entry-renderer>
                <ytd-guide-entry-renderer id="e-home"><a class="yt-simple-endpoint" href="/">Home</a></ytd-guide-entry-renderer>
              </div>
            </ytd-guide-section-renderer>
            <ytd-guide-section-renderer id="sec-subs">
              <div id="items">
                <ytd-guide-entry-renderer id="e-subs"><a class="yt-simple-endpoint" href="/feed/subscriptions">Subs</a></ytd-guide-entry-renderer>
              </div>
            </ytd-guide-section-renderer>
          </div>
        </div>
      </ytd-guide-renderer>
    </tp-yt-app-drawer>
    <div id="page-manager"></div>
  </ytd-app>
`;

function guide(overrides: Partial<GuideSettings> = {}): GuideSettings {
    return { ...structuredClone(DEFAULT_SETTINGS.guide), openOnStart: false, ...overrides };
}

beforeEach(() => {
    document.body.innerHTML = SHELL;
});

afterEach(() => {
    disposeGuide();
    vi.useRealTimers();
    document.body.innerHTML = "";
});

describe("reconcileGuide — scrim", () => {
    it("creates the scrim for overlay presentations", () => {
        reconcileGuide(guide({ surface: "drawer-only", presentation: "float" }));
        expect(document.querySelector("[data-yt-tweaks-guide-scrim]")).not.toBeNull();
    });

    it("removes the scrim for docked presentations and on dispose", () => {
        reconcileGuide(guide({ surface: "drawer-only", presentation: "float" }));
        reconcileGuide(guide({ surface: "drawer-only", presentation: "docked" }));
        expect(document.querySelector("[data-yt-tweaks-guide-scrim]")).toBeNull();
        reconcileGuide(guide({ surface: "drawer-only", presentation: "float" }));
        disposeGuide();
        expect(document.querySelector("[data-yt-tweaks-guide-scrim]")).toBeNull();
    });

    it("delegates the scrim click to the live masthead, never a drawer-cloned hamburger", () => {
        // * The drawer carries its own #guide-button in #header. A future build could also nest
        //   a ytd-masthead clone there; the live masthead is the direct child of ytd-app.
        document.body.innerHTML = `
          <ytd-app>
            <tp-yt-app-drawer id="guide">
              <div id="header"><button id="guide-button" data-decoy></button></div>
              <ytd-masthead><button id="guide-button" data-decoy></button></ytd-masthead>
            </tp-yt-app-drawer>
            <ytd-masthead><button id="guide-button" data-live></button></ytd-masthead>
            <div id="page-manager"></div>
          </ytd-app>`;
        const live = document.querySelector<HTMLElement>("[data-live]")!;
        const decoy = document.querySelector<HTMLElement>("[data-decoy]")!;
        const liveClick = vi.fn();
        const decoyClick = vi.fn();
        live.addEventListener("click", liveClick);
        decoy.addEventListener("click", decoyClick);

        reconcileGuide(guide({ surface: "drawer-only", presentation: "float" }));
        document.querySelector<HTMLElement>("[data-yt-tweaks-guide-scrim]")!.click();

        expect(liveClick).toHaveBeenCalledOnce();
        expect(decoyClick).not.toHaveBeenCalled();
    });

    it("falls back to attribute removal when the masthead has no hamburger", () => {
        document.body.innerHTML = `
          <ytd-app>
            <ytd-masthead guide-persistent-and-visible=""></ytd-masthead>
            <tp-yt-app-drawer id="guide" opened persistent></tp-yt-app-drawer>
          </ytd-app>`;
        reconcileGuide(guide({ surface: "drawer-only", presentation: "float" }));
        document.querySelector<HTMLElement>("[data-yt-tweaks-guide-scrim]")!.click();
        expect(document.querySelector("ytd-masthead")!.hasAttribute("guide-persistent-and-visible")).toBe(false);
        expect(document.querySelector("tp-yt-app-drawer#guide")!.hasAttribute("opened")).toBe(false);
    });

    it("does not create a scrim without a ytd-app host", () => {
        document.body.innerHTML = `<ytd-masthead></ytd-masthead>`;
        reconcileGuide(guide({ surface: "drawer-only", presentation: "float" }));
        expect(document.querySelector("[data-yt-tweaks-guide-scrim]")).toBeNull();
    });

    it("keeps a single scrim across repeated reconciles", () => {
        reconcileGuide(guide({ surface: "drawer-only", presentation: "float" }));
        reconcileGuide(guide({ surface: "drawer-only", presentation: "float" }));
        expect(document.querySelectorAll("[data-yt-tweaks-guide-scrim]")).toHaveLength(1);
    });
});

describe("reconcileGuide — pinned / hidden", () => {
    it("forces the drawer open with the marker", () => {
        reconcileGuide(guide({ surface: "drawer-only", presentation: "pinned" }));
        const masthead = document.querySelector("ytd-masthead")!;
        const drawer = document.querySelector("tp-yt-app-drawer#guide")!;
        const app = document.querySelector("ytd-app")!;
        expect(masthead.hasAttribute("guide-persistent-and-visible")).toBe(true);
        expect(drawer.hasAttribute("opened")).toBe(true);
        expect(drawer.hasAttribute("persistent")).toBe(true);
        expect(app.getAttribute("data-yt-tweaks-guide-forced")).toBe("open");
    });

    it("releases only the forced-open state when leaving pinned", () => {
        reconcileGuide(guide({ surface: "drawer-only", presentation: "pinned" }));
        reconcileGuide(guide({ surface: "drawer-only", presentation: "docked" }));
        expect(document.querySelector("ytd-masthead")!.hasAttribute("guide-persistent-and-visible")).toBe(false);
        expect(document.querySelector("ytd-app")!.hasAttribute("data-yt-tweaks-guide-forced")).toBe(false);
    });

    it("keeps a natively open guide when leaving pinned", () => {
        const masthead = document.querySelector("ytd-masthead")!;
        const drawer = document.querySelector("tp-yt-app-drawer#guide")!;
        masthead.setAttribute("guide-persistent-and-visible", "");
        drawer.setAttribute("opened", "");
        drawer.setAttribute("persistent", "");

        reconcileGuide(guide({ surface: "drawer-only", presentation: "pinned" }));
        expect(document.querySelector("ytd-app")!.getAttribute("data-yt-tweaks-guide-forced")).toBe("open-existing");

        reconcileGuide(guide({ surface: "drawer-only", presentation: "docked" }));
        expect(masthead.hasAttribute("guide-persistent-and-visible")).toBe(true);
        expect(document.querySelector("ytd-app")!.hasAttribute("data-yt-tweaks-guide-forced")).toBe(false);
    });

    it("forces the drawer closed for surface=hidden", () => {
        const masthead = document.querySelector("ytd-masthead")!;
        masthead.setAttribute("guide-persistent-and-visible", "");
        reconcileGuide(guide({ surface: "hidden" }));
        expect(masthead.hasAttribute("guide-persistent-and-visible")).toBe(false);
        expect(document.querySelector("ytd-app")!.getAttribute("data-yt-tweaks-guide-forced")).toBe("closed-existing");
    });

    it("restores a natively open guide when leaving hidden", () => {
        const masthead = document.querySelector("ytd-masthead")!;
        const drawer = document.querySelector("tp-yt-app-drawer#guide")!;
        masthead.setAttribute("guide-persistent-and-visible", "");
        drawer.setAttribute("opened", "");
        drawer.setAttribute("persistent", "");

        reconcileGuide(guide({ surface: "hidden" }));
        expect(masthead.hasAttribute("guide-persistent-and-visible")).toBe(false);

        reconcileGuide(guide({ surface: "standard" }));
        expect(masthead.hasAttribute("guide-persistent-and-visible")).toBe(true);
        expect(drawer.hasAttribute("opened")).toBe(true);
    });

    it("leaves open-existing untouched when releasing the forced state", () => {
        const app = document.querySelector("ytd-app")!;
        const masthead = document.querySelector("ytd-masthead")!;
        const drawer = document.querySelector("tp-yt-app-drawer#guide")!;
        app.setAttribute("data-yt-tweaks-guide-forced", "open-existing");
        masthead.setAttribute("guide-persistent-and-visible", "");
        drawer.setAttribute("opened", "");
        drawer.setAttribute("persistent", "");

        reconcileGuide(guide({ surface: "standard" }));

        expect(masthead.hasAttribute("guide-persistent-and-visible")).toBe(true);
        expect(drawer.hasAttribute("opened")).toBe(true);
        expect(app.hasAttribute("data-yt-tweaks-guide-forced")).toBe(false);
    });

    it("restores nothing for a closed forced state", () => {
        const app = document.querySelector("ytd-app")!;
        const masthead = document.querySelector("ytd-masthead")!;
        const drawer = document.querySelector("tp-yt-app-drawer#guide")!;
        app.setAttribute("data-yt-tweaks-guide-forced", "closed");

        reconcileGuide(guide({ surface: "standard" }));

        expect(masthead.hasAttribute("guide-persistent-and-visible")).toBe(false);
        expect(drawer.hasAttribute("opened")).toBe(false);
        expect(app.hasAttribute("data-yt-tweaks-guide-forced")).toBe(false);
    });

    it("tears everything down when the guide feature is disabled", () => {
        const app = document.querySelector("ytd-app")!;
        reconcileGuide(guide({ surface: "drawer-only", presentation: "pinned" }));
        expect(app.getAttribute("data-yt-tweaks-guide-forced")).toBe("open");

        reconcileGuide(guide({ enabled: false }));

        expect(app.hasAttribute("data-yt-tweaks-guide-forced")).toBe(false);
        expect(document.querySelector("ytd-masthead")!.hasAttribute("guide-persistent-and-visible")).toBe(false);
    });
});

describe("reconcileGuide — expander guard", () => {
    function addRenderer(id: string, href: string | null): { renderer: HTMLElement; click: ReturnType<typeof vi.fn> } {
        const renderer = document.createElement("ytd-guide-collapsible-entry-renderer");
        renderer.id = id;
        const entry = document.createElement("ytd-guide-entry-renderer");
        entry.id = "expander-item";
        const anchor = document.createElement("a");
        if (href) anchor.setAttribute("href", href);
        const click = vi.fn();
        anchor.addEventListener("click", (e) => {
            e.preventDefault();
            click();
        });
        entry.appendChild(anchor);
        renderer.appendChild(entry);
        document.querySelector("tp-yt-app-drawer#guide")!.appendChild(renderer);
        return { renderer, click };
    }

    it("clicks an inline expander once", () => {
        const { click } = addRenderer("inline", null);
        reconcileGuide(guide({ surface: "standard", showMoreDefault: true }));
        reconcileGuide(guide({ surface: "standard", showMoreDefault: true }));
        expect(click).toHaveBeenCalledOnce();
    });

    it("never clicks a navigational expander", () => {
        const { click } = addRenderer("nav", "/feed/channels");
        reconcileGuide(guide({ surface: "standard", showMoreDefault: true }));
        expect(click).not.toHaveBeenCalled();
    });

    it("collapses only sections the extension expanded", () => {
        const renderer = document.createElement("ytd-guide-collapsible-entry-renderer");
        renderer.id = "expanded";
        renderer.setAttribute("data-yt-tweaks-guide-expanded", "");
        const entry = document.createElement("ytd-guide-entry-renderer");
        entry.id = "collapser-item";
        const closer = document.createElement("a");
        const click = vi.fn();
        closer.addEventListener("click", (e) => {
            e.preventDefault();
            click();
        });
        entry.appendChild(closer);
        renderer.appendChild(entry);
        document.querySelector("tp-yt-app-drawer#guide")!.appendChild(renderer);

        reconcileGuide(guide({ surface: "standard", showMoreDefault: false }));
        expect(click).toHaveBeenCalledOnce();
        expect(renderer.hasAttribute("data-yt-tweaks-guide-expanded")).toBe(false);
    });

    it("rate-limits repeated collapse clicks", () => {
        vi.useFakeTimers();
        const renderer = document.createElement("ytd-guide-collapsible-entry-renderer");
        renderer.id = "rate-limited";
        renderer.setAttribute("data-yt-tweaks-guide-expanded", "");
        const entry = document.createElement("ytd-guide-entry-renderer");
        entry.id = "collapser-item";
        const closer = document.createElement("a");
        const click = vi.fn();
        closer.addEventListener("click", (e) => {
            e.preventDefault();
            click();
        });
        entry.appendChild(closer);
        renderer.appendChild(entry);
        document.querySelector("tp-yt-app-drawer#guide")!.appendChild(renderer);

        reconcileGuide(guide({ surface: "standard", showMoreDefault: false }));
        expect(click).toHaveBeenCalledOnce();

        // * A re-render re-adds the marker; the debounce must suppress a second collapse.
        renderer.setAttribute("data-yt-tweaks-guide-expanded", "");
        reconcileGuide(guide({ surface: "standard", showMoreDefault: false }));
        expect(click).toHaveBeenCalledOnce();
        expect(renderer.hasAttribute("data-yt-tweaks-guide-expanded")).toBe(true);

        vi.advanceTimersByTime(1000);
        reconcileGuide(guide({ surface: "standard", showMoreDefault: false }));
        expect(click).toHaveBeenCalledTimes(2);
    });
});

describe("reconcileGuide — reorder", () => {
    function sectionOrder(): string[] {
        return Array.from(document.querySelectorAll("#sections > ytd-guide-section-renderer")).map((el) => el.id);
    }
    function entryOrder(): string[] {
        return Array.from(document.querySelectorAll("#sec-main #items > ytd-guide-entry-renderer")).map((el) => el.id);
    }

    it("reorders groups and entries once", () => {
        const g = guide({
            surface: "standard",
            entries: {
                hidden: {},
                order: ["home", "history"],
                groups: { hidden: {}, order: ["subscriptions", "main"] },
            },
        });
        reconcileGuide(g);
        expect(sectionOrder()).toEqual(["sec-subs", "sec-main"]);
        expect(entryOrder()).toEqual(["e-home", "e-history"]);

        const spy = vi.spyOn(Element.prototype, "insertBefore");
        reconcileGuide(g);
        expect(spy).not.toHaveBeenCalled();
        spy.mockRestore();
    });

    it("restores the original order on dispose", () => {
        reconcileGuide(
            guide({
                surface: "standard",
                entries: {
                    hidden: {},
                    order: ["home", "history"],
                    groups: { hidden: {}, order: ["subscriptions", "main"] },
                },
            }),
        );
        disposeGuide();
        expect(sectionOrder()).toEqual(["sec-main", "sec-subs"]);
        expect(entryOrder()).toEqual(["e-history", "e-home"]);
    });
});

describe("reconcileGuide — open on start", () => {
    const AUTO_OPEN_KEY = "ytTweaksGuideOpenOnStart";

    function openOnStart(overrides: Partial<GuideSettings> = {}): GuideSettings {
        return guide({
            surface: "drawer-only",
            presentation: "docked",
            launcher: "native",
            openOnStart: true,
            ...overrides,
        });
    }

    function buttonClickSpy(): { button: HTMLElement; click: ReturnType<typeof vi.fn> } {
        const button = document.querySelector<HTMLElement>("ytd-masthead #guide-button")!;
        const click = vi.fn();
        button.addEventListener("click", click);
        return { button, click };
    }

    beforeEach(() => {
        sessionStorage.clear();
        vi.useFakeTimers();
    });

    afterEach(() => {
        sessionStorage.clear();
        vi.restoreAllMocks();
    });

    it("clicks the native hamburger once after the delay", () => {
        const { click } = buttonClickSpy();
        reconcileGuide(openOnStart());
        expect(click).not.toHaveBeenCalled();

        vi.advanceTimersByTime(600);
        expect(click).toHaveBeenCalledOnce();
    });

    it("skips when this session already opened the guide", () => {
        const { click } = buttonClickSpy();
        sessionStorage.setItem(AUTO_OPEN_KEY, "1");

        reconcileGuide(openOnStart());
        vi.advanceTimersByTime(600);

        expect(click).not.toHaveBeenCalled();
    });

    it("skips pinned and standard surfaces", () => {
        const { click } = buttonClickSpy();

        reconcileGuide(openOnStart({ presentation: "pinned" }));
        vi.advanceTimersByTime(600);
        expect(click).not.toHaveBeenCalled();

        reconcileGuide(openOnStart({ surface: "standard" }));
        vi.advanceTimersByTime(600);
        expect(click).not.toHaveBeenCalled();
    });

    it("re-resolves and skips when the drawer disappears", () => {
        const { click } = buttonClickSpy();
        reconcileGuide(openOnStart());

        document.querySelector("tp-yt-app-drawer#guide")!.remove();
        vi.advanceTimersByTime(600);

        expect(click).not.toHaveBeenCalled();
    });

    it("re-resolves and skips when the drawer is already open", () => {
        const { click } = buttonClickSpy();
        reconcileGuide(openOnStart());

        document.querySelector("tp-yt-app-drawer#guide")!.setAttribute("opened", "");
        vi.advanceTimersByTime(600);

        expect(click).not.toHaveBeenCalled();
    });

    it("re-resolves and skips when the plan became pinned", () => {
        const { click } = buttonClickSpy();
        const g = openOnStart();
        reconcileGuide(g);

        g.presentation = "pinned";
        vi.advanceTimersByTime(600);

        expect(click).not.toHaveBeenCalled();
    });

    it("re-resolves and skips when the hamburger is gone", () => {
        const { button, click } = buttonClickSpy();
        reconcileGuide(openOnStart());

        button.remove();
        vi.advanceTimersByTime(600);

        expect(click).not.toHaveBeenCalled();
    });

    it("still opens once when sessionStorage rejects the write", () => {
        const { click } = buttonClickSpy();
        vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
            throw new Error("storage blocked");
        });

        expect(() => reconcileGuide(openOnStart())).not.toThrow();
        vi.advanceTimersByTime(600);

        expect(click).toHaveBeenCalledOnce();
    });
});
