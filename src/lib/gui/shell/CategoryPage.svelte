<script lang="ts">
    /**
     * Category page: v12 catbar (cathead + chip index) and the category body.
     * Standard categories render from the field catalog; bespoke categories keep
     * their dedicated tab components (drag lists / debug tools).
     */
    import Icon from "../components/Icon.svelte";
    import SectionList from "../components/SectionList.svelte";
    import MenubarTab from "../tabs/MenubarTab.svelte";
    import GuideSidebarTab from "../tabs/GuideSidebarTab.svelte";
    import SystemTab from "../tabs/SystemTab.svelte";
    import { UI_ICONS } from "../icons";
    import { CATEGORIES, type CategoryId } from "../navigation/categories";
    import { visibleSections } from "../model/catalog-utils";
    import { store } from "../../stores/settings.svelte";
    import { t } from "../i18n.svelte";
    import { chipRevealTarget } from "./chip-reveal";
    import { motionBehavior } from "./motion";
    import { attachPanScroll } from "./pan-scroll";

    let {
        catId,
        activeSectionId,
        onBack,
        onNext,
        onChip,
    }: {
        catId: CategoryId;
        activeSectionId: string | null;
        onBack: () => void;
        onNext: (catId: CategoryId) => void;
        onChip: (sectionId: string) => void;
    } = $props();

    const navCategories = $derived(CATEGORIES.filter((category) => category.id !== "about"));
    const category = $derived(CATEGORIES.find((entry) => entry.id === catId));
    const nextCategory = $derived.by(() => {
        const index = navCategories.findIndex((entry) => entry.id === catId);
        return navCategories[(index + 1) % navCategories.length] ?? null;
    });

    let chipsEl: HTMLDivElement | null = $state(null);
    let canPrev = $state(false);
    let canNext = $state(false);
    let scrollable = $state(false);
    let dragging = $state(false);

    // * Visible cards only: `visibleWhen` hides whole sections (e.g. the chips mode switch), so
    //   the chip index and the fallback active chip must follow that list.
    const sectionChips = $derived(
        visibleSections(catId, store.settings).map((section) => {
            const meta = category?.sections.find((entry) => entry.id === section.id);
            return { id: section.id, label: meta ? t(meta.labelKey as never) : section.id };
        }),
    );

    const effectiveActiveSectionId = $derived(
        activeSectionId && sectionChips.some((section) => section.id === activeSectionId)
            ? activeSectionId
            : (sectionChips[0]?.id ?? null),
    );

    // * Roving tab stop: follows the active section, but Arrow/Home/End move it to the focused
    //   chip without changing the active section (v12 toolbar behavior). The effect below
    //   initializes it once the track is bound.
    let tabStopId = $state<string | null>(null);

    function updateArrows(): void {
        if (!chipsEl) return;
        const max = chipsEl.scrollWidth - chipsEl.clientWidth;
        scrollable = max > 1;
        canPrev = scrollable && chipsEl.scrollLeft > 1;
        canNext = scrollable && chipsEl.scrollLeft < max - 1;
    }

    function scrollChips(direction: -1 | 1): void {
        if (!chipsEl) return;
        const step = Math.max(120, chipsEl.clientWidth * 0.66);
        chipsEl.scrollBy({ left: direction * step, behavior: motionBehavior() });
    }

    function revealActiveChip(chip: HTMLElement): void {
        if (!chipsEl) return;
        const target = chipRevealTarget(
            chipsEl.getBoundingClientRect(),
            chip.getBoundingClientRect(),
            chipsEl.scrollLeft,
        );
        if (target === null) return;
        chipsEl.scrollTo({ left: Math.max(0, target), behavior: motionBehavior() });
    }

    /* * The track is destroyed when a category drops to a single chip and recreated when it
         grows back (startpage/custom never render it). Binding the listeners in an effect
         keyed on `chipsEl` re-attaches them to the new node and tears them down with the old
         one; a mount-only listener would stay attached to the detached node. */
    $effect(() => {
        const el = chipsEl;
        if (!el) return;
        updateArrows();
        const onScroll = (): void => updateArrows();
        el.addEventListener("scroll", onScroll, { passive: true });
        const observer =
            typeof ResizeObserver !== "undefined"
                ? new ResizeObserver(() => {
                      updateArrows();
                  })
                : null;
        observer?.observe(el);
        return () => {
            el.removeEventListener("scroll", onScroll);
            observer?.disconnect();
        };
    });

    $effect(() => {
        const active = effectiveActiveSectionId;
        const track = chipsEl;
        if (!active || !track) return;
        tabStopId = active;
        const chip = track.querySelector<HTMLElement>(`[data-chip="${active}"]`);
        if (chip) revealActiveChip(chip);
    });

    /* * A category switch swaps the chip list without resizing the track (no ResizeObserver
         tick), so the overflow/arrow state must be re-measured explicitly. */
    $effect(() => {
        if (!catId) return;
        updateArrows();
    });

    /* * Left-button panning mirrors the segmented track (`pan-scroll.ts`): mouse and pen
         drag the chip row, touch keeps the browser's native scroll gesture. The helper
         swallows the click that ends a pan, so a plain click still activates its chip. */
    $effect(() => {
        const el = chipsEl;
        if (!el) return;
        return attachPanScroll(el, {
            onDragChange: (value) => {
                dragging = value;
            },
        });
    });

    function onChipsKeydown(event: KeyboardEvent, index: number): void {
        if (!category) return;
        const chips = Array.from(chipsEl?.querySelectorAll<HTMLElement>("[data-chip]") ?? []);
        let next = index;
        if (event.key === "ArrowRight") next = Math.min(chips.length - 1, index + 1);
        else if (event.key === "ArrowLeft") next = Math.max(0, index - 1);
        else if (event.key === "Home") next = 0;
        else if (event.key === "End") next = chips.length - 1;
        else return;
        event.preventDefault();
        const nextChip = chips[next];
        if (!nextChip) return;
        tabStopId = nextChip.dataset.chip ?? null;
        nextChip.focus();
    }
