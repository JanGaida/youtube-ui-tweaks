// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import { CAPTURE_HASH_RE, CAPTURE_HINT_ID, hasCaptureRequest, showProdCaptureHint } from "../capture-launcher";

const TOKEN = "e14e0c8775fa2c9778d7ff56908ba408";

describe("capture-launcher hash", () => {
    it("matches the launcher hash written by fixtures-capture.mjs", () => {
        const hash = `#yt-tweaks-capture=4175.${TOKEN}`;
        expect(hasCaptureRequest(hash)).toBe(true);
        const match = hash.match(CAPTURE_HASH_RE);
        expect(match?.[1]).toBe("4175");
        expect(match?.[2]).toBe(TOKEN);
    });

    it("accepts 1-5 digit ports and 16-64 hex tokens", () => {
        expect(hasCaptureRequest(`#yt-tweaks-capture=1.${"a".repeat(16)}`)).toBe(true);
        expect(hasCaptureRequest(`#yt-tweaks-capture=65535.${"f".repeat(64)}`)).toBe(true);
    });

    it("ignores hashes that are not launcher requests", () => {
        const cases = [
            "",
            "#",
            "#foo",
            "#yt-tweaks-capture=",
            `#yt-tweaks-capture=4175.${TOKEN.slice(0, 8)}`,
            `#yt-tweaks-capture=4175.${TOKEN.slice(0, 63)}Z`,
            `#yt-tweaks-capture=1234567.${TOKEN}`,
        ];
        for (const hash of cases) expect(hasCaptureRequest(hash)).toBe(false);
    });
});

describe("prod capture hint", () => {
    afterEach(() => {
        document.getElementById(CAPTURE_HINT_ID)?.remove();
        vi.restoreAllMocks();
    });

    it("renders one visible banner with the install commands", () => {
        const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
        showProdCaptureHint();
        const el = document.getElementById(CAPTURE_HINT_ID);
        expect(el).not.toBeNull();
        expect(el?.getAttribute("role")).toBe("alert");
        expect(el?.style.position).toBe("fixed");
        expect(el?.textContent).toContain("prod build");
        expect(el?.textContent).toContain("npm run build:dev && npm run install:dev");
        expect(consoleError).toHaveBeenCalledOnce();
    });

    it("is idempotent", () => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        showProdCaptureHint();
        showProdCaptureHint();
        expect(document.querySelectorAll(`#${CAPTURE_HINT_ID}`)).toHaveLength(1);
    });
});
