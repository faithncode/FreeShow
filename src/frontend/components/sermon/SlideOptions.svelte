<!-- What can be chosen for one slide of a Live Sermon file. The words can not be changed here. -->

<script lang="ts">
    import { SERMON_ICONS, type SermonAnimation, type SermonTexts } from "../../../common/sermonFile"
    import { SERMON_LAYOUTS } from "../../../common/sermonLayouts"
    import { makeList, setKind, splitTexts, type DraftSlide, type SermonKind } from "../../../common/sermonSuggest"
    import { getIconSvg } from "../output/layers/sermonScene"

    export let slides: DraftSlide[]
    export let index: number
    export let change: (slides: DraftSlide[]) => void
    export let chooseShot: () => void

    const NAMES: { [kind in SermonKind]: string } = { title: "Title", verse: "Verse", thought: "One thought", compare: "Not this, but that", timeline: "Ages or years", list: "List", normal: "Normal slide" }

    $: slide = slides[index]
    $: animation = slide.animation
    $: kinds = getKinds(slide)
    let titleAnimation: { [index: number]: SermonAnimation } = {}
    $: if (animation?.type === "art") titleAnimation[index] = animation

    function getKinds({ text, kind }: DraftSlide): SermonKind[] {
        if (!text[0]) return kind === "title" || titleAnimation[index] ? ["title", "normal"] : ["normal"]
        return ["thought", "compare", "timeline", "list", ...(text[1] ? (["verse"] as const) : []), "normal"]
    }

    const update = (changed: Partial<DraftSlide>, at = index) => change(slides.map((a, i) => (i === at ? { ...a, ...changed } : a)))
    const updateAnimation = (changed: any) => update({ animation: { ...animation, ...changed } })

    function changeKind(value: string) {
        const kind = value as SermonKind
        if (kind === "title") return update({ kind, animation: titleAnimation[index] })
        const changed = setKind(slide, kind, slides)
        let next = slides.map((a, i) => (i === index ? changed : a))
        // the other slides of a list can not be a list with a hole in it
        if (slide.animation?.type === "list") next = breakList(next, slide.animation.id)
        change(next)
    }

    const breakList = (all: DraftSlide[], id: string) => all.map((a) => (a.animation?.type === "list" && a.animation.id === id ? setKind(a, "thought", all) : a))

    // HIGHLIGHT

    function getOffset(parent: HTMLElement, node: Node, offset: number) {
        const range = document.createRange()
        range.selectNodeContents(parent)
        range.setEnd(node, offset)
        return range.toString().length
    }

    function highlight(e: MouseEvent, i: number) {
        if (animation?.type !== "thought" && animation?.type !== "timeline") return
        const parent = e.currentTarget as HTMLElement
        const selection = getSelection()
        if (!selection?.rangeCount) return
        const range = selection.getRangeAt(0)
        if (!parent.contains(range.startContainer) || !parent.contains(range.endContainer)) return

        const text = slide.text[i]
        let start = getOffset(parent, range.startContainer, range.startOffset)
        let end = getOffset(parent, range.endContainer, range.endOffset)
        selection.removeAllRanges()

        const key = [...animation.key] as SermonTexts
        if (end <= start) key[i] = ""
        else {
            // whole words, without spaces around them
            while (start < end && /\s/.test(text[start])) start++
            while (end > start && /\s/.test(text[end - 1])) end--
            while (start > 0 && !/\s/.test(text[start - 1])) start--
            while (end < text.length && !/\s/.test(text[end])) end++
            // words that are there more than once: with the words before them, so the right ones are found
            while (start > 0 && text.indexOf(text.slice(start, end)) !== start) start = text.lastIndexOf(" ", start - 2) + 1
            key[i] = text.slice(start, end)
        }
        updateAnimation({ key })
    }

    function getParts(text: string, key: string) {
        const start = key ? text.indexOf(key) : -1
        return start < 0 ? [text, "", ""] : [text.slice(0, start), key, text.slice(start + key.length)]
    }

    // TWO HALVES

    const getWords = (text: string) => [...text.matchAll(/\S+/g)].map((a) => ({ word: a[0], start: a.index! }))
    function split(i: number, start: number) {
        if (animation?.type !== "compare" || !start) return
        const { first, second } = animation
        const starts = slide.text.map((text, t) => (t === i ? start : text.indexOf(second[t], first[t].length)))
        updateAnimation(splitTexts(slide.text, starts))
    }

    // AGES

    function changePoints(value: string) {
        const points = value
            .split(",")
            .map((a) => a.trim())
            .filter(Boolean)
            .slice(0, 6)
        if (points.length < 2) return
        // all slides have the same line
        change(slides.map((a) => (a.animation?.type === "timeline" ? { ...a, animation: { ...a.animation, points, at: Math.min(a.animation.at, points.length - 1) } } : a)))
    }

    // LIST

    $: listStart = animation?.type === "list" ? index - animation.at : 0
    $: listLength = animation?.type === "list" ? animation.items.length : 0
    $: nextSlide = slides[listStart + listLength]
    $: canAdd = listLength > 0 && listLength < 6 && !!nextSlide?.text[0] && !["verse", "list", "title"].includes(nextSlide.kind)

    function changeList(length: number) {
        if (animation?.type !== "list") return
        let next = breakList(slides, animation.id)
        next = [...next]
        makeList(next, listStart, length)
        change(next.map((a, i) => (i >= listStart && i < listStart + length ? { ...a, check: slides[i].check } : a)))
    }
