// ─────────────────────────────────────────────────────────────────────────────
// MARK: Palette search — pure settings-key matching helpers
// ─────────────────────────────────────────────────────────────────────────────
// * Keys stay section-discovery metadata unless a token is an exact full key or a
//   catalog-wide unique final segment; only then does the palette target a field row.
// ! Paths never enter the field haystack, so a namespace token ("watchpage") keeps
//   the section anchor instead of resolving to an arbitrary field.

/** Normalized search text: lowercased, diacritics stripped, dots preserved. */
export function normalizePaletteText(value: string): string {
    return value
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .trim();
}

/** A settings key plus its normalized full and leaf forms. */
export interface KeyPathMeta {
    /** Display form, e.g. "watchPage.hideMemberButton". */
    path: string;
    /** Normalized full key, e.g. "watchpage.hidememberbutton". */
    norm: string;
    /** Normalized final segment, e.g. "hidememberbutton". */
    leaf: string;
}

/** Builds the search metadata for one settings key. */
export function toKeyPathMeta(path: string): KeyPathMeta {
    const norm = normalizePaletteText(path);
    return { path, norm, leaf: norm.slice(norm.lastIndexOf(".") + 1) };
}

/**
 * Leaves owned by exactly one field across the searched catalog.
 *
 * * Field identity is the primary settings path, so a field that exposes the same leaf
 *   through two keys still counts once; the same leaf on two fields is ambiguous.
 */
export function collectUniqueLeafTokens(
    fields: readonly { path: string; keyPaths: readonly KeyPathMeta[] }[],
): ReadonlySet<string> {
    const owners = new Map<string, Set<string>>();
    for (const field of fields) {
        for (const keyPath of field.keyPaths) {
            let paths = owners.get(keyPath.leaf);
            if (!paths) {
                paths = new Set<string>();
                owners.set(keyPath.leaf, paths);
            }
            paths.add(field.path);
        }
    }
    const unique = new Set<string>();
    for (const [leaf, paths] of owners) {
        if (paths.size === 1) unique.add(leaf);
    }
    return unique;
}

/** Exact full-key match, else unique-leaf match; returns the field and display key. */
export function matchFieldKey<T extends { keyPaths: KeyPathMeta[] }>(
    fields: readonly T[],
    tokens: readonly string[],
    uniqueLeafTokens: ReadonlySet<string>,
): { field: T; keyPath: string } | null {
    for (const token of tokens) {
        for (const field of fields) {
            const keyPath = field.keyPaths.find((candidate) => candidate.norm === token);
            if (keyPath) return { field, keyPath: keyPath.path };
        }
    }
    for (const token of tokens) {
        if (!uniqueLeafTokens.has(token)) continue;
        for (const field of fields) {
            const keyPath = field.keyPaths.find((candidate) => candidate.leaf === token);
            if (keyPath) return { field, keyPath: keyPath.path };
        }
    }
    return null;
}

/** Exact section-owned key (toggle/order path); returns the display key. */
export function matchSectionKey(keys: readonly KeyPathMeta[], tokens: readonly string[]): string | null {
    for (const token of tokens) {
        const keyPath = keys.find((candidate) => candidate.norm === token);
        if (keyPath) return keyPath.path;
    }
    return null;
}
