/**
 * Parser for the release-please-generated CHANGELOG.md embedded via `__CHANGELOG_B64__`
 * (see vite.config.ts, ADR 0010/design-contracts.md).
 *
 * Pure + node-env testable: `npm run test` covers it without a browser, the About tab
 * consumes the parsed result at runtime (AboutTab.svelte).
 *
 * ! No HTML is produced here: inline markdown becomes structured nodes so the Svelte
 *   template can render it without `{@html}` (Trusted Types, design-contracts.md).
 * ! Parses the actual release-please format, not arbitrary markdown:
 *   `## [1.1.1](compare-url) (2026-10-25)` sections with `### Group` headers and
 *   `* **scope:** message` bullets. Unknown lines are skipped — forward-compatible.
 */

import { decodeText } from "../core/encoding";

export type ChangelogType = "feat" | "fix" | "perf" | "revert" | "docs" | "other";

/** Inline markdown rendered declaratively — never as an HTML string. */
export type InlineNode =
    | { kind: "text"; text: string }
    | { kind: "strong"; text: string }
    | { kind: "code"; text: string }
    | { kind: "link"; text: string; href: string };

export interface ChangelogItem {
    scope: string | null;
    nodes: InlineNode[];
}

export interface ChangelogGroup {
    type: ChangelogType;
    /** Original section title for `other` groups; `null` for known types. */
    label: string | null;
    items: ChangelogItem[];
}

export interface ChangelogEntry {
    version: string;
    date: string | null;
    groups: ChangelogGroup[];
}

export interface ChangelogCount {
    type: ChangelogType;
    count: number;
}

/** `## [1.1.1](…/compare/… ) (2026-10-25)` */
const HEADING_RE = /^## \[(.+?)\].*?\((\d{4}-\d{2}-\d{2})\)/;
/** `### Bug Fixes` */
const GROUP_RE = /^### (.+)$/;
/** `* **scope:** message` */
const BULLET_RE = /^\* (.+)$/;

/** release-please section titles → known type; anything else becomes `other`. */
const SECTION_TYPES: Readonly<Record<string, ChangelogType>> = {
    features: "feat",
    "bug fixes": "fix",
    "performance improvements": "perf",
    reverts: "revert",
    documentation: "docs",
};

/** Stable order for header counters (independent of document order). */
const COUNT_ORDER: readonly ChangelogType[] = ["feat", "fix", "perf", "revert", "docs", "other"];

