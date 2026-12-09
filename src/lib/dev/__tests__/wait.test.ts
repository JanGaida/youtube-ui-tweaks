// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { evaluateRequires, settle, waitFor, waitForRequires } from "../fixtures/wait.js";

/**
 * Readiness contract tests — guards, selector polling and the quiet-window settle that replaced
 * the old fixed 1 s post-navigation delay.
 */

beforeEach(() => {
    document.body.innerHTML = "";
});

describe("evaluateRequires", () => {
    it("passes when the selector reaches the minimum count", () => {
        document.body.innerHTML = '<div class="card"></div><div class="card"></div>';
        expect(evaluateRequires(document, [{ selector: ".card", label: "cards" }])).toEqual([]);
        expect(evaluateRequires(document, [{ selector: ".card", minCount: 2, label: "cards" }])).toEqual([]);
    });

    it("reports unmet guards with the observed count", () => {
        document.body.innerHTML = '<div class="card"></div>';
        const unmet = evaluateRequires(document, [
            { selector: ".card", minCount: 3, label: "drei Karten" },
            { selector: "#avatar-btn", label: "eingeloggt" },
        ]);
        expect(unmet).toHaveLength(2);
        expect(unmet[0]).toContain("drei Karten");
        expect(unmet[0]).toContain("erwartet >= 3");
        expect(unmet[1]).toContain("#avatar-btn: 0");
    });

    it("supports an upper bound (logged-out variant)", () => {
        document.body.innerHTML = '<button id="avatar-btn"></button>';
        expect(
            evaluateRequires(document, [{ selector: "#avatar-btn", maxCount: 0, label: "ausgeloggt" }]),
        ).toHaveLength(1);
        document.body.innerHTML = "";
        expect(evaluateRequires(document, [{ selector: "#avatar-btn", maxCount: 0, label: "ausgeloggt" }])).toEqual([]);
    });
});

describe("waitForRequires", () => {
    it("passes immediately without guards", async () => {
        await expect(waitForRequires(document, [], 50)).resolves.toEqual([]);
    });

    it("waits for a late-rendering guard element", async () => {
        setTimeout(() => {
            document.body.innerHTML = '<button id="avatar-btn"></button>';
        }, 30);
        await expect(
            waitForRequires(document, [{ selector: "#avatar-btn", label: "eingeloggt" }], 1000, 10),
        ).resolves.toEqual([]);
    });

    it("returns the unmet labels after the timeout", async () => {
        const unmet = await waitForRequires(document, [{ selector: "#avatar-btn", label: "eingeloggt" }], 60, 10);
        expect(unmet).toHaveLength(1);
        expect(unmet[0]).toContain("eingeloggt");
    });
});

describe("waitFor", () => {
    it("resolves true when the element appears before the timeout", async () => {
        setTimeout(() => {
            document.body.innerHTML = '<div class="late"></div>';
        }, 20);
        await expect(waitFor(document, { selector: ".late", minCount: 1, timeoutMs: 500 }, 10)).resolves.toBe(true);
    });

    it("resolves true immediately when already matched", async () => {
        document.body.innerHTML = '<div class="now"></div>';
        await expect(waitFor(document, { selector: ".now", timeoutMs: 50 }, 10)).resolves.toBe(true);
    });

    it("resolves false on timeout", async () => {
        await expect(waitFor(document, { selector: ".never", timeoutMs: 40 }, 10)).resolves.toBe(false);
    });

    it("honours minCount", async () => {
        document.body.innerHTML = '<div class="item"></div>';
        setTimeout(() => {
            document.body.insertAdjacentHTML("beforeend", '<div class="item"></div>');
        }, 20);
        await expect(waitFor(document, { selector: ".item", minCount: 2, timeoutMs: 500 }, 10)).resolves.toBe(true);
    });
});

describe("settle", () => {
    it("resolves immediately without roots or with a zero quiet window", async () => {
        await expect(settle([], 50)).resolves.toBe(true);
        const root = document.createElement("div");
        await expect(settle([root], 0)).resolves.toBe(true);
    });

    it("waits for a quiet window after mutations", async () => {
        const root = document.createElement("div");
        document.body.append(root);
        setTimeout(() => root.append(document.createElement("span")), 20);
        await expect(settle([root], 40, 1000)).resolves.toBe(true);
    });

    it("times out on constant mutation", async () => {
        const root = document.createElement("div");
        document.body.append(root);
        const timer = setInterval(() => root.append(document.createElement("span")), 10);
        try {
            await expect(settle([root], 50, 80)).resolves.toBe(false);
        } finally {
            clearInterval(timer);
        }
    });
});
