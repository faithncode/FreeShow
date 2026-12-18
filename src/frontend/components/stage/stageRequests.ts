import { get } from "svelte/store"
import { OUTPUT, STAGE } from "../../../types/Channels"
import { activeShow, outputs, special, stageContext, stageMark, stagePeekStanza } from "../../stores"
import { toLinked } from "../../link/linkStore"
import { send } from "../../utils/request"
import { getActiveOutputs } from "../helpers/output"
import { _show } from "../helpers/shows"
import { getSongRefs } from "./stanzaRefs"
import { createStageRequests, type LiveStanza } from "./stageRequest"
import { getIdleSeconds } from "./stanzaPress"

// the slide currently on the main screen
export function getLiveSlide() {
    const allOutputs = get(outputs)
    // getActiveOutputs creates a default output if there are none yet
    if (!Object.keys(allOutputs).length) return null
    const activeIds = getActiveOutputs(allOutputs, false, true, true)
    const slide = allOutputs[activeIds[0]]?.out?.slide
    return slide?.id ? slide : null
}


// the stanza currently on the main screen
function getLiveStanza(): LiveStanza {
    const slide = getLiveSlide()
    if (!slide) return null

    const refs = getSongRefs(slide.id, slide.layout)
    const ref = refs[slide.index ?? -1]
    return { showId: slide.id, layout: slide.layout || _show(slide.id).get("settings.activeLayout"), groupId: (ref?.type === "child" ? ref.parent?.id : ref?.id) || null, index: slide.index ?? -1, refs }
}

// the song the stage works with when nothing is on the main screen: the last one shown (so clearing keeps it), or the one opened
let lastShow: { id: string; layout?: string } | null = null
let lastOpenedId = ""

function updateContext() {
    const slide = getLiveSlide()
    const opened = get(activeShow)
    const openedId = opened && (opened.type === undefined || opened.type === "show") ? opened.id : ""

    if (slide && slide.id !== "temp") {
        lastShow = { id: slide.id, layout: slide.layout }
    } else if (!slide && openedId && openedId !== lastOpenedId) {
        // a different song was opened while nothing is on the main screen
        lastShow = { id: openedId }
    } else if (!lastShow && openedId) {
        lastShow = { id: openedId }
    }
    lastOpenedId = openedId

    const context = lastShow && _show(lastShow.id).get() ? lastShow : null
    if (JSON.stringify(context) === JSON.stringify(get(stageContext))) return

    stageContext.set(context)
    send(STAGE, ["STAGE_CONTEXT"], context)
    send(OUTPUT, ["STAGE_CONTEXT"], context)
}

// used when nothing is on the main screen: the song is "not started" (no stanza reached yet)
function getContextStanza(): LiveStanza {
    updateContext()
    const context = get(stageContext)
    if (!context) return null
    return { showId: context.id, layout: context.layout || _show(context.id).get("settings.activeLayout"), groupId: null, index: -1, refs: getSongRefs(context.id, context.layout) }
}

export const stageRequests = createStageRequests({
    getLive: getLiveStanza,
    getContext: getContextStanza,
    getIdleMs: () => getIdleSeconds(get(special)) * 1000,
    publish: (request) => {
        stagePeekStanza.set(request)
        send(STAGE, ["PEEK_STANZA"], request)
        send(OUTPUT, ["STAGE_PEEK_STANZA"], request)
    }
})

// the furthest stanza reached on the main screen: the laptop takes the one of the main computer, so "next unseen" is the same on both
export type StageMark = { song: string; mark: number }
export const getStageMark = (): StageMark => stageRequests.getMark()
export function adoptStageMark(value: StageMark) {
    if (!value || typeof value.song !== "string" || typeof value.mark !== "number") return
    const current = stageRequests.getMark()
    if (current.song === value.song && current.mark === value.mark) return

    stageRequests.adoptMark(value.song, value.mark)
    const mark = { ...value, time: Date.now() }
    stageMark.set(mark)
    send(OUTPUT, ["STAGE_MARK"], mark)
}

// the song singer requests belong to
export function getStageSong(): string {
    updateContext()
    return get(stageContext)?.id || ""
}

// singer controls: these also reach a linked computer, so both stages show the same
export function stageNext(fromLinked = false) {
    if (!fromLinked) toLinked("SINGER", { action: "next", showId: getStageSong() })
    stageRequests.next()
}
export function stageSync(fromLinked = false) {
    if (!fromLinked) toLinked("SINGER", { action: "sync", showId: getStageSong() })
    stageRequests.sync()
}

// called on startup: subscribing while the modules are still loading stops the app from opening
export function initStageRequests() {
    outputs.subscribe(() => {
        updateContext()
        stageRequests.outputChanged()
    })
    activeShow.subscribe(() => updateContext())
}
