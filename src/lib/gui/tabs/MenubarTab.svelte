<script lang="ts">
    /**
     * Menubar tab: 5 flat sections for the YouTube topbar (masthead) tweaks.
     *
     * Sections in spatial order (mirrors the masthead left → right): left side (logo),
     * search bar, right side (create/notifications), custom buttons (reorderable via DnD),
     * appearance. Each section header owns its own segment gate (design-contracts.md) — toggling it
     * enables/disables only that segment's settings; the feature reads the same flag.
     * The hamburger belongs to the guide feature (`guide.launcher`) and is controlled in
     * the Menu-Sidebar category only.
     *
     * The appearance card groups coupled controls with subsection headings: per bar the
     * alignment sits next to its spacing (spacing only applies with a matching alignment),
     * then the shared button spacing, then the header's idle opacity and animation.
     *
     * All select-like fields are v12 segmented controls; custom buttons are DraggableRows.
     */
    import Section from "../components/Section.svelte";
    import Field from "../components/Field.svelte";
    import Stepper from "../components/Stepper.svelte";
    import Segmented from "../components/Segmented.svelte";
    import DraggableRow from "../components/DraggableRow.svelte";
    import DragList from "../components/DragList.svelte";
    import { store } from "../../stores/settings.svelte";
    import { t } from "../i18n.svelte";
    import { getFieldDescKey } from "../model/catalog-utils";
    import { MASTHEAD_ANIM_OPTIONS, MASTHEAD_OPACITY_OPTIONS } from "../model/catalog";
    import { VISIBILITY_OPTIONS } from "../model/boolean-options";
    import { REM_PX_ALTERNATIVE } from "../model/stepper-units";

    /* * Mandatory field descriptions come from the catalog/i18n, the same source the
         catalog renderer uses (design-contracts.md). */
    const fd = (path: string): string => {
        const key = getFieldDescKey(path);
        return key ? t(key as never) : "";
    };

    // * The button-order rows follow the buttons segment gate (the Section body follows its own).
    const buttonsEnabled = $derived(Boolean(store.getByPath("styling.masthead.buttonsEnabled")));
    const idleOpacity = $derived(Number(store.getByPath("styling.masthead.toprowOpacityIdle") ?? 100));

    const BUTTON_KEYS = [
        "history",
        "subscriptions",
        "playlists",
        "watchLater",
        "likedVideos",
        "myVideos",
        "downloads",
        "settings",
    ] as const;

    const BUTTON_LABEL_KEYS: Record<string, string> = {
        history: "field.historyButton",
        subscriptions: "field.subscriptionsButton",
        playlists: "field.playlistsButton",
        watchLater: "field.watchLaterButton",
        likedVideos: "field.likedVideosButton",
        myVideos: "field.myVideosButton",
        downloads: "field.downloadsButton",
        settings: "field.settingsButton",
    };

    const buttonOrder = $derived<string[]>(
        (store.getByPath("styling.masthead.buttonOrder") as string[] | undefined) ?? [...BUTTON_KEYS],
    );

    function onReorder(draggedId: string, targetId: string, position: "before" | "after"): void {
        const current = [...buttonOrder];
        const draggedIdx = current.indexOf(draggedId);
        if (draggedIdx === -1) return;
        current.splice(draggedIdx, 1);
        let targetIdx = current.indexOf(targetId);
        if (targetIdx === -1) {
            current.push(draggedId);
        } else {
            if (position === "after") targetIdx += 1;
            current.splice(targetIdx, 0, draggedId);
        }
        store.setByPath("styling.masthead.buttonOrder", current);
    }

    function onKeyboardMove(id: string, dir: -1 | 1): void {
        const current = [...buttonOrder];
        const idx = current.indexOf(id);
        if (idx === -1) return;
        const target = idx + dir;
        if (target < 0 || target >= current.length) return;
        current.splice(idx, 1);
        current.splice(target, 0, id);
        store.setByPath("styling.masthead.buttonOrder", current);
    }

    const positionOptions = $derived([
        { value: "left", label: t("opt.btnLeft") },
        { value: "none", label: t("opt.btnNone") },
        { value: "right", label: t("opt.btnRight") },
    ]);

    const notificationOptions = $derived([
        { value: "default", label: t("opt.notifDefault") },
        { value: "always", label: t("opt.notifAlways") },
        { value: "empty", label: t("opt.notifEmpty") },
    ]);

    const logoModeOptions = $derived([
        { value: "default", label: t("opt.logoDefault") },
        { value: "no-country", label: t("opt.logoNoCountry") },
        { value: "logo-only", label: t("opt.logoOnly") },
        { value: "logo-only-muted", label: t("opt.logoOnlyMuted") },
        { value: "custom-home", label: t("opt.logoHome") },
        { value: "hide", label: t("opt.logoHide") },
    ]);

    const opacityOptions = $derived(
        MASTHEAD_OPACITY_OPTIONS.map((option) => ({
            value: option.value,
            label: t(option.labelKey as never),
            suffix: option.labelSuffix,
        })),
    );

    const animSpeedOptions = $derived(
        MASTHEAD_ANIM_OPTIONS.map((option) => ({
            value: option.value,
            label: t(option.labelKey as never),
            suffix: option.labelSuffix,
        })),
    );

    const visibilityOptions = $derived(
        VISIBILITY_OPTIONS.map((option) => ({ value: option.value, label: t(option.labelKey as never) })),
    );
