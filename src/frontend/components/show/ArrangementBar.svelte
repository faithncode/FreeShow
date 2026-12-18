<script lang="ts">
    import { uid } from "uid"
    import { getGroupNames } from "../../../common/stanza"
    import { getSongRefs } from "../stage/stanzaRefs"
    import { cachedShowsData, outputs, showsCache } from "../../stores"
    import { clone } from "../helpers/array"
    import { history, updateOutputSlideIndexes } from "../helpers/history"
    import { getFirstActiveOutput } from "../helpers/output"
    import { _show } from "../helpers/shows"
    import T from "../helpers/T.svelte"
    import MaterialDropdown from "../inputs/MaterialDropdown.svelte"
    import { addToArrangement, moveInArrangement, removeFromArrangement } from "./arrangement"
    import { getSlideGroups } from "./tools/groups"

    // The order of the song: its groups, and the arrangement made of them. The slides, main screen and stage follow it.

    export let showId: string
    export let layoutId: string
    export let layouts: { id: string; name: string }[] = []
    export let locked = false
    export let onSelect: (id: string) => void
    export let onNew: (e: any) => void

    $: currentShow = $showsCache[showId]
    $: order = (currentShow?.layouts?.[layoutId]?.slides || []).filter(Boolean)

    $: allGroups = (getSlideGroups(showId, $showsCache, $cachedShowsData) as any[]).filter((a) => currentShow?.slides?.[a.id])
    $: groupData = Object.fromEntries(allGroups.map((a) => [a.id, a])) as { [key: string]: any }
    // in the order they are used, then the ones that are not
    $: groupList = [...new Set([...order.map((a) => a.id), ...allGroups.map((a) => a.id)])].filter((id) => groupData[id])

    // named as on the stanza cards, so a verse with the chorus key reads "Chorus" here too
    $: names = currentShow ? getGroupNames(getSongRefs(showId, layoutId), currentShow.slides) : {}
    const getName = (data: any, id: string, stanzaNames: { [id: string]: string }) => stanzaNames[id] || data[id]?.group || "—"
    const getColor = (data: any, id: string) => data[id]?.color || ""

    // the place in the arrangement that is on the main screen
    $: liveIndex = getLiveIndex($outputs, order)
    function getLiveIndex(_updater: any, _order: any) {
        const slide = getFirstActiveOutput($outputs)?.out?.slide
        if (!slide || slide.id !== showId || slide.layout !== layoutId || slide.index === undefined) return -1

        const ref: any = _show(showId).layouts([layoutId]).ref()[0]?.[slide.index]
        return (ref?.type === "child" ? ref.parent?.index : ref?.index) ?? -1
    }

    function save(newOrder: any[]) {
        if (locked || newOrder === order || !currentShow?.layouts?.[layoutId]) return

        const layout = clone(currentShow.layouts[layoutId])
        layout.slides = clone(newOrder)
        const previousRef = _show(showId).layouts([layoutId]).ref()[0] || []
        history({ id: "UPDATE", newData: { key: "layouts", subkey: layoutId, data: layout }, oldData: { id: showId }, location: { page: "show", id: "show_layout" } })
        // what is on the main screen stays the same slide
        updateOutputSlideIndexes(showId, layoutId, previousRef, _show(showId).layouts([layoutId]).ref()[0] || [])
    }

    function add(id: string, at = order.length) {
        const copyOf = order.find((a) => a.id === id) || Object.values(currentShow?.layouts || {}).flatMap((a) => a.slides).find((a) => a?.id === id)
        save(addToArrangement(order, id, at, copyOf))
    }

    // DRAG

    // its own type, so the slides and project below don't take it as theirs
    let dragging: { id: string; index?: number } | null = null
    let dropAt: number | null = null
    let dragKey = ""

    function dragStart(e: DragEvent, id: string, index?: number) {
        e.stopPropagation()
        dragKey = uid()
        e.dataTransfer?.setData("text/plain", dragKey)
        dragging = { id, index }
    }
    function dragEnd() {
        dragging = null
        dropAt = null
    }

    function dragOver(e: DragEvent, index?: number) {
        if (!dragging || locked) return
        e.preventDefault()
        e.stopPropagation()

        if (index === undefined) dropAt = order.length
        else {
            const box = (e.currentTarget as HTMLElement).getBoundingClientRect()
            dropAt = e.clientX > box.left + box.width / 2 ? index + 1 : index
        }
    }
    function drop(e: DragEvent) {
        if (!dragging || dropAt === null) return
        e.preventDefault()
        e.stopPropagation()

        if (dragging.index === undefined) add(dragging.id, dropAt)
        else save(moveInArrangement(order, dragging.index, dropAt))
        dragEnd()
    }

    // dragged back up to the groups, it is taken out
    function overGroups(e: DragEvent) {
        if (dragging?.index === undefined || locked) return
        e.preventDefault()
        e.stopPropagation()
        dropAt = null
    }
    function dropOnGroups(e: DragEvent) {
        if (dragging?.index === undefined) return
        e.preventDefault()
        e.stopPropagation()
        save(removeFromArrangement(order, dragging.index))
        dragEnd()
    }