</script>

<label>
    Kind of slide
    <select value={slide.kind} on:change={(e) => changeKind(e.currentTarget.value)}>
        {#each kinds as kind}<option value={kind}>{NAMES[kind]}</option>{/each}
    </select>
</label>

{#if animation?.type === "thought" || animation?.type === "timeline"}
    <p class="name">Drag over the words to highlight</p>
    {#each slide.text as text, i}
        {#if text}
            <!-- svelte-ignore a11y-no-static-element-interactions -->
            <p class="words" on:mouseup={(e) => highlight(e, i)}>
                {#each [getParts(text, animation.key[i])] as [before, key, after]}{before}{#if key}<mark>{key}</mark>{/if}{after}{/each}
            </p>
            {#if animation.key[i]}<button class="small" on:click={() => updateAnimation({ key: animation?.type === "thought" || animation?.type === "timeline" ? animation.key.map((a, k) => (k === i ? "" : a)) : [] })}>Remove highlight</button>{/if}
        {/if}
    {/each}
{/if}

{#if animation?.type === "compare"}
    <p class="name">Click the word where the second half starts</p>
    {#each slide.text as text, i}
        {#if text}
            {@const start = text.indexOf(animation.second[i], animation.first[i].length)}
            <p class="words split">
                {#each getWords(text) as { word, start: at }}<button class:second={at >= start} class:first={at === start} on:click={() => split(i, at)}>{word}</button>{" "}{/each}
            </p>
        {/if}
    {/each}
{/if}

{#if animation?.type === "timeline"}
    <label>
        All numbers, with commas
        <input value={animation.points.join(", ")} on:change={(e) => changePoints(e.currentTarget.value)} />
    </label>
    <p class="name">This slide is at</p>
    <div class="row">
        {#each animation.points as point, i}<button class:active={animation.at === i} on:click={() => updateAnimation({ at: i })}>{point}</button>{/each}
    </div>
{/if}

{#if animation?.type === "list"}
    <p class="name">Slides {listStart + 1} to {listStart + listLength} are shown together</p>
    <div class="row">
        <button disabled={!canAdd} on:click={() => changeList(listLength + 1)}>Add slide {listStart + listLength + 1}</button>
        <button disabled={listLength < 2} on:click={() => changeList(listLength - 1)}>Take off slide {listStart + listLength}</button>
    </div>
{/if}

{#if animation?.type === "thought" || animation?.type === "compare"}
    <p class="name">Icon</p>
    <div class="row icons">
        {#each SERMON_ICONS as icon}
            <button class:active={animation.icon === icon} aria-label={icon} title={icon} on:click={() => updateAnimation({ icon })}>{@html getIconSvg(icon)}</button>
        {/each}
    </div>
{/if}

{#if animation && slide.kind !== "title"}
    <p class="name">Camera shot</p>
    <button class="shot" on:click={chooseShot}>{SERMON_LAYOUTS[slide.shot || "text"]?.name || "No camera"}<span>Change</span></button>
{/if}

{#if slide.kind === "normal"}
    <p class="name">The slide of the presentation is shown, without animation.</p>
{/if}

<style>
    label,
    .name {
        display: block;
        margin: 0 0 6px;
        font-size: 0.9em;
        opacity: 0.85;
    }
    .name,
    label:not(:first-child) {
        margin-top: 16px;
    }
    select,
    input {
        display: block;
        width: 100%;
        margin-top: 6px;
        padding: 9px 10px;
        font: inherit;
        color: var(--text);
        background: var(--primary-darkest);
        border: 1px solid var(--primary-lighter);
        border-radius: 6px;
    }
    .words {
        padding: 10px 12px;
        margin-bottom: 6px;
        line-height: 1.6;
        white-space: pre-wrap;
        background: var(--primary-darkest);
        border-radius: 6px;
        user-select: text;
        cursor: text;
    }
    mark {
        user-select: text;
        color: #1c1200;
        background: #ffd166;
        border-radius: 2px;
    }
    .split {
        cursor: default;
    }
    .split button {
        padding: 1px 2px;
        background: none;
        opacity: 0.65;
        border-radius: 2px;
    }
    .split button.second {
        opacity: 1;
        color: #ffd166;
    }
    .split button.first {
        box-shadow: -3px 0 0 #ffd166;
    }

    button {
        font: inherit;
        color: var(--text);
        background: var(--primary-lighter);
        border: 0;
        border-radius: 6px;
        cursor: pointer;
    }
    button:disabled {
        opacity: 0.35;
        cursor: not-allowed;
    }
    button.active {
        background: var(--secondary);
        color: var(--secondary-text);
    }
    .small {
        padding: 3px 9px;
        margin-bottom: 8px;
        font-size: 0.8em;
    }
    .row {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
    }
    .row button {
        padding: 8px 14px;
    }
    .icons button {
        padding: 6px;
        width: 42px;
        height: 42px;
    }
    .icons :global(svg) {
        width: 100%;
        height: 100%;
        fill: none;
        stroke: currentColor;
        stroke-width: 3.6;
        stroke-linecap: round;
        stroke-linejoin: round;
    }
    .shot {
        display: flex;
        justify-content: space-between;
        width: 100%;
        padding: 10px 12px;
    }
    .shot span {
        opacity: 0.6;
    }
</style>
