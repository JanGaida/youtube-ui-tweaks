<script lang="ts">
    /**
     * SectionList: renders one category from the field catalog.
     *
     * * Section metadata (title/desc) comes from CATEGORIES; fields/toggles/dependencies from
     *   CATALOG. Section bodies are disabled when the section switch is off or the section's
     *   `disabledBy` rule MATCHES (group super-switch / master gate) — see
     *   `isSectionBodyDisabled` (same semantics as the old tabs, but centrally driven).
     */
    import Section from "./Section.svelte";
    import FieldRenderer from "./FieldRenderer.svelte";
    import { CATEGORIES, type CategoryId } from "../navigation/categories";
    import { visibleSections, isSectionBodyDisabled } from "../model/catalog-utils";
    import { store } from "../../stores/settings.svelte";
    import { t } from "../i18n.svelte";

    let { catId }: { catId: CategoryId } = $props();

    const category = $derived(CATEGORIES.find((entry) => entry.id === catId));
    // * `visibleWhen` hides whole cards (e.g. separate vs. uniform chip cards) — hidden sections
    //   are neither rendered nor listed by the category chip index / scroll spy.
    const sections = $derived(visibleSections(catId, store.settings));

    function sectionLabel(sectionId: string): { title: string; desc?: string } {
        const meta = category?.sections.find((entry) => entry.id === sectionId);
        return {
            title: meta ? t(meta.labelKey as never) : sectionId,
            desc: meta?.descKey ? t(meta.descKey as never) : undefined,
        };
    }
</script>

{#if category}
    {#each sections as section (section.id)}
        {@const meta = sectionLabel(section.id)}
        <Section
            id={section.id}
            title={meta.title}
            desc={meta.desc}
            toggleKey={section.toggleKey}
            toggleInverted={section.toggleInverted}
            toggleLabelKey={section.toggleLabelKey}
            disabled={isSectionBodyDisabled(section, store.settings)}
        >
            {#each section.fields as field, index (field.path)}
                {#if field.groupKey && (index === 0 || section.fields[index - 1].groupKey !== field.groupKey)}
                    <p class="yt-tweaks-subsection">{t(field.groupKey as never)}</p>
                {/if}
                <FieldRenderer {field} disabled={isSectionBodyDisabled(section, store.settings)} />
            {/each}
        </Section>
    {/each}
{/if}
