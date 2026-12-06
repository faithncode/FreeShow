import { get } from "svelte/store"
import { OUTPUT, STAGE } from "../../../types/Channels"
import { activeShow, outputs, stageContext, stagePeekStanza } from "../../stores"
import { send } from "../../utils/request"
import { getActiveOutputs } from "../helpers/output"
import { _show } from "../helpers/shows"
import { createStageRequests, type LiveStanza } from "./stageRequest"

// the slide currently on the main screen
function getLiveSlide() {
    const allOutputs = get(outputs)
    // getActiveOutputs creates a default output if there are none yet
    if (!Object.keys(allOutputs).length) return null
    const activeIds = getActiveOutputs(allOutputs, false, true, true)
    const slide = allOutputs[activeIds[0]]?.out?.slide
    return slide?.id ? slide : null
}

const getRefs = (showId: string, layout?: string): any[] =>
    showId === "temp"
        ? []
        : _show(showId)
              .layouts(layout ? [layout] : "active")
              .ref()?.[0] || []

// the stanza currently on the main screen
function getLiveStanza(): LiveStanza {
    const slide = getLiveSlide()
    if (!slide) return null

    const refs = getRefs(slide.id, slide.layout)
    const ref = refs[slide.index ?? -1]
    return { showId: slide.id, groupId: (ref?.type === "child" ? ref.parent?.id : ref?.id) || null, index: slide.index ?? -1, refs }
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
    return { showId: context.id, groupId: null, index: -1, refs: getRefs(context.id, context.layout) }
}

export const stageRequests = createStageRequests({
    getLive: getLiveStanza,
    getContext: getContextStanza,
    publish: (request) => {
        stagePeekStanza.set(request)
        send(STAGE, ["PEEK_STANZA"], request)
        send(OUTPUT, ["STAGE_PEEK_STANZA"], request)
    }
})

// the song singer requests belong to
export function getStageSong(): string {
    updateContext()
    return get(stageContext)?.id || ""
}

// called on startup: subscribing while the modules are still loading stops the app from opening
export function initStageRequests() {
    outputs.subscribe(() => {
        updateContext()
        stageRequests.outputChanged()
    })
    activeShow.subscribe(() => updateContext())
}
