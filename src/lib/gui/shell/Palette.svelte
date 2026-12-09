<script lang="ts">
    /**
     * Command palette — v12 grouped section search.
     *
     * Searches sections (and their fields/options/descriptions) plus three actions.
     * Results are grouped by category; an empty query shows static page suggestions,
     * recently visited sections and the most-used sections (both persisted).
     * Highlighting is rendered as segments (no {@html}; Trusted Types safe).
     * Combobox pattern with aria-activedescendant; Tab is trapped inside the box.
     */
    import { tick } from "svelte";
    import Icon from "../components/Icon.svelte";
    import { CATEGORIES, type CategoryId } from "../navigation/categories";
    import { CATALOG } from "../model/catalog";
    import { getFieldDescKey, isSectionVisible } from "../model/catalog-utils";
    import { formatDelaySuffix } from "../model/delay-suffix";
    import { store } from "../../stores/settings.svelte";
    import { LOG_DESC_KEYS } from "../model/option-sources";
    import { CAT_ICONS, UI_ICONS } from "../icons";
    import { t, getGuiLocale, getLocaleOptions } from "../i18n.svelte";
    import { LOG_LEVEL_LABELS } from "../../core/log";
    import type { PaletteHistoryEntry } from "../../core/settings";
    import { historyKey, toMostUsed, toRecent } from "./palette-history";
    import {
        collectUniqueLeafTokens,
        matchFieldKey,
        matchSectionKey,
        normalizePaletteText,
        toKeyPathMeta,
        type KeyPathMeta,
    } from "./palette-search";

    interface FieldEntry {
        path: string;
        label: string;
        norm: string;
        haystack: string;
        keyPaths: KeyPathMeta[];
    }

    interface SectionEntry {
        key: string;
        catId: CategoryId;
        secId: string;
        catLabel: string;
        secLabel: string;
        secDesc: string;
        icon: string;
        labelNorm: string;
        fieldEntries: FieldEntry[];
        optionNorms: string[];
        keyPaths: KeyPathMeta[];
        haystack: string;
    }

    interface PaletteItem {
        key: string;
        kind: "section" | "action" | "suggestion";
        catId: CategoryId;
        secId?: string;
        label: string;
        detail: string;
        icon: string;
        fieldPath?: string;
        action?: "data" | "info" | "transfer";
    }

    interface Group {
        key: string;
        title: string;
        items: PaletteItem[];
    }

    let {
        history,
        version,
        onClose,
        onJump,
        onOpenCategory,
        onOpenSurface,
    }: {
        history: PaletteHistoryEntry[];
        version: string;
        onClose: () => void;
        onJump: (catId: CategoryId, secId: string, fieldPath?: string) => void;
        onOpenCategory: (catId: CategoryId) => void;
        onOpenSurface: (surface: "data" | "info", focus?: "import") => void;
    } = $props();

    const normalize = normalizePaletteText;

    function tr(key: string): string {
        const value = t(key as never);
        return value === key ? key : value;
    }

    function optionLabel(option: {
        value: string;
        label?: string;
        labelKey?: string;
        labelSuffix?: string;
        labelSuffixMs?: number;
        labelSuffixKey?: string;
        labelSuffixPath?: string;
    }): string {
        const base = option.label ?? (option.labelKey ? tr(option.labelKey) : option.value);
        const suffix = option.labelSuffixPath
            ? formatDelaySuffix(Number(store.getByPath(option.labelSuffixPath)), getGuiLocale())
            : option.labelSuffixMs !== undefined
              ? formatDelaySuffix(option.labelSuffixMs, getGuiLocale())
              : option.labelSuffixKey
                ? tr(option.labelSuffixKey)
                : (option.labelSuffix ?? "");
        return `${base}${suffix}`;
    }

    function optionLabels(field: (typeof CATALOG)[CategoryId][number]["fields"][number]): string[] {
        if (field.optionSource === "locale") return getLocaleOptions().map((option) => option.label);
        if (field.optionSource === "logLevel") return [...LOG_LEVEL_LABELS];
        return (field.options ?? []).map(optionLabel);
    }

    /* * Option descriptions stay in the catalog/i18n as search metadata after the
         segmented control stopped rendering them (design-contracts.md). */
    function optionDescriptions(field: (typeof CATALOG)[CategoryId][number]["fields"][number]): string[] {
        if (field.optionSource === "locale") {
            return getLocaleOptions()
                .map((option) => option.desc)
                .filter((desc): desc is string => Boolean(desc));
        }
        if (field.optionSource === "logLevel") {
            return LOG_LEVEL_LABELS.map((label) => tr(LOG_DESC_KEYS[label] ?? label));
        }
        return (field.options ?? [])
            .map((option) => (option.descKey ? tr(option.descKey) : ""))
            .filter((desc) => desc.length > 0);
    }

    const sectionEntries = $derived.by((): SectionEntry[] => {
        const entries: SectionEntry[] = [];
        for (const category of CATEGORIES.filter((entry) => entry.id !== "about")) {
            const catLabel = t(category.labelKey as never);
            for (const section of CATALOG[category.id] ?? []) {
                // * Cards hidden by `visibleWhen` (e.g. the inactive chip scope cards) must not be
                //   searchable — a hit would navigate to an anchor that is not rendered.
                if (!isSectionVisible(section, store.settings)) continue;
                const meta = category.sections.find((entry) => entry.id === section.id);
                const secLabel = meta ? t(meta.labelKey as never) : section.id;
                const secDesc = meta?.descKey ? t(meta.descKey as never) : "";
                const fieldEntries: FieldEntry[] = [];
                const optionNorms: string[] = [];
                const keyPaths: KeyPathMeta[] = [];
                const haystackParts = [catLabel, secLabel, secDesc, section.id, category.id];
                // * Dotted and spaced key variants stay in the section haystack so namespace
                //   tokens ("watchpage") remain discoverable without targeting a field.
                const indexKeyPath = (path: string): void => {
                    haystackParts.push(path, path.replace(/\./g, " "));
                    keyPaths.push(toKeyPathMeta(path));
                };
                // * Section header switches (toggle-1) are not fields — index their path and
                //   label so they stay discoverable (e.g. "Guide-Sidebar aktivieren").
                if (section.toggleKey) indexKeyPath(section.toggleKey);
                for (const extraPath of section.extraPaths ?? []) indexKeyPath(extraPath);
                if (section.toggleLabelKey) haystackParts.push(t(section.toggleLabelKey as never));
                for (const field of section.fields) {
                    const label = t(field.labelKey as never);
                    const descKey = getFieldDescKey(field.path);
                    const desc = descKey ? tr(descKey) : "";
                    const fieldParts = [label];
                    if (desc) fieldParts.push(desc);
                    haystackParts.push(label, desc);
                    const fieldKeyPaths: KeyPathMeta[] = [];
                    for (const fieldPath of [field.path, field.pluralPath, field.unitPath]) {
                        if (!fieldPath) continue;
                        haystackParts.push(fieldPath, fieldPath.replace(/\./g, " "));
                        fieldKeyPaths.push(toKeyPathMeta(fieldPath));
                    }
                    const opts = optionLabels(field);
                    for (const opt of opts) {
                        optionNorms.push(normalize(opt));
                        haystackParts.push(opt);
                        fieldParts.push(opt);
                    }
                    for (const optDesc of optionDescriptions(field)) {
                        optionNorms.push(normalize(optDesc));
                        haystackParts.push(optDesc);
                        fieldParts.push(optDesc);
                    }
                    for (const keyword of field.keywords ?? []) {
                        const keywordText = tr(keyword);
                        haystackParts.push(keywordText);
                        fieldParts.push(keywordText);
                    }
                    // * Paths stay section-discovery metadata only: a query that matches a path
                    //   ("masthead") must not turn into a field jump. Exact keys and unique
                    //   leaves resolve through `keyPaths` instead.
                    fieldEntries.push({
                        path: field.path,
                        label,
                        norm: normalize(label),
                        keyPaths: fieldKeyPaths,
                        haystack: normalize(fieldParts.join(" ")),
                    });
                }
                entries.push({
                    key: `${category.id}|${section.id}`,
                    catId: category.id,
                    secId: section.id,
                    catLabel,
                    secLabel,
                    secDesc,
                    icon: CAT_ICONS[category.id] ?? CAT_ICONS.system,
                    labelNorm: normalize(secLabel),
                    fieldEntries,
                    optionNorms,
                    keyPaths,
                    haystack: normalize(haystackParts.join(" ")),
                });
            }
        }
        return entries;
    });

    // * Leaf shortcuts only exist for leaves that belong to exactly one field in the
    //   indexed catalog; generic leaves ("mode", "layout") stay section-level.
    const uniqueLeafTokens = $derived(collectUniqueLeafTokens(sectionEntries.flatMap((entry) => entry.fieldEntries)));

    const actions = $derived.by((): PaletteItem[] => {
        const infoDetail = `${t("action.info.desc")} · ${t("about.version")} ${version}`;
        return [
            {
                key: "action:data",
                kind: "action",
                catId: "system",
                label: t("action.data.label"),
                detail: t("action.data.desc"),
                icon: UI_ICONS.transfer,
                action: "data",
            },
            {
                key: "action:info",
                kind: "action",
                catId: "system",
                label: t("action.info.label"),
                detail: infoDetail,
                icon: UI_ICONS.info,
                action: "info",
            },
            {
                key: "action:transfer",
                kind: "action",
                catId: "system",
                label: t("action.transfer.label"),
                detail: t("action.transfer.desc"),
                icon: UI_ICONS.import,
                action: "transfer",
            },
        ];
    });

    // * Static page suggestions — the three categories the palette opens most usefully.
    //   Labels and icons are the start-card ones, the detail line is the card description.
    const PAGE_SUGGESTIONS: CategoryId[] = ["startpage", "watch-page", "video-item"];

    const pageSuggestionItems = $derived(
        PAGE_SUGGESTIONS.map((catId): PaletteItem => {
            const category = CATEGORIES.find((entry) => entry.id === catId);
            return {
                key: `suggestion:${catId}`,
                kind: "suggestion",
                catId,
                label: category ? t(category.labelKey as never) : catId,
                detail: t(`start.${catId}.desc` as never),
                icon: CAT_ICONS[catId] ?? CAT_ICONS.system,
            };
        }),
    );

    let query = $state("");
    let activeIndex = $state(0);
    let inputEl: HTMLInputElement | null = $state(null);

    const tokens = $derived(normalize(query).split(/\s+/).filter(Boolean));
    const historyKeys = $derived(new Set(history.map((entry) => historyKey(entry.catId, entry.secId))));
    const sectionByKey = $derived(new Map(sectionEntries.map((entry) => [entry.key, entry])));

    interface FieldMatch {
        field: FieldEntry;
        matched: number;
        score: number;
        labelHit: boolean;
    }

    function bestField(entry: SectionEntry, hitTokens: string[]): FieldMatch | null {
        let best: FieldMatch | null = null;
        for (const field of entry.fieldEntries) {
            let matched = 0;
            let score = 0;
            let labelHit = false;
            for (const token of hitTokens) {
                if (field.norm.includes(token)) labelHit = true;
                if (!field.haystack.includes(token)) continue;
                matched += 1;
                if (field.norm === token) score += 6;
                else if (field.norm.startsWith(token)) score += 5;
                else if (field.norm.includes(token)) score += 4;
                else score += 1;
            }
            if (matched === 0) continue;
            if (!best || matched > best.matched || (matched === best.matched && score > best.score)) {
                best = { field, matched, score, labelHit };
            }
        }
        return best;
    }

    function sectionItem(entry: SectionEntry, hitTokens: string[]): PaletteItem {
        const keyMatch = matchFieldKey(entry.fieldEntries, hitTokens, uniqueLeafTokens);
        const sectionKey = keyMatch ? null : matchSectionKey(entry.keyPaths, hitTokens);
        const match = bestField(entry, hitTokens);
        // * Exact settings keys win over label hits. Exact section-name queries keep the
        //   section anchor. Otherwise a field-label hit wins; with no section-label hit any
        //   field metadata (description/option/keyword) may target the field. What the detail
        //   line names is where the jump lands.
        const sectionExact = hitTokens.some((token) => entry.labelNorm === token);
        const sectionHit = hitTokens.some((token) => entry.labelNorm.includes(token));
        const field = keyMatch
            ? keyMatch.field
            : sectionKey
              ? undefined
              : match && !sectionExact && (match.labelHit || !sectionHit)
                ? match.field
                : undefined;
        const detail = keyMatch
            ? `${entry.catLabel} · ${keyMatch.field.label} · ${keyMatch.keyPath}`
            : sectionKey
              ? `${entry.catLabel} · ${sectionKey}`
              : field
                ? `${entry.catLabel} · ${field.label}`
                : entry.secDesc || entry.catLabel;
        return {
            key: entry.key,
            kind: "section",
            catId: entry.catId,
            secId: entry.secId,
            label: entry.secLabel,
            detail,
            icon: entry.icon,
            fieldPath: field?.path,
        };
    }

    function scoreEntry(entry: SectionEntry, hitTokens: string[]): number | null {
        let score = 0;
        for (const token of hitTokens) {
            if (!entry.haystack.includes(token)) return null;
            if (entry.keyPaths.some((keyPath) => keyPath.norm === token)) score += 20;
            else if (entry.fieldEntries.some((field) => field.keyPaths.some((keyPath) => keyPath.norm === token)))
                score += 18;
            else if (entry.labelNorm === token) score += 14;
            else if (entry.labelNorm.startsWith(token)) score += 10;
            else if (entry.labelNorm.includes(token)) score += 8;
            else if (entry.fieldEntries.some((field) => field.norm === token)) score += 6;
            else if (entry.fieldEntries.some((field) => field.norm.includes(token))) score += 4;
            else if (
                uniqueLeafTokens.has(token) &&
                entry.fieldEntries.some((field) => field.keyPaths.some((keyPath) => keyPath.leaf === token))
            )
                score += 3;
            else if (entry.optionNorms.some((option) => option.includes(token))) score += 2;
            else score += 1;
        }
        if (historyKeys.has(entry.key)) score += 2;
        return score;
    }

    function historyItem(entry: PaletteHistoryEntry, prefix: "recent" | "used"): PaletteItem | null {
        const section = sectionByKey.get(historyKey(entry.catId, entry.secId));
        // * Removed or renamed catalog sections are dropped instead of rendered stale.
        if (!section) return null;
        return {
            key: `${prefix}:${section.key}`,
            kind: "section",
            catId: section.catId,
            secId: section.secId,
            label: section.secLabel,
            detail:
                prefix === "used"
                    ? `${section.catLabel} · ${t("palette.usedCount", { n: entry.count })}`
                    : section.catLabel,
            icon: section.icon,
        };
    }

    const recentItems = $derived.by((): PaletteItem[] =>
        toRecent(history)
            .map((entry) => historyItem(entry, "recent"))
            .filter((item): item is PaletteItem => item !== null),
    );

    const recentSectionKeys = $derived(new Set(recentItems.map((item) => historyKey(item.catId, item.secId ?? ""))));

    const usedItems = $derived.by((): PaletteItem[] =>
        toMostUsed(history, recentSectionKeys)
            .map((entry) => historyItem(entry, "used"))
            .filter((item): item is PaletteItem => item !== null),
    );

    const sectionResults = $derived.by((): PaletteItem[] => {
        if (tokens.length === 0) return [];
        const scored: { entry: SectionEntry; score: number }[] = [];
        for (const entry of sectionEntries) {
            const score = scoreEntry(entry, tokens);
            if (score !== null) scored.push({ entry, score });
        }
        scored.sort((a, b) => b.score - a.score || a.entry.secLabel.localeCompare(b.entry.secLabel));
        return scored.slice(0, 40).map(({ entry }) => sectionItem(entry, tokens));
    });

    const actionResults = $derived.by((): PaletteItem[] => {
        if (tokens.length === 0) return [];
        return actions.filter((action) => {
            const haystack = normalize(`${action.label} ${action.detail}`);
            return tokens.every((token) => haystack.includes(token));
        });
    });

    const groups = $derived.by((): Group[] => {
        if (tokens.length === 0) {
            const idle: Group[] = [
                { key: "suggestions", title: t("palette.group.suggestions"), items: pageSuggestionItems },
            ];
            if (recentItems.length > 0) {
                idle.push({ key: "recent", title: t("palette.group.recent"), items: recentItems });
            }
            if (usedItems.length > 0) {
                idle.push({ key: "used", title: t("palette.group.used"), items: usedItems });
            }
            return idle;
        }
        const result: Group[] = [];
        for (const category of CATEGORIES.filter((entry) => entry.id !== "about")) {
            const items = sectionResults.filter((item) => item.catId === category.id);
            if (items.length > 0) {
                result.push({ key: category.id, title: t(category.labelKey as never), items });
            }
        }
        if (actionResults.length > 0) {
            result.push({ key: "actions", title: t("palette.group.actions"), items: actionResults });
        }
        return result;
    });

    const flat = $derived(groups.flatMap((group) => group.items));
    const flatIndex = $derived(new Map(flat.map((item, index) => [item.key, index])));

    const activeId = $derived(
        flat[activeIndex] ? `pal-${flat[activeIndex].key.replace(/[^a-z0-9]+/gi, "-")}` : undefined,
    );

    $effect(() => {
        tick().then(() => inputEl?.focus({ preventScroll: true }));
    });

    $effect(() => {
        const lastIndex = Math.max(0, flat.length - 1);
        if (activeIndex > lastIndex) activeIndex = lastIndex;
        else if (activeIndex < 0) activeIndex = 0;
    });

    function run(item: PaletteItem | undefined): void {
        if (!item) return;
        if (item.kind === "suggestion") {
            onOpenCategory(item.catId);
            return;
        }
        if (item.action === "transfer") {
            onOpenSurface("data", "import");
            return;
        }
        if (item.action === "data" || item.action === "info") {
            onOpenSurface(item.action);
            return;
        }
        if (item.secId) onJump(item.catId, item.secId, item.fieldPath);
    }

    function onInputKeydown(event: KeyboardEvent): void {
        const lastIndex = Math.max(0, flat.length - 1);
        if (event.key === "ArrowDown") {
            event.preventDefault();
            activeIndex = Math.min(lastIndex, activeIndex + 1);
        } else if (event.key === "ArrowUp") {
            event.preventDefault();
            activeIndex = Math.max(0, activeIndex - 1);
        } else if (event.key === "PageDown") {
            event.preventDefault();
            activeIndex = Math.min(lastIndex, activeIndex + 8);
        } else if (event.key === "PageUp") {
            event.preventDefault();
            activeIndex = Math.max(0, activeIndex - 8);
        } else if (event.key === "Home") {
            event.preventDefault();
            activeIndex = 0;
        } else if (event.key === "End") {
            event.preventDefault();
            activeIndex = lastIndex;
        } else if (event.key === "Enter") {
            event.preventDefault();
            run(flat[activeIndex]);
        } else if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            onClose();
        }
    }

    function foldWithMap(text: string): { folded: string; map: number[] } {
        let folded = "";
        const map: number[] = [];
        for (let i = 0; i < text.length; i++) {
            const part = text[i]
                .normalize("NFD")
                .replace(/[\u0300-\u036f]/g, "")
                .toLowerCase();
            for (const char of part) {
                folded += char;
                map.push(i);
            }
        }
        return { folded, map };
    }

    function highlightSegments(text: string, hitTokens: string[]): { text: string; hit: boolean; key: number }[] {
        if (hitTokens.length === 0) return [{ text, hit: false, key: 0 }];
        const { folded, map } = foldWithMap(text);
        const ranges: [number, number][] = [];
        for (const token of hitTokens) {
            let from = 0;
            while (from < folded.length) {
                const index = folded.indexOf(token, from);
                if (index < 0) break;
                const start = map[index];
                const end = map[index + token.length - 1] + 1;
                ranges.push([start, end]);
                from = index + token.length;
            }
        }
        if (ranges.length === 0) return [{ text, hit: false, key: 0 }];
        ranges.sort((a, b) => a[0] - b[0]);
        const merged: [number, number][] = [];
        for (const range of ranges) {
            const last = merged[merged.length - 1];
            if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
            else merged.push([range[0], range[1]]);
        }
        const segments: { text: string; hit: boolean; key: number }[] = [];
        let pos = 0;
        let key = 0;
        for (const [start, end] of merged) {
            if (start > pos) segments.push({ text: text.slice(pos, start), hit: false, key: key++ });
            segments.push({ text: text.slice(start, end), hit: true, key: key++ });
            pos = end;
        }
        if (pos < text.length) segments.push({ text: text.slice(pos), hit: false, key: key++ });
        return segments;
    }
