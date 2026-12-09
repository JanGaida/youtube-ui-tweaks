<script lang="ts">
    /**
     * Guide-Sidebar tab: sections for the YouTube left sidebar pane (guide/mini-guide).
     *
     * Flat sections (no nested boxes): behavior, expanded sidebar, collapsed sidebar,
     * group order (drag to reorder groups), 6 group boxes (per-group hide + entry sort),
     * show-more (global expander control). All select-like fields are segmented controls.
     *
     * Toggle-1 policy: only real gates get a header switch (design-contracts.md). `guide.enabled`
     * is the guide master (verhalten card); each group card owns
     * `guide.entries.groups.hidden.<id>` with inverted semantics (ON = group visible).
     * Utility cards (expanded/collapsed/show-more) carry no switch and depend on the master.
     * Group visibility is the real gate, exposed twice: the group card's header switch and the
     * group-order row's Sichtbar/Verborgen segmented control.
     *
     * Drag rows carry the same Sichtbar/Verborgen segmented control for groups and entries:
     * a group row writes `guide.entries.groups.hidden.<id>` — the same store path as the group
     * card's inverted header switch (two views of one persisted boolean, no separate state) —
     * and an entry row writes `guide.entries.hidden.<key>`. Hiding a group dims/inerts only its
     * card body; the master `guide.enabled` switch stays untouched.
     */
    import Section from "../components/Section.svelte";
    import Field from "../components/Field.svelte";
    import Segmented from "../components/Segmented.svelte";
    import DraggableRow from "../components/DraggableRow.svelte";
    import DragList from "../components/DragList.svelte";
    import { store } from "../../stores/settings.svelte";
    import { t } from "../i18n.svelte";
    import { GUIDE_ENTRY_KEYS } from "../../core/guide/entries/keys";
    import { DEFAULT_GROUP_ORDER, getGroupDef } from "../../core/features/guide-groups";
    import { getFieldDescKey } from "../model/catalog-utils";
    import { STATE_OPTIONS, SHOW_OPTIONS, VISIBILITY_OPTIONS } from "../model/boolean-options";

    /* * Mandatory field descriptions come from the catalog/i18n, the same source the
         catalog renderer uses (design-contracts.md). */
    const fd = (path: string): string => {
        const key = getFieldDescKey(path);
        return key ? t(key as never) : "";
    };

    const ENTRY_LABEL_KEYS: Record<string, string> = {
        home: "field.guideEntry.home",
        shorts: "field.guideEntry.shorts",
        subscriptions: "field.guideEntry.subscriptions",
        myYouTube: "field.guideEntry.myYouTube",
        myChannel: "field.guideEntry.myChannel",
        history: "field.guideEntry.history",
        playlists: "field.guideEntry.playlists",
        watchLater: "field.guideEntry.watchLater",
        likedVideos: "field.guideEntry.likedVideos",
        myVideos: "field.guideEntry.myVideos",
        downloads: "field.guideEntry.downloads",
        ytPremium: "field.guideEntry.ytPremium",
        ytMusic: "field.guideEntry.ytMusic",
        ytKids: "field.guideEntry.ytKids",
        ytLabs: "field.guideEntry.ytLabs",
        music: "field.guideEntry.music",
        moviesShows: "field.guideEntry.moviesShows",
        live: "field.guideEntry.live",
        reportHistory: "field.guideEntry.reportHistory",
    };

    /** Guide master gate (`guide.enabled`) — drives the dependent-section rendering. */
    const guideEnabled = $derived(Boolean(store.getByPath("guide.enabled")));
    const surface = $derived(String(store.getByPath("guide.surface") ?? "standard"));
    const presentation = $derived(String(store.getByPath("guide.presentation") ?? "docked"));
    const launcher = $derived(String(store.getByPath("guide.launcher") ?? "native"));
    const drawerSurface = $derived(surface === "drawer-only");
    const presentationLocked = $derived(!drawerSurface);
    /* * The launcher control stays interactive while `pinned`: choosing `native` exits the
         pinned presentation in the same click (see onLauncherChange), so hiding the hamburger
         is never a dead-end that requires reverting presentation/surface first. */
    const launcherLocked = $derived(surface === "hidden");
    const openOnStartLocked = $derived(surface !== "drawer-only" || launcher === "hidden" || presentation === "pinned");
    const showMoreButton = $derived(store.getByPath("guide.showMoreButton") !== false);
    const showMoreLocked = $derived(!showMoreButton);

    const groupOrder = $derived<string[]>(
        (store.getByPath("guide.entries.groups.order") as string[] | undefined)?.length
            ? (store.getByPath("guide.entries.groups.order") as string[])
            : [...DEFAULT_GROUP_ORDER],
    );

    const entryOrder = $derived<string[]>(
        (store.getByPath("guide.entries.order") as string[] | undefined)?.length
            ? (store.getByPath("guide.entries.order") as string[])
            : [...GUIDE_ENTRY_KEYS],
    );

    function moveInOrder(order: string[], draggedId: string, targetId: string, position: "before" | "after"): string[] {
        const current = [...order];
        const draggedIdx = current.indexOf(draggedId);
        if (draggedIdx === -1) return current;
        current.splice(draggedIdx, 1);
        let targetIdx = current.indexOf(targetId);
        if (targetIdx === -1) {
            current.push(draggedId);
        } else {
            if (position === "after") targetIdx += 1;
            current.splice(targetIdx, 0, draggedId);
        }
        return current;
    }

    function moveOne(order: string[], id: string, dir: -1 | 1): string[] {
        const current = [...order];
        const idx = current.indexOf(id);
        if (idx === -1) return current;
        const target = idx + dir;
        if (target < 0 || target >= current.length) return current;
        current.splice(idx, 1);
        current.splice(target, 0, id);
        return current;
    }

    function onGroupReorder(draggedId: string, targetId: string, position: "before" | "after"): void {
        store.setByPath("guide.entries.groups.order", moveInOrder(groupOrder, draggedId, targetId, position));
    }

    function onGroupKeyboardMove(id: string, dir: -1 | 1): void {
        store.setByPath("guide.entries.groups.order", moveOne(groupOrder, id, dir));
    }

    function onEntryReorder(draggedId: string, targetId: string, position: "before" | "after"): void {
        store.setByPath("guide.entries.order", moveInOrder(entryOrder, draggedId, targetId, position));
    }

    function onEntryKeyboardMove(id: string, dir: -1 | 1): void {
        store.setByPath("guide.entries.order", moveOne(entryOrder, id, dir));
    }

    const surfaceOptions = $derived([
        { value: "standard", label: t("opt.guideSurfaceStandard") },
        { value: "drawer-only", label: t("opt.guideSurfaceDrawer") },
        { value: "hidden", label: t("opt.guideSurfaceHidden") },
    ]);

    const presentationOptions = $derived([
        { value: "docked", label: t("opt.guidePresentationDocked") },
        { value: "float", label: t("opt.guidePresentationFloat") },
        { value: "pinned", label: t("opt.guidePresentationPinned") },
    ]);

    const launcherOptions = $derived([
        { value: "native", label: t("opt.guideLauncherNative") },
        { value: "hidden", label: t("opt.guideLauncherHidden") },
    ]);

    /* * Invariants are enforced on the user action, not in an effect (no silent writes on
         mount). The resolver still clamps imported combinations. */
    function onSurfaceChange(value: string | number | boolean): void {
        if (value === "hidden") {
            store.setByPath("guide.launcher", "hidden");
            return;
        }
        if (
            value === "drawer-only" &&
            String(store.getByPath("guide.launcher")) === "hidden" &&
            String(store.getByPath("guide.presentation")) !== "pinned"
        ) {
            store.setByPath("guide.presentation", "pinned");
        }
    }

    function onPresentationChange(value: string | number | boolean): void {
        if (value === "pinned") {
            store.setByPath("guide.launcher", "hidden");
            return;
        }
        if (String(store.getByPath("guide.launcher")) === "hidden") {
            store.setByPath("guide.launcher", "native");
        }
    }

    function onLauncherChange(value: string | number | boolean): void {
        /* * The pinned coupling only exists on drawer surfaces. `standard`/`hidden` ignore
             the presentation axis, so writing it there would lock the launcher with no way
             back (both controls disabled). */
        if (String(store.getByPath("guide.surface")) !== "drawer-only") return;
        if (value === "hidden" && String(store.getByPath("guide.presentation")) !== "pinned") {
            store.setByPath("guide.presentation", "pinned");
        }
        if (value === "native" && String(store.getByPath("guide.presentation")) === "pinned") {
            store.setByPath("guide.presentation", "docked");
        }
    }

    function onShowMoreButtonChange(value: string | number | boolean): void {
        if (value === false) store.setByPath("guide.showMoreDefault", false);
    }

    const widthOptions = $derived([
        { value: "compact", label: t("opt.guideWidthCompact"), suffix: "(200px)" },
        { value: "default", label: t("opt.guideWidthDefault"), suffix: "(240px)" },
        { value: "large", label: t("opt.guideWidthLarge"), suffix: "(280px)" },
    ]);

    const elementVisibilityOptions = $derived(
        VISIBILITY_OPTIONS.map((option) => ({ value: option.value, label: t(option.labelKey as never) })),
    );

    /* * Positive `show*` booleans (true = visible) need SHOW_OPTIONS — VISIBILITY_OPTIONS
         would present the stored value inverted. */
    const showOptions = $derived(
        SHOW_OPTIONS.map((option) => ({ value: option.value, label: t(option.labelKey as never) })),
    );

    const stateOptions = $derived(
        STATE_OPTIONS.map((option) => ({ value: option.value, label: t(option.labelKey as never) })),
    );
