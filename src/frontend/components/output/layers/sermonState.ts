import { get, writable } from "svelte/store"
import { getLayoutState, isSermonLayout, SERMON_LAYOUTS, SERMON_MODES, type SermonLayoutChoice, type SermonLayoutState, type SermonMode } from "../../../../common/sermonLayouts"
import type { Output, OutSlide } from "../../../../types/Output"
import { outputs } from "../../../stores"

// what each output really shows, told by the output windows
export const shownSermonLayouts = writable<{ [outputId: string]: SermonLayoutState["layout"] }>({})

// the outputs where Live Sermon has been set
const getOutputIds = (outputId?: string) =>
    Object.entries(get(outputs))
        .filter(([id, output]) => output.enabled && !output.stageOutput && output.sermonMode && (!outputId || id === outputId))
        .map(([id]) => id)

const getSlideKey = (slide: OutSlide | null | undefined) => (slide ? `${slide.id}_${slide.layout}_${slide.index}` : "")

export function getLayoutChoice(output: Output | undefined, slide: OutSlide | null | undefined): SermonLayoutChoice {
    if (output?.sermonMode !== "camera") return "text"
    return output.sermonLayout && output.sermonLayout.slide === getSlideKey(slide) ? output.sermonLayout.layout : "auto"
}

export function setSermonMode({ mode, outputId }: { mode?: SermonMode; outputId?: string }) {
    if (!mode || !SERMON_MODES.includes(mode)) return { error: "Unknown mode", modes: SERMON_MODES }
    if (outputId && !get(outputs)[outputId]) return { error: "Unknown output" }
    const ids = outputId ? [outputId] : getOutputIds()
    if (!ids.length) return { error: "Set Live Sermon for an output in Settings, Outputs first" }

    outputs.update((a) => {
        ids.forEach((id) => (a[id].sermonMode = mode))
        return a
    })
    return { mode, outputs: ids }
}

// only for the slide that is shown now, the next slide has its own layout
export function setSermonLayout({ layout, outputId }: { layout?: string; outputId?: string }) {
    if (layout !== "auto" && !isSermonLayout(layout)) return { error: "Unknown layout", layouts: getSermonLayouts() }
    const ids = getOutputIds(outputId).filter((id) => get(outputs)[id].sermonMode === "camera")
    if (!ids.length) return { error: "No output has Live Sermon with cameras" }

    if (layout !== "auto" && !ids.some((id) => get(outputs)[id].out?.slide)) return { error: "No slide is shown" }

    outputs.update((a) => {
        ids.forEach((id) => {
            if (layout === "auto") delete a[id].sermonLayout
            else a[id].sermonLayout = { layout, slide: getSlideKey(a[id].out?.slide) }
        })
        return a
    })
    return { layout, outputs: ids }
}

export function getSermonLayoutState({ outputId }: { outputId?: string } = {}): SermonLayoutState {
    const ids = getOutputIds(outputId)
    const id = ids.find((id) => get(outputs)[id].sermonMode === "camera") || ids[0]
    const mode = get(outputs)[id]?.sermonMode || "normal"
    // without cameras the switcher keeps its own layout
    return getLayoutState(mode, (mode === "camera" && get(shownSermonLayouts)[id]) || null)
}

export const getSermonLayouts = () => [{ id: "auto", name: "Planned for each slide" }, ...Object.entries(SERMON_LAYOUTS).map(([id, { name }]) => ({ id, name }))]