</script>

{#snippet highlighted(text: string)}
    {#each highlightSegments(text, tokens) as segment (segment.key)}
        {#if segment.hit}<mark>{segment.text}</mark>{:else}{segment.text}{/if}
    {/each}
{/snippet}

<div class="yt-tweaks-layer">
    <div
        class="yt-tweaks-palette"
        role="presentation"
        onclick={(event) => {
            if (event.target === event.currentTarget) onClose();
        }}
    >
        <div class="yt-tweaks-palette-box" role="dialog" aria-label={t("palette.label")}>
            <div class="yt-tweaks-palette-inputrow">
                <Icon path={UI_ICONS.search} size={18} />
                <input
                    bind:this={inputEl}
                    class="yt-tweaks-palette-input"
                    type="text"
                    role="combobox"
                    aria-expanded={flat.length > 0}
                    aria-controls={flat.length > 0 ? "yt-tweaks-palette-list" : undefined}
                    aria-autocomplete="list"
                    aria-activedescendant={activeId}
                    placeholder={t("palette.placeholder")}
                    bind:value={query}
                    oninput={() => (activeIndex = 0)}
                    onkeydown={onInputKeydown}
                />
                <button
                    type="button"
                    class="yt-tweaks-iconbtn"
                    data-act={query ? "palette-clear" : "palette-close"}
                    aria-label={query ? t("palette.clear") : t("close.title")}
                    title={query ? t("palette.clear") : t("close.title")}
                    onclick={() => {
                        if (query) {
                            query = "";
                            activeIndex = 0;
                            inputEl?.focus({ preventScroll: true });
                            return;
                        }
                        onClose();
                    }}
                >
                    <Icon path={UI_ICONS.close} size={16} />
                </button>
            </div>

            {#if flat.length > 0}
                <div
                    class="yt-tweaks-palette-results"
                    id="yt-tweaks-palette-list"
                    role="listbox"
                    aria-label={t("palette.results")}
                >
                    {#each groups as group (group.key)}
                        <div class="yt-tweaks-palette-group" role="group" aria-label={group.title}>
                            <div class="yt-tweaks-palette-gtitle">{group.title}</div>
                            {#each group.items as item (item.key)}
                                {@const index = flatIndex.get(item.key) ?? 0}
                                <button
                                    type="button"
                                    id={`pal-${item.key.replace(/[^a-z0-9]+/gi, "-")}`}
                                    class="yt-tweaks-palette-item"
                                    class:is-active={index === activeIndex}
                                    role="option"
                                    aria-selected={index === activeIndex}
                                    tabindex="-1"
                                    onmouseenter={() => (activeIndex = index)}
                                    onclick={() => run(item)}
                                >
                                    <span class="yt-tweaks-palette-icon" aria-hidden="true">
                                        <Icon path={item.icon} size={17} />
                                    </span>
                                    <span class="yt-tweaks-palette-main">
                                        <span class="yt-tweaks-palette-title">{@render highlighted(item.label)}</span>
                                        <span class="yt-tweaks-palette-hit">{@render highlighted(item.detail)}</span>
                                    </span>
                                </button>
                            {/each}
                        </div>
                    {/each}
                </div>
            {:else if tokens.length > 0}
                <div class="yt-tweaks-palette-empty">
                    <p>{t("palette.emptyFor", { q: query })}</p>
                </div>
            {/if}

            <div class="yt-tweaks-palette-foot">
                {#if tokens.length > 0}
                    {#if sectionResults.length > 0}
                        <span class="yt-tweaks-palette-count">{t("palette.hits", { n: sectionResults.length })}</span>
                    {:else if actionResults.length > 0}
                        <span>{t("palette.group.actions")}</span>
                    {:else}
                        <span>{t("palette.noHits")}</span>
                    {/if}
                {:else}
                    <span>{t("palette.group.suggestions")}</span>
                {/if}
                <span>
                    ↑↓ {t("palette.footer.select")} · Enter {t("palette.footer.open")} · Esc {t("palette.footer.close")}
                </span>
            </div>
        </div>
    </div>
</div>
