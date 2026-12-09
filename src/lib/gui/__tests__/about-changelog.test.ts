import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { changelogFor, decodeChangelog, formatReleaseDate, parseChangelog, releaseCounts } from "../about-changelog";

// * Sample mirrors the real release-please format (CHANGELOG.md), including the
//   inline link/bold/code markdown the About tab renders as structured nodes.
const SAMPLE = [
    "# Changelog",
    "",
    "## [1.2.0](https://github.com/JanGaida/youtube-ui-tweaks/compare/a...b) (2026-10-26)",
    "",
    "### Features",
    "",
    "* **about:** embed the changelog ([#6](https://github.com/JanGaida/youtube-ui-tweaks/issues/6)) ([bf72baf](https://github.com/JanGaida/youtube-ui-tweaks/commit/bf72baf))",
    "",
    "### Bug Fixes",
    "",
    "* **gui:** pin the sidebar ([#7](https://github.com/JanGaida/youtube-ui-tweaks/issues/7)) ([5f38e0e](https://github.com/JanGaida/youtube-ui-tweaks/commit/5f38e0e))",
    "",
    "## [1.1.0](https://github.com/JanGaida/youtube-ui-tweaks/compare/x...y) (2026-10-25)",
    "",
    "### Bug Fixes",
    "",
    "* **about:** read `GM_info` version ([f9b2421](https://github.com/JanGaida/youtube-ui-tweaks/commit/f9b2421))",
    "* plain `code` and **bold** tail",
    "",
    "### Custom Section",
    "",
    "* loose note",
    "",
].join("\n");

/** Reads a repo-root file relative to this test file (tests run from `src/lib/gui/__tests__`). */
function readRepoFile(relative: string): string {
    return readFileSync(fileURLToPath(new URL(`../../../../${relative}`, import.meta.url)), "utf8");
}

describe("parseChangelog", () => {
    it("parses releases newest-first with typed groups and scopes", () => {
        expect(parseChangelog(SAMPLE)).toEqual([
            {
                version: "1.2.0",
                date: "2026-10-26",
                groups: [
                    {
                        type: "feat",
                        label: null,
                        items: [
                            {
                                scope: "about",
                                nodes: [
                                    { kind: "text", text: "embed the changelog (" },
                                    {
                                        kind: "link",
                                        text: "#6",
                                        href: "https://github.com/JanGaida/youtube-ui-tweaks/issues/6",
                                    },
                                    { kind: "text", text: ") (" },
                                    {
                                        kind: "link",
                                        text: "bf72baf",
                                        href: "https://github.com/JanGaida/youtube-ui-tweaks/commit/bf72baf",
                                    },
                                    { kind: "text", text: ")" },
                                ],
                            },
                        ],
                    },
                    {
                        type: "fix",
                        label: null,
                        items: [
                            {
                                scope: "gui",
                                nodes: [
                                    { kind: "text", text: "pin the sidebar (" },
                                    {
                                        kind: "link",
                                        text: "#7",
                                        href: "https://github.com/JanGaida/youtube-ui-tweaks/issues/7",
                                    },
                                    { kind: "text", text: ") (" },
                                    {
                                        kind: "link",
                                        text: "5f38e0e",
                                        href: "https://github.com/JanGaida/youtube-ui-tweaks/commit/5f38e0e",
                                    },
                                    { kind: "text", text: ")" },
                                ],
                            },
                        ],
                    },
                ],
            },
            {
                version: "1.1.0",
                date: "2026-10-25",
                groups: [
                    {
                        type: "fix",
                        label: null,
                        items: [
                            {
                                scope: "about",
                                nodes: [
                                    { kind: "text", text: "read " },
                                    { kind: "code", text: "GM_info" },
                                    { kind: "text", text: " version (" },
                                    {
                                        kind: "link",
                                        text: "f9b2421",
                                        href: "https://github.com/JanGaida/youtube-ui-tweaks/commit/f9b2421",
                                    },
                                    { kind: "text", text: ")" },
                                ],
                            },
                            {
                                scope: null,
                                nodes: [
                                    { kind: "text", text: "plain " },
                                    { kind: "code", text: "code" },
                                    { kind: "text", text: " and " },
                                    { kind: "strong", text: "bold" },
                                    { kind: "text", text: " tail" },
                                ],
                            },
                        ],
                    },
                    {
                        type: "other",
                        label: "Custom Section",
                        items: [{ scope: null, nodes: [{ kind: "text", text: "loose note" }] }],
                    },
                ],
            },
        ]);
    });

    it("parses the real project changelog shape (CRLF line endings)", () => {
        const crlf = SAMPLE.split("\n").join("\r\n");
        expect(parseChangelog(crlf)).toHaveLength(2);
        expect(parseChangelog(crlf)[0].version).toBe("1.2.0");
    });

    it("drops empty groups and tolerates unknown markdown lines", () => {
        expect(parseChangelog("")).toEqual([]);
        expect(parseChangelog("# Changelog\n\nSome free prose\n\n> quote")).toEqual([]);
        expect(parseChangelog("## [1.0.0](x) (2026-01-01)\n\n### Features\n\nplain prose")).toEqual([
            { version: "1.0.0", date: "2026-01-01", groups: [] },
        ]);
    });

    it("splits plain and bold scopes, ignoring URL schemes", () => {
        const entries = parseChangelog(
            "## [1.0.0](x) (2026-01-01)\n\n### Bug Fixes\n\n* gui: plain scope\n* http://example.com: not a scope",
        );
        const items = entries[0].groups[0].items;
        expect(items[0].scope).toBe("gui");
        expect(items[0].nodes).toEqual([{ kind: "text", text: "plain scope" }]);
        expect(items[1].scope).toBeNull();
    });

    it("renders unsafe link targets as plain text", () => {
        const entries = parseChangelog(
            "## [1.0.0](x) (2026-01-01)\n\n### Bug Fixes\n\n* see [bad](javascript:alert) and [proto](//evil.test) and [back](/\\evil.test)",
        );
        const nodes = entries[0].groups[0].items[0].nodes;
        expect(nodes.filter((node) => node.kind === "link")).toHaveLength(0);
        expect(nodes).toEqual([
            { kind: "text", text: "see " },
            { kind: "text", text: "bad" },
            { kind: "text", text: " and " },
            { kind: "text", text: "proto" },
            { kind: "text", text: " and " },
            { kind: "text", text: "back" },
        ]);
    });

    // ! Never pin a release literal here: release-please bumps CHANGELOG.md and the
    //   userscript `@version` marker in one commit (ADR 0008), and CI runs on that very
    //   release PR. The newest entry must match the shipped header instead (ADR 0010).
    it("parses the checked-in CHANGELOG.md and matches the shipped @version", () => {
        const entries = parseChangelog(readRepoFile("CHANGELOG.md"));
        expect(entries.length).toBeGreaterThanOrEqual(1);
        expect(entries[0].version).toMatch(/^\d+\.\d+\.\d+$/);

        const headerVersion =
            readRepoFile("vite.config.ts").match(/version:\s*"([^"]+)",?\s*\/\/ x-release-please-version/)?.[1] ?? "";
        expect(headerVersion).toMatch(/^\d+\.\d+\.\d+$/);
        expect(entries[0].version).toBe(headerVersion);

        const hasCommitLink = entries[0].groups.some((group) =>
            group.items.some((item) =>
                item.nodes.some((node) => node.kind === "link" && node.href.includes("/commit/")),
            ),
        );
        expect(hasCommitLink).toBe(true);
    });
});

