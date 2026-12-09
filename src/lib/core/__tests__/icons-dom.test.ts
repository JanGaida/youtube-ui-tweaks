// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { createSvgIcon } from "../icons-dom";

/**
 * Trusted-Types-safe SVG construction — the core counterpart to the Svelte <Icon>.
 * Built entirely with createElementNS (no innerHTML), so YouTube's CSP cannot block it.
 */

describe("createSvgIcon", () => {
    it("builds an SVG with a single path child", () => {
        const svg = createSvgIcon("M4 4h16v16H4z");

        expect(svg.namespaceURI).toBe("http://www.w3.org/2000/svg");
        expect(svg.getAttribute("viewBox")).toBe("0 0 24 24");
        expect(svg.getAttribute("aria-hidden")).toBe("true");
        expect(svg.getAttribute("focusable")).toBe("false");

        const paths = svg.querySelectorAll("path");
        expect(paths).toHaveLength(1);
        expect(paths[0].getAttribute("d")).toBe("M4 4h16v16H4z");
    });

    it("applies the size option to width and height", () => {
        const svg = createSvgIcon("M0 0", { size: 18 });
        expect(svg.getAttribute("width")).toBe("18");
        expect(svg.getAttribute("height")).toBe("18");
    });

    it("adds the full stroke presentation set when strokeWidth is given", () => {
        const path = createSvgIcon("M0 0", { strokeWidth: "2" }).querySelector("path")!;
        expect(path.getAttribute("fill")).toBe("none");
        expect(path.getAttribute("stroke")).toBe("currentColor");
        expect(path.getAttribute("stroke-width")).toBe("2");
        expect(path.getAttribute("stroke-linecap")).toBe("round");
        expect(path.getAttribute("stroke-linejoin")).toBe("round");
    });

    it("keeps the path unstyled without strokeWidth", () => {
        const svg = createSvgIcon("M0 0");
        const path = svg.querySelector("path")!;
        expect(svg.getAttribute("width")).toBeNull();
        expect(svg.getAttribute("height")).toBeNull();
        expect(path.getAttribute("fill")).toBeNull();
        expect(path.getAttribute("stroke")).toBeNull();
        expect(path.getAttribute("stroke-width")).toBeNull();
    });
});
