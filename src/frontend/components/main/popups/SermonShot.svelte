<script lang="ts">
    import { isTextLayout, SERMON_LAYOUTS, SERMON_MODES, type SermonLayoutId } from "../../../../common/sermonLayouts"
    import { activePopup, activeShow, outputs, popupData, showsCache } from "../../../stores"
    import { getLayoutRef } from "../../helpers/show"
    import { _show } from "../../helpers/shows"
    import { refreshOut } from "../../helpers/output"
    import SermonLayer from "../../output/layers/SermonLayer.svelte"
    import { setSermonMode } from "../../output/layers/sermonState"
    import T from "../../helpers/T.svelte"

    // full cameras first, then those with text
    const ids = (Object.keys(SERMON_LAYOUTS) as SermonLayoutId[]).sort((a, b) => Number(isTextLayout(a)) - Number(isTextLayout(b)))

    const showId = $activeShow?.id || ""
    const ref = getLayoutRef(showId)
    const slideIds: string[] = [...new Set<string>(($popupData.indexes || []).map((index: number) => ref[index]?.id))].filter((id) => $showsCache[showId]?.slides?.[id]?.sermon?.animation)
    const number = ($popupData.indexes?.[0] ?? 0) + 1

    $: show = $showsCache[showId]
    $: sermon = show?.sermon
    $: slide = show?.slides?.[slideIds[0]]?.sermon
    $: isTitle = slide?.animation?.type === "art"
    $: planned = isTitle ? "" : slide?.shot || "side"
    $: options = ids.filter((id) => !isTitle || !isTextLayout(id))

    // the layout that is really used, another one when there is no room
    let shown: { [id: string]: string | null } = {}

    function choose(id: SermonLayoutId | "") {
        slideIds.forEach((slideId) => {
            const data = { ...$showsCache[showId].slides[slideId].sermon! }
            if (id) data.chosen = id
            else delete data.chosen
            _show(showId).slides([slideId]).set({ key: "sermon", value: data })
        })
        // show it at once if the slide is on an output
        const liveIds = Object.keys($outputs).filter((id) => {
            const live = $outputs[id].sermonMode ? $outputs[id].out?.slide : null
            return live?.id === showId && slideIds.includes(ref[live.index ?? -1]?.id)
        })
        if (liveIds.length) refreshOut(liveIds)
        activePopup.set(null)
    }

    $: liveOutputs = Object.entries($outputs).filter(([, a]) => a.enabled && !a.stageOutput && a.sermonMode)
</script>

{#each liveOutputs as [id, output]}
    <div class="modes">
        <p>{output.name}</p>
        {#each SERMON_MODES as mode}
            <button class:active={output.sermonMode === mode} on:click={() => setSermonMode({ mode, outputId: id })}><T id="settings.sermon_{mode}" /></button>
        {/each}
    </div>
{/each}

{#if sermon && slide}
    <p class="info">{slideIds.length > 1 ? `${slideIds.length} slides` : `Slide ${number}`}</p>

    <div class="grid">
        <button class="shot" class:active={!slide.chosen} on:click={() => choose("")}>
            <div class="preview"><SermonLayer {sermon} slide={{ ...slide, chosen: undefined }} choice="auto" still /></div>
            <span>Planned{planned ? `: ${SERMON_LAYOUTS[planned]?.name || ""}` : ""}</span>
        </button>

        {#each options as id}
            {@const noRoom = id in shown && shown[id] !== null && shown[id] !== id}
            <button class="shot" class:active={slide.chosen === id} disabled={noRoom} on:click={() => choose(id)}>
                <div class="preview"><SermonLayer {sermon} {slide} choice={id === "text" ? "text" : id} still onShown={(layout) => (shown = { ...shown, [id]: layout })} /></div>
                <span>{SERMON_LAYOUTS[id].name}</span>
                {#if noRoom}<small>No room for the text</small>{/if}
            </button>
        {/each}
    </div>
{/if}

<style>
    button {
        font: inherit;
        color: inherit;
        border: 0;
        cursor: pointer;
        background: var(--primary-darker);
        border-radius: 6px;
    }
    button:hover:not(:disabled) {
        background: var(--hover);
    }

    .modes {
        display: flex;
        align-items: center;
        gap: 6px;
        margin-bottom: 8px;
    }
    .modes p {
        min-width: 90px;
        opacity: 0.8;
    }
    .modes button {
        flex: 1;
        padding: 10px 14px;
    }
    .modes button.active {
        background: var(--secondary);
        color: var(--secondary-text);
    }

    .info {
        margin: 8px 0;
        opacity: 0.7;
    }
    .grid {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 250px));
        gap: 10px;
    }
    .shot {
        padding: 6px;
        text-align: start;
        outline: 3px solid transparent;
    }
    .shot.active {
        outline-color: var(--secondary);
    }
    .shot span {
        display: block;
        padding: 7px 4px 3px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }
    .shot small {
        display: block;
        padding: 0 4px 3px;
    }
    .preview {
        position: relative;
        aspect-ratio: 16 / 9;
        overflow: hidden;
        border-radius: 4px;
        background: black;
    }
    .shot:disabled {
        cursor: not-allowed;
        opacity: 0.35;
    }
</style>
