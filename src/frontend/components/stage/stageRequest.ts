// A stanza shown on stage ahead of the main screen (pure logic, no app imports, so it can be tested)
// queued: shown in the "next unseen" box
// live: shown as the current text on stage ("next")
// synced: nothing is ahead, only used to highlight the current text
// Nothing here changes the main screen. It all ends when the main screen reaches the same stanza,
// when synced manually, or when the singer has been idle, and it never changes the point the main screen has reached.

import { advanceMark, carryMark, getStanzaId, getUpcomingStanza, getUseStart, isSameOrder } from "../../../common/stanza"

export { advanceMark }

export type StageRequest = {
    showId: string
    groupId: string
    layoutIndex: number
    key?: string
    state: "queued" | "live" | "synced"
    // stays current on stage while another stanza is queued
    held?: number
    // furthest stanza reached with the stage ahead, replaces what the main screen reached
    mark?: number
    // a song with only one stanza is stepped through slide by slide
    bySlide?: boolean
    // changes when the stanza already current on stage is requested
    flash?: number
}

type SlideRef = { id: string; type?: string; parent?: { id?: string; layoutIndex?: number }; layoutIndex?: number; data?: { disabled?: boolean } }

export type LiveStanza = { showId: string; layout?: string; groupId: string | null; index: number; refs: SlideRef[] } | null

export type NextStanza = { groupId: string; layoutIndex: number; bySlide?: boolean } | null

// how long without any singer input before the stage returns to the main screen
export const IDLE_SYNC_MS = 20000

const getGroupId = (ref: SlideRef | undefined) => (ref ? (ref.type === "child" ? ref.parent?.id : ref.id) || null : null)

// the same choice as the "next unseen" box makes (see SlideText.svelte)
export function getNextStanza(refs: SlideRef[], mark: number, fromIndex: number): NextStanza {
    const groupIds = new Set(refs.map(getGroupId).filter(Boolean))

    if (groupIds.size === 1) {
        const enabledFrom = (index: number) => {
            while (refs[index]?.data?.disabled) index++
            return index
        }

        let index = enabledFrom(fromIndex + 1)
        if (!refs[index]) index = enabledFrom(0)

        return refs[index] && index !== fromIndex ? { groupId: [...groupIds][0]!, layoutIndex: index, bySlide: true } : null
    }

    const target = getUpcomingStanza(refs as any[], mark, fromIndex)
    if (!target) return null

    return { groupId: target.id, layoutIndex: refs.indexOf(target.refs[0]) }
}

export function isRequestSynced(request: Pick<StageRequest, "showId" | "groupId" | "layoutIndex" | "bySlide">, live: LiveStanza): boolean {
    // nothing on the main screen (e.g. cleared) keeps the request
    if (!live) return false
    if (live.showId !== request.showId) return true
    return request.bySlide ? live.index === request.layoutIndex : live.groupId === request.groupId
}

type Options = {
    getLive: () => LiveStanza
    // the song to use while nothing is on the main screen (a song that is open, or was just cleared)
    getContext?: () => LiveStanza
    publish: (request: StageRequest | null) => void
    // 0 = the stage stays ahead until it is synced
    getIdleMs?: () => number
    // returns a function that cancels the timer
    schedule?: (callback: () => void, ms: number) => () => void
}

const startTimer = (callback: () => void, ms: number) => {
    const timeout = setTimeout(callback, ms)
    return () => clearTimeout(timeout)
}

