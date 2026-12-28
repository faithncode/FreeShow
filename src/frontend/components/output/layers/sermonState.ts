import { get, writable } from "svelte/store"
import { getLayoutState, getSermonLayout, isSermonLayout, SERMON_LAYOUTS, SERMON_MODES, type SermonLayoutChoice, type SermonLayoutState, type SermonMode } from "../../../../common/sermonLayouts"
import type { Output, OutSlide } from "../../../../types/Output"
import { outputs } from "../../../stores"

// what each output really shows, told by the output windows
export const shownSermonLayouts = writable<{ [outputId: string]: SermonLayoutState["layout"] }>({})

// the outputs where Live Sermon has been set
const getOutputIds = (outputId?: string) =>
    Object.entries(get(outputs))
        .filter(([id, output]) => output.enabled && !output.stageOutput && output.sermonMode && (!outputId || id === outputId))
        .map(([id]) => id)

// a camera that stays, for all slides of one show
const getHoldKey = (slide: OutSlide | null | undefined) => `*${slide?.id || ""}`
export const isHeld = (output: Output | undefined) => !!output?.sermonLayout?.slide.startsWith("*")

const getSlideKey = (slide: OutSlide | null | undefined) => (slide ? `${slide.id}_${slide.layout}_${slide.index}` : "")

export function getLayoutChoice(output: Output | undefined, slide: OutSlide | null | undefined): SermonLayoutChoice {
    if (output?.sermonMode !== "camera") return "text"
    return output.sermonLayout && [getHoldKey(slide), getSlideKey(slide)].includes(output.sermonLayout.slide) ? output.sermonLayout.layout : "auto"
}

export function setSermonMode({ mode, outputId }: { mode?: SermonMode; outputId?: string }) {
    if (!mode || !SERMON_MODES.includes(mode)) return { error: "Unknown mode", modes: SERMON_MODES }
    if (outputId && !get(outputs)[outputId]) return { error: "Unknown output" }
    const ids = outputId ? [outputId] : getOutputIds()
    if (!ids.length) return { error: "Set Live Sermon for an output in Settings, Outputs first" }

    outputs.update((a) => {
        ids.forEach((id) => {
            if (a[id].sermonMode !== mode) delete a[id].sermonLayout
            a[id].sermonMode = mode
        })
        return a
    })
    return { mode, outputs: ids }
}

// goes up with every click on a slide
export const slideTakes = writable(0)

// Clicked in the list: the slide with its planned shot, or without a camera. This also ends a camera that was kept.
// True if the slide is live already, and only its shot changes.
export function takeSlide(slide: OutSlide, shot: "auto" | "text"): boolean {
    slideTakes.update((a) => a + 1)
    const key = getSlideKey(slide)
    const ids = getOutputIds().filter((id) => get(outputs)[id].sermonMode === "camera" && getLayoutChoice(get(outputs)[id], slide) !== shot)
    if (!ids.length) return false

    const isLive = ids.every((id) => getSlideKey(get(outputs)[id].out?.slide) === key)
    outputs.update((a) => {
        ids.forEach((id) => {
            if (shot === "auto") delete a[id].sermonLayout
            else a[id].sermonLayout = { layout: shot, slide: key }
        })
        return a
    })
    return isLive
}

export const getTakeKey = () => `${getSlideKey(get(outputs)[getSermonOutputId()]?.out?.slide)}_${get(slideTakes)}`

// for the slide that is shown now, the next slide has its own layout
// a camera without the slide stays until something else is chosen, so the operator can go on with the slides
export function setSermonLayout({ layout, hold, outputId }: { layout?: string; hold?: boolean; outputId?: string }) {
    if (layout !== "auto" && !isSermonLayout(layout)) return { error: "Unknown layout", layouts: getSermonLayouts() }
    const ids = getOutputIds(outputId).filter((id) => get(outputs)[id].sermonMode === "camera")
    if (!ids.length) return { error: "No output has Live Sermon with cameras" }

    if (layout !== "auto" && !ids.some((id) => get(outputs)[id].out?.slide)) return { error: "No slide is shown" }

    outputs.update((a) => {
        ids.forEach((id) => {
            if (layout === "auto") delete a[id].sermonLayout
            else a[id].sermonLayout = { layout, slide: (hold ?? getSermonLayout(layout).plain) ? getHoldKey(a[id].out?.slide) : getSlideKey(a[id].out?.slide) }
        })
        return a
    })
    return { layout, outputs: ids }
}

export function getSermonOutputId(outputId?: string) {
    const ids = getOutputIds(outputId)
    return ids.find((id) => get(outputs)[id].sermonMode === "camera") || ids[0] || ""
}

export function getSermonLayoutState({ outputId }: { outputId?: string } = {}): SermonLayoutState {
    const id = getSermonOutputId(outputId)
    const mode = get(outputs)[id]?.sermonMode || "normal"
    // without cameras the switcher keeps its own layout
    return getLayoutState(mode, (mode === "camera" && get(shownSermonLayouts)[id]) || null)
}

export const getSermonLayouts = () => [{ id: "auto", name: "Planned for each slide" }, ...Object.entries(SERMON_LAYOUTS).map(([id, { name }]) => ({ id, name }))]