</script>

{#snippet groupOrderRow(gid: string)}
    {@const def = getGroupDef(gid)}
    {#if def}
        <DraggableRow
            id={gid}
            label={t(def.labelKey as never)}
            dragType="group"
            onReorder={onGroupReorder}
            onKeyboardMove={onGroupKeyboardMove}
            disabled={!guideEnabled}
        >
            <Segmented
                path={`guide.entries.groups.hidden.${gid}`}
                options={elementVisibilityOptions}
                bool
                ariaLabel={t(def.labelKey as never)}
            />
        </DraggableRow>
    {/if}
{/snippet}

{#snippet entryRow(entryId: string)}
    <DraggableRow
        id={entryId}
        label={t(ENTRY_LABEL_KEYS[entryId] as never)}
        onReorder={onEntryReorder}
        onKeyboardMove={onEntryKeyboardMove}
    >
        <Segmented
            path={`guide.entries.hidden.${entryId}`}
            options={elementVisibilityOptions}
            bool
            ariaLabel={t(ENTRY_LABEL_KEYS[entryId] as never)}
        />
    </DraggableRow>
{/snippet}

<Section
    id="guide-verhalten"
    title={t("sec.guide-verhalten")}
    desc={t("sec.guide-verhalten.desc")}
    toggleKey="guide.enabled"
    toggleLabelKey={t("field.guideEnabled")}
>
    <Field label={t("field.guideOpenOnStart")} desc={fd("guide.openOnStart")} variant="select"
        ><Segmented
            path="guide.openOnStart"
            options={stateOptions}
            bool
            disabled={openOnStartLocked}
            ariaLabel={t("field.guideOpenOnStart")}
        /></Field
    >
    <Field label={t("field.guideSurface")} desc={fd("guide.surface")} variant="select"
        ><Segmented
            path="guide.surface"
            options={surfaceOptions}
            onChange={onSurfaceChange}
            ariaLabel={t("field.guideSurface")}
        /></Field
    >
    <Field label={t("field.guidePresentation")} desc={fd("guide.presentation")} variant="select"
        ><Segmented
            path="guide.presentation"
            options={presentationOptions}
            disabled={presentationLocked}
            onChange={onPresentationChange}
            ariaLabel={t("field.guidePresentation")}
        /></Field
    >
    <Field label={t("field.guideLauncher")} desc={fd("guide.launcher")} variant="select"
        ><Segmented
            path="guide.launcher"
            options={launcherOptions}
            disabled={launcherLocked}
            onChange={onLauncherChange}
            ariaLabel={t("field.guideLauncher")}
        /></Field
    >
</Section>

<Section
    id="guide-ausgeklappt"
    title={t("sec.guide-ausgeklappt")}
    desc={t("sec.guide-ausgeklappt.desc")}
    disabled={!guideEnabled || surface === "hidden"}
>
    <Field label={t("field.guideWidth")} desc={fd("guide.width")} variant="select"
        ><Segmented path="guide.width" options={widthOptions} ariaLabel={t("field.guideWidth")} /></Field
    >
    <Field label={t("field.guideShowFooter")} desc={fd("guide.showFooter")} variant="select"
        ><Segmented path="guide.showFooter" options={showOptions} bool ariaLabel={t("field.guideShowFooter")} /></Field
    >
</Section>

<Section
    id="guide-eingeklappt"
    title={t("sec.guide-eingeklappt")}
    desc={t("sec.guide-eingeklappt.desc")}
    disabled={!guideEnabled}
>
    <Field label={t("field.guideMiniText")} desc={fd("guide.miniGuide.iconOnly")} variant="select"
        ><Segmented
            path="guide.miniGuide.iconOnly"
            options={elementVisibilityOptions}
            bool
            disabled={!guideEnabled || surface !== "standard"}
            ariaLabel={t("field.guideMiniText")}
        /></Field
    >
</Section>

<Section
    id="guide-group-order"
    title={t("sec.guide-group-order")}
    desc={t("sec.guide-group-order.desc")}
    disabled={!guideEnabled}
>
    <DragList items={groupOrder} onReorder={onGroupReorder} children={groupOrderRow} />
</Section>

{#each groupOrder as gid (gid)}
    {@const def = getGroupDef(gid)}
    {#if def}
        {@const orderedEntryKeys = def.entryKeys.slice().sort((a, b) => {
            const ia = entryOrder.indexOf(a);
            const ib = entryOrder.indexOf(b);
            return (ia === -1 ? Number.MAX_SAFE_INTEGER : ia) - (ib === -1 ? Number.MAX_SAFE_INTEGER : ib);
        })}
        <Section
            id={`guide-group-${gid}`}
            title={t(def.labelKey as never)}
            desc={t(`sec.guide-group-${gid}.desc` as never)}
            toggleKey={`guide.entries.groups.hidden.${gid}`}
            toggleInverted
            disabled={!guideEnabled}
        >
            <DragList items={orderedEntryKeys} onReorder={onEntryReorder} children={entryRow} />
        </Section>
    {/if}
{/each}

<Section
    id="guide-showmore"
    title={t("sec.guide-showmore")}
    desc={t("sec.guide-showmore.desc")}
    disabled={!guideEnabled || surface === "hidden"}
>
    <Field label={t("field.guideShowMoreButton")} desc={fd("guide.showMoreButton")} variant="select"
        ><Segmented
            path="guide.showMoreButton"
            options={showOptions}
            bool
            onChange={onShowMoreButtonChange}
            ariaLabel={t("field.guideShowMoreButton")}
        /></Field
    >
    <Field label={t("field.guideShowMoreDefault")} desc={fd("guide.showMoreDefault")} variant="select"
        ><Segmented
            path="guide.showMoreDefault"
            options={stateOptions}
            bool
            disabled={showMoreLocked}
            ariaLabel={t("field.guideShowMoreDefault")}
        /></Field
    >
</Section>