describe("releaseCounts", () => {
    const [latest, older] = parseChangelog(SAMPLE);

    it("counts items per type in the stable counter order", () => {
        expect(releaseCounts(latest)).toEqual([
            { type: "feat", count: 1 },
            { type: "fix", count: 1 },
        ]);
        expect(releaseCounts(older)).toEqual([
            { type: "fix", count: 2 },
            { type: "other", count: 1 },
        ]);
    });
});

describe("formatReleaseDate", () => {
    it("formats ISO dates for the GUI locale", () => {
        expect(formatReleaseDate("2026-10-26", "en-US")).toBe("Oct 26, 2026");
        expect(formatReleaseDate("2026-10-26", "de-DE")).toContain("2026");
    });

    it("returns the raw value for an invalid date", () => {
        expect(formatReleaseDate("not-a-date", "en-US")).toBe("not-a-date");
    });
});

describe("decodeChangelog", () => {
    // * Mirrors the vite.config.ts encode step (Buffer base64, CRLF-normalized) so the
    //   bundle roundtrip is covered: encode here, decode in the parser consumer.
    function encodeLikeViteConfig(markdown: string): string {
        return Buffer.from(markdown.replace(/\r\n/g, "\n"), "utf-8").toString("base64");
    }

    it("round-trips the release-please markdown through base64", () => {
        const decoded = decodeChangelog(encodeLikeViteConfig(SAMPLE));
        expect(parseChangelog(decoded)).toEqual(parseChangelog(SAMPLE));
    });

    it("survives non-ASCII content (arrows, umlauts)", () => {
        const decoded = decodeChangelog(encodeLikeViteConfig("→ Beschreibung mit ü and é"));
        expect(decoded).toBe("→ Beschreibung mit ü and é");
    });
});

describe("changelogFor", () => {
    const entries = parseChangelog(SAMPLE);

    it("returns the matching entry for a known version", () => {
        expect(changelogFor(entries, "1.1.0")).toBe(entries[1]);
    });

    it("falls back to the newest entry for a foreign version (e2e stub)", () => {
        expect(changelogFor(entries, "0.0.0-polyfill")).toBe(entries[0]);
        expect(changelogFor([], "1.1.1")).toBeUndefined();
    });
});