</script>

{#if groupList.length}
    <div class="arrangementBar" role="none" on:mousedown|stopPropagation>
        <div class="row groupRow" role="list" on:dragover={overGroups} on:drop={dropOnGroups}>
            <span class="label"><T id="show.arrangement_groups" /></span>
            <div class="chips">
                {#each groupList as id (id)}
                    <button class="chip" style="--color: {getColor(groupData, id) || 'var(--primary-lighter)'};" draggable={!locked} disabled={locked} data-group={id} on:dragstart={(e) => dragStart(e, id)} on:dragend={dragEnd} on:click|stopPropagation={() => add(id)}>
                        {getName(groupData, id, names)}
                    </button>
                {/each}
            </div>
        </div>

        <div class="row">
            <span class="picker">
                <MaterialDropdown label="show.arrangement" options={layouts.map((a) => ({ value: a.id, label: a.name }))} value={layoutId} on:change={(e) => onSelect(e.detail)} addNew={locked ? "" : "show.new_arrangement"} on:new={onNew} inline />
            </span>
            <div class="chips order" role="list" on:dragover={(e) => dragOver(e)} on:drop={drop}>
                {#each order as entry, i (i)}
                    <span class="chip placed" class:live={i === liveIndex} class:before={dropAt === i} class:after={dropAt === order.length && i === order.length - 1} style="--color: {getColor(groupData, entry.id) || 'var(--primary-lighter)'};" role="listitem" draggable={!locked} data-index={i} on:dragstart={(e) => dragStart(e, entry.id, i)} on:dragend={dragEnd} on:dragover={(e) => dragOver(e, i)}>
                        {getName(groupData, entry.id, names)}
                        {#if !locked && order.length > 1}
                            <button class="remove" data-title="remove" on:click|stopPropagation={() => save(removeFromArrangement(order, i))}>✕</button>
                        {/if}
                    </span>
                {/each}
            </div>
        </div>
    </div>
{/if}

<style>
    .arrangementBar {
        display: flex;
        flex-direction: column;
        gap: 4px;
        padding: 5px 8px;
        font-weight: normal;
        background-color: var(--primary-darkest);
        border-bottom: 1px solid var(--primary-lighter);
    }

    .row {
        display: flex;
        align-items: center;
        gap: 8px;
    }

    .label,
    .picker {
        flex-shrink: 0;
        width: 170px;
        font-size: 0.8em;
    }
    .label {
        opacity: 0.7;
        text-align: end;
    }

    .chips {
        flex: 1;
        display: flex;
        flex-wrap: wrap;
        align-content: center;
        gap: 4px;
        min-height: 26px;
        max-height: 92px;
        overflow-y: auto;
    }
    .order {
        padding: 3px 4px;
        border-radius: 6px;
        background-color: var(--primary-darker);
    }

    .chip {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 2px 9px;
        font: inherit;
        font-size: 0.8em;
        font-weight: 600;
        color: white;
        text-shadow: 0 0 3px rgb(0 0 0 / 0.8);
        background-color: color-mix(in srgb, var(--color) 60%, var(--primary-darkest));
        border: 1px solid var(--color);
        border-radius: 5px;
        cursor: grab;
        user-select: none;
    }
    .chip:disabled {
        cursor: default;
    }
    .chip.live {
        outline: 2px solid white;
        outline-offset: 1px;
    }
    .chip.before {
        box-shadow: -4px 0 0 0 var(--secondary);
    }
    .chip.after {
        box-shadow: 4px 0 0 0 var(--secondary);
    }

    .remove {
        padding: 0;
        font: inherit;
        font-size: 0.8em;
        color: inherit;
        background: none;
        border: none;
        opacity: 0.6;
        cursor: pointer;
    }
    .remove:hover {
        opacity: 1;
    }
</style>