</script>

{#snippet buttonRow(key: string)}
    <DraggableRow
        id={key}
        label={t(BUTTON_LABEL_KEYS[key] as never)}
        dragType="button"
        {onReorder}
        {onKeyboardMove}
        disabled={!buttonsEnabled}
    >
        <Segmented
            path={`styling.masthead.${key}Button`}
            options={positionOptions}
            ariaLabel={t(BUTTON_LABEL_KEYS[key] as never)}
        />
    </DraggableRow>
{/snippet}

<!-- * 1. Left masthead area (logo) — the hamburger belongs to the guide feature and is
       controlled in the Menu-Sidebar category only. -->
<Section
    id="masthead-left"
    title={t("sec.masthead-left")}
    desc={t("sec.masthead-left.desc")}
    toggleKey="styling.masthead.leftEnabled"
>
    <Field label={t("field.logoMode")} desc={fd("styling.masthead.logoMode")} variant="select"
        ><Segmented path="styling.masthead.logoMode" options={logoModeOptions} ariaLabel={t("field.logoMode")} /></Field
    >
</Section>

<Section
    id="masthead-search"
    title={t("sec.masthead-search")}
    desc={t("sec.masthead-search.desc")}
    toggleKey="styling.masthead.searchEnabled"
>
    <Field label={t("field.searchWidth")} desc={fd("styling.masthead.searchWidthPct")} variant="select"
        ><Stepper
            path="styling.masthead.searchWidthPct"
            min={20}
            max={80}
            unit="vw"
            label={t("field.searchWidth")}
        /></Field
    >
    <Field label={t("field.hideSearchButton")} desc={fd("styling.masthead.hideSearchButton")} variant="select"
        ><Segmented
            path="styling.masthead.hideSearchButton"
            options={visibilityOptions}
            bool
            ariaLabel={t("field.hideSearchButton")}
        /></Field
    >
    <Field label={t("field.hideMicButton")} desc={fd("styling.masthead.hideMicButton")} variant="select"
        ><Segmented
            path="styling.masthead.hideMicButton"
            options={visibilityOptions}
            bool
            ariaLabel={t("field.hideMicButton")}
        /></Field
    >
</Section>

<Section
    id="masthead-right"
    title={t("sec.masthead-right")}
    desc={t("sec.masthead-right.desc")}
    toggleKey="styling.masthead.rightEnabled"
>
    <Field label={t("field.hideCreateButton")} desc={fd("styling.masthead.hideCreateButton")} variant="select"
        ><Segmented
            path="styling.masthead.hideCreateButton"
            options={visibilityOptions}
            bool
            ariaLabel={t("field.hideCreateButton")}
        /></Field
    >
    <Field label={t("field.hideNotification")} desc={fd("styling.masthead.hideNotification")} variant="select"
        ><Segmented path="styling.masthead.hideNotification" options={notificationOptions} /></Field
    >
</Section>

<Section
    id="masthead-buttons"
    title={t("sec.masthead-buttons")}
    desc={t("sec.masthead-buttons.desc")}
    toggleKey="styling.masthead.buttonsEnabled"
>
    <DragList items={buttonOrder} {onReorder} children={buttonRow} />
</Section>

<Section
    id="masthead-styling"
    title={t("sec.masthead-styling")}
    desc={t("sec.masthead-styling.desc")}
    toggleKey="styling.masthead.stylingEnabled"
>
    <!-- ! Numeric rem values — masthead.ts appends the unit for the inline styles. -->
    <p class="yt-tweaks-subsection">{t("subsec.masthead.leftBar")}</p>
    <Field label={t("field.leftBarAlign")} desc={fd("styling.masthead.leftBarAlign")} variant="select"
        ><Segmented
            path="styling.masthead.leftBarAlign"
            options={[
                { value: "logo", label: t("opt.barAlignLogo") },
                { value: "center", label: t("opt.barAlignCenter") },
                { value: "search", label: t("opt.barAlignSearchLeft") },
            ]}
            ariaLabel={t("field.leftBarAlign")}
        /></Field
    >
    <Field label={t("field.logoSpacing")} desc={fd("styling.masthead.logoSpacing")} variant="select"
        ><Stepper
            path="styling.masthead.logoSpacing"
            min={0}
            max={5}
            step={0.1}
            unit="rem"
            unitPath="styling.masthead.logoSpacingUnit"
            unitAlternatives={REM_PX_ALTERNATIVE}
            label={t("field.logoSpacing")}
        /></Field
    >

    <p class="yt-tweaks-subsection">{t("subsec.masthead.rightBar")}</p>
    <Field label={t("field.rightBarAlign")} desc={fd("styling.masthead.rightBarAlign")} variant="select"
        ><Segmented
            path="styling.masthead.rightBarAlign"
            options={[
                { value: "buttons", label: t("opt.barAlignButtons") },
                { value: "center", label: t("opt.barAlignCenter") },
                { value: "search", label: t("opt.barAlignSearch") },
            ]}
            ariaLabel={t("field.rightBarAlign")}
        /></Field
    >
    <Field label={t("field.rightSpacing")} desc={fd("styling.masthead.rightSpacing")} variant="select"
        ><Stepper
            path="styling.masthead.rightSpacing"
            min={0}
            max={5}
            step={0.1}
            unit="rem"
            unitPath="styling.masthead.rightSpacingUnit"
            unitAlternatives={REM_PX_ALTERNATIVE}
            label={t("field.rightSpacing")}
        /></Field
    >

    <p class="yt-tweaks-subsection">{t("subsec.masthead.buttonSpacing")}</p>
    <Field label={t("field.buttonSpacing")} desc={fd("styling.masthead.buttonSpacing")} variant="select"
        ><Stepper
            path="styling.masthead.buttonSpacing"
            min={0}
            max={2}
            step={0.05}
            unit="rem"
            unitPath="styling.masthead.buttonSpacingUnit"
            unitAlternatives={REM_PX_ALTERNATIVE}
            label={t("field.buttonSpacing")}
        /></Field
    >

    <p class="yt-tweaks-subsection">{t("subsec.masthead.idle")}</p>
    <Field label={t("field.toprowOpacityIdle")} desc={fd("styling.masthead.toprowOpacityIdle")} variant="select"
        ><Segmented
            path="styling.masthead.toprowOpacityIdle"
            options={opacityOptions}
            num
            ariaLabel={t("field.toprowOpacityIdle")}
        /></Field
    >
    <Field label={t("field.toprowAnimSpeed")} desc={fd("styling.masthead.toprowAnimSpeed")} variant="select"
        ><Segmented
            path="styling.masthead.toprowAnimSpeed"
            options={animSpeedOptions}
            num
            disabled={idleOpacity === 100}
            ariaLabel={t("field.toprowAnimSpeed")}
        /></Field
    >
</Section>