export function createStageRequests(options: Options) {
    let current: StageRequest | null = null
    let cancelIdle: (() => void) | null = null
    // the idle time ran out while the main screen was cleared, so it starts again once something is shown
    let idlePaused = false
    let flashCount = 0

    // furthest stanza reached on the main screen
    let mainMark = -1
    let markSong = ""
    // the song as it was last seen on the main screen
    let tracked: { showId: string; layout: string; refs: SlideRef[] } | null = null

    function trackMain(live: LiveStanza) {
        if (!live) return
        // the mark is a place in the order of the song, so it is found again when the song is edited
        const song = `${live.showId}:${live.refs.map((a) => a.id).join()}`
        const layout = live.layout || ""
        if (song !== markSong) {
            const changed = markSong.startsWith(`${live.showId}:`)
            const before = tracked?.showId === live.showId && tracked.layout === layout ? tracked.refs : null
            mainMark = before ? carryMark(before, live.refs, mainMark) : -1
            markSong = song
            // where the stage was ahead to can be another place now
            const isKept = !!before && !!current && isSameOrder(before, live.refs) && getStanzaId(live.refs[current.layoutIndex]) === current.groupId
            if (changed && current && !isKept) sync()
        }
        if (live.refs.length) tracked = { showId: live.showId, layout, refs: live.refs }
        mainMark = advanceMark(live.refs, mainMark, live.groupId, live.index)
    }

    function update(request: StageRequest) {
        current = request
        options.publish(current)
    }

    function sync() {
        cancelIdle?.()
        current = null
        // always sent, so every display is cleared
        options.publish(null)
    }

    // restarted by any singer input
    function touch() {
        cancelIdle?.()
        cancelIdle = null
        idlePaused = false
        const idleMs = options.getIdleMs?.() ?? IDLE_SYNC_MS
        if (!idleMs) return

        cancelIdle = (options.schedule || startTimer)(() => {
            if (!current) return
            // a cleared main screen (e.g. during music) keeps what the singer queued
            if (!options.getLive()) {
                idlePaused = true
                return
            }
            sync()
        }, idleMs)
    }

    // show the queued stanza as current on stage
    function promote() {
        if (!current || current.state === "live") return

        const live = options.getLive() || options.getContext?.() || null
        const mark = live ? advanceMark(live.refs, current.mark ?? mainMark, current.groupId, current.layoutIndex) : current.mark

        update({ ...current, state: "live", held: undefined, mark })
    }

    // where the stage is ahead of the main screen, if it is
    const getStageIndex = () => (current?.state === "live" ? current.layoutIndex : current?.held)

    return {
        touch,
        // the furthest stanza reached, so another computer can use the same one
        getMark: () => {
            // up to date even if the main screen just changed
            trackMain(options.getLive())
            return { song: markSong, mark: mainMark }
        },
        adoptMark(song: string, mark: number) {
            markSong = song
            mainMark = mark
        },
        request(data: Pick<StageRequest, "showId" | "groupId" | "layoutIndex" | "key">) {
            touch()

            const live = options.getLive()
            const previous = current?.showId === data.showId ? current : null
            const stageIndex = previous ? getStageIndex() : undefined

            // already current on stage: only highlight it
            const stageGroupId = stageIndex !== undefined && live ? getGroupId(live.refs[stageIndex]) : live?.groupId
            if (live?.showId === data.showId && stageGroupId === data.groupId) {
                const shown = current || { showId: data.showId, groupId: data.groupId, layoutIndex: data.layoutIndex, state: "synced" as const }
                // the count makes two presses at the same moment differ as well
                options.publish({ ...shown, flash: Date.now() + ++flashCount })
                return
            }

            // already on the main screen
            if (isRequestSynced(data, live)) return sync()
            update({ ...data, state: "queued", held: stageIndex, mark: previous?.mark })
        },
        // shows a queued stanza as current on stage straight away (used when requests are not queued)
        showNow() {
            if (current?.state === "queued") promote()
        },
        // moves what is in the "next unseen" box to current on stage
        next() {
            touch()
            if (current?.state === "queued") return promote()

            // with nothing on the main screen the song that is open is used
            const onMain = options.getLive()
            trackMain(onMain)
            const live = onMain || options.getContext?.() || null
            if (!live) return

            const mark = current?.mark ?? mainMark
            const target = getNextStanza(live.refs, mark, getStageIndex() ?? live.index)
            if (!target) return
            // gone all the way round to what is on the main screen (a chorus that comes again later is not the same)
            const isMain = target.bySlide ? live.index === target.layoutIndex : getUseStart(live.refs, target.layoutIndex) === getUseStart(live.refs, live.index)
            if (onMain && isMain) return sync()

            update({ ...target, showId: live.showId, state: "live", mark: advanceMark(live.refs, mark, target.groupId, target.layoutIndex) })
        },
        sync,
        outputChanged() {
            const live = options.getLive()
            trackMain(live)

            if (!current || !live) return
            // the main screen is back: the idle time counts again
            if (idlePaused) touch()
            // the stage can be a whole repeat ahead, on a chorus the main screen only has the first time of
            const isRepeatAhead = current.state === "live" && (current.mark ?? -1) > mainMark && getUseStart(live.refs, current.layoutIndex) === current.mark
            if (isRequestSynced(current, live) && !isRepeatAhead) return sync()

            // the main screen reached the stanza that was held on stage
            if (current.held !== undefined && getGroupId(live.refs[current.held]) === live.groupId) update({ ...current, held: undefined })
        }
    }
}