/** One pass over the inline markdown subset: code, bold, links. */
const INLINE_RE = /`([^`]+)`|\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)]+)\)/g;

/** `token:` prefixes that are URL/protocol schemes, never release scopes. */
const SCOPE_SCHEMES = new Set(["http", "https", "mailto", "ftp", "javascript", "data"]);

/**
 * Returns a URL safe to place in an `href`, or `null` when the target is not a plain
 * http(s) / same-origin reference. Rejected targets render as plain text.
 */
function safeHref(url: string): string | null {
    const trimmed = url.trim();
    // * Backslashes are another off-origin bypass (`/\evil.com`) — reject any.
    if (trimmed.includes("\\")) return null;
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    // * Reject protocol-relative `//host`: it would escape to an external origin.
    if (trimmed.startsWith("//")) return null;
    // * A single leading slash stays same-origin; `./` and `#` are safe.
    if (/^[./#]/.test(trimmed)) return trimmed;
    return null;
}

/** Splits an optional leading `scope: ` / `**scope:** ` token from a bullet. */
function splitScope(raw: string): { scope: string | null; text: string } {
    const bold = raw.match(/^\*\*([A-Za-z0-9][\w.-]{0,31}):\*\*\s+(.+)$/);
    const plain = raw.match(/^([A-Za-z0-9][\w.-]{0,31}):\s+(.+)$/);
    const match = bold ?? plain;
    if (!match) return { scope: null, text: raw };
    const token = match[1];
    if (SCOPE_SCHEMES.has(token.toLowerCase())) return { scope: null, text: raw };
    if (match[2].startsWith("//")) return { scope: null, text: raw };
    return { scope: token, text: match[2] };
}

/** Parses inline markdown into renderable nodes, keeping text spacing intact. */
function parseInline(raw: string): InlineNode[] {
    const nodes: InlineNode[] = [];
    let last = 0;
    INLINE_RE.lastIndex = 0;

    let match: RegExpExecArray | null;
    while ((match = INLINE_RE.exec(raw))) {
        if (match.index > last) nodes.push({ kind: "text", text: raw.slice(last, match.index) });
        const [whole, code, strong, linkText, href] = match;
        if (code !== undefined) {
            nodes.push({ kind: "code", text: code });
        } else if (strong !== undefined) {
            nodes.push({ kind: "strong", text: strong });
        } else if (linkText !== undefined && href !== undefined) {
            const safe = safeHref(href);
            nodes.push(safe === null ? { kind: "text", text: linkText } : { kind: "link", text: linkText, href: safe });
        }
        last = match.index + whole.length;
    }
    if (last < raw.length) nodes.push({ kind: "text", text: raw.slice(last) });
    return nodes.length > 0 ? nodes : [{ kind: "text", text: raw }];
}

export function parseChangelog(markdown: string): ChangelogEntry[] {
    const entries: ChangelogEntry[] = [];
    let current: ChangelogEntry | null = null;
    let group: ChangelogGroup | null = null;

    const finishGroup = (): void => {
        if (current !== null && group !== null && group.items.length === 0) {
            const index = current.groups.indexOf(group);
            if (index >= 0) current.groups.splice(index, 1);
        }
        group = null;
    };

    for (const line of markdown.split(/\r?\n/)) {
        const heading = line.match(HEADING_RE);
        if (heading) {
            finishGroup();
            current = { version: heading[1].trim(), date: heading[2], groups: [] };
            entries.push(current);
            continue;
        }
        if (!current) continue;

        const groupMatch = line.match(GROUP_RE);
        if (groupMatch) {
            finishGroup();
            const title = groupMatch[1].trim();
            const type = SECTION_TYPES[title.toLowerCase()] ?? "other";
            group = { type, label: type === "other" ? title : null, items: [] };
            current.groups.push(group);
            continue;
        }

        const bullet = line.match(BULLET_RE);
        if (bullet) {
            if (group !== null) {
                const { scope, text } = splitScope(bullet[1]);
                group.items.push({ scope, nodes: parseInline(text) });
            }
            continue;
        }
    }
    finishGroup();
    return entries;
}

/**
 * Decodes the BASE64-encoded `__CHANGELOG_B64__` literal (ADR 0010) back into the
 * markdown text — `atob` + `TextDecoder` so non-ASCII content (arrows, umlauts)
 * survives the browser-native decode.
 */
export function decodeChangelog(encoded: string): string {
    return decodeText(encoded);
}

/**
 * Entry for an installed version — falls back to the newest entry for foreign or
 * placeholder versions (e.g. the e2e GM_info stub), so the About tab never renders
 * an empty changelog. `entries` are newest-first (release-please format).
 */
export function changelogFor(entries: ChangelogEntry[], version: string): ChangelogEntry | undefined {
    return entries.find((entry) => entry.version === version) ?? entries[0];
}

/** Per-type item totals in the stable counter order (only types with items). */
export function releaseCounts(entry: ChangelogEntry): ChangelogCount[] {
    const totals = new Map<ChangelogType, number>();
    for (const group of entry.groups) {
        totals.set(group.type, (totals.get(group.type) ?? 0) + group.items.length);
    }
    return COUNT_ORDER.filter((type) => (totals.get(type) ?? 0) > 0).map((type) => ({
        type,
        count: totals.get(type) ?? 0,
    }));
}

/** Locale-aware release date (`2026-11-13` → `13. Nov. 2026` / `Nov 13, 2026`). */
export function formatReleaseDate(date: string, locale: string): string {
    try {
        const parsed = new Date(`${date}T00:00:00Z`);
        if (Number.isNaN(parsed.getTime())) return date;
        return new Intl.DateTimeFormat(locale, {
            day: "numeric",
            month: "short",
            year: "numeric",
            timeZone: "UTC",
        }).format(parsed);
    } catch {
        return date;
    }
}