</script>

{#if category}
    <div class="yt-tweaks-catpage">
        <div class="yt-tweaks-catbar">
            <header class="yt-tweaks-cathead yt-tweaks-cathead--atelier">
                <button
                    type="button"
                    class="yt-tweaks-cat-back"
                    data-act="cat-back"
                    aria-label={t("a11y.backToCategories")}
                    title={t("nav.back")}
                    onclick={onBack}
                >
                    <Icon path={UI_ICONS.back} size={18} />
                </button>
                <h1 class="yt-tweaks-cat-title" tabindex="-1">{t(category.labelKey as never)}</h1>
                {#if nextCategory}
                    <button
                        type="button"
                        class="yt-tweaks-nextcat"
                        data-act="next-cat"
                        aria-label={t("a11y.nextCategory", { name: t(nextCategory.labelKey as never) })}
                        title={t("a11y.nextCategory", { name: t(nextCategory.labelKey as never) })}
                        onclick={() => onNext(nextCategory.id)}
                    >
                        <span class="yt-tweaks-nextcat-text">
                            <span class="yt-tweaks-nextcat-label">{t("nav.next")}:</span>
                            <span class="yt-tweaks-nextcat-name">{t(nextCategory.labelKey as never)}</span>
                        </span>
                        <span class="yt-tweaks-nextcat-go" aria-hidden="true">
                            <Icon path={UI_ICONS.chevron} size={18} />
                        </span>
                    </button>
                {/if}
            </header>

            {#if sectionChips.length > 1}
                <div class="yt-tweaks-secindex">
                    <div class="yt-tweaks-secindex-inner">
                        <button
                            type="button"
                            class="yt-tweaks-secarrow"
                            data-act="chips-prev"
                            aria-label={t("a11y.chipsPrev")}
                            hidden={!scrollable}
                            disabled={!scrollable || !canPrev}
                            onclick={() => scrollChips(-1)}
                        >
                            <Icon path={UI_ICONS.back} size={16} strokeWidth="1.7" />
                        </button>
                        <div
                            class="yt-tweaks-secindex-track"
                            class:is-scrollable={scrollable}
                            class:is-dragging={dragging}
                            bind:this={chipsEl}
                            role="toolbar"
                            aria-label={t("nav.sections")}
                            aria-orientation="horizontal"
                        >
                            {#each sectionChips as section, index (section.id)}
                                <button
                                    type="button"
                                    class="yt-tweaks-chip"
                                    class:is-active={effectiveActiveSectionId === section.id}
                                    data-chip={section.id}
                                    data-act="sec-jump"
                                    tabindex={tabStopId === section.id ? 0 : -1}
                                    aria-current={effectiveActiveSectionId === section.id ? "true" : undefined}
                                    onclick={() => onChip(section.id)}
                                    onkeydown={(event) => onChipsKeydown(event, index)}
                                >
                                    {section.label}
                                </button>
                            {/each}
                        </div>
                        <button
                            type="button"
                            class="yt-tweaks-secarrow"
                            data-act="chips-next"
                            aria-label={t("a11y.chipsNext")}
                            hidden={!scrollable}
                            disabled={!scrollable || !canNext}
                            onclick={() => scrollChips(1)}
                        >
                            <Icon path={UI_ICONS.chevron} size={16} strokeWidth="1.7" />
                        </button>
                    </div>
                </div>
            {/if}
        </div>

        <div class="yt-tweaks-page yt-tweaks-page--atelier">
            <div class="yt-tweaks-sections">
                {#if catId === "menubar"}
                    <MenubarTab />
                {:else if catId === "guide-sidebar"}
                    <GuideSidebarTab />
                {:else if catId === "system"}
                    <SystemTab />
                {:else}
                    <SectionList {catId} />
                {/if}
            </div>
        </div>
    </div>
{/if}
