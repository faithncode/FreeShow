import { describe, expect, it, vi } from "vitest"
import { advanceMark, createStageRequests, getNextStanza, type LiveStanza } from "./stageRequest"

const chorus = { showId: "song", groupId: "chorus", layoutIndex: 3 }
const bridge = { showId: "song", groupId: "bridge", layoutIndex: 4 }

// mocked song layout, verse 1 has a single slide like the others
const song = ["verse1", "verse2", "verse3", "chorus", "bridge"].map((id, layoutIndex) => ({ id, layoutIndex }))

// mocked main screen and displays
function setup(groupId = "verse1", refs: any[] = song) {
    const stanza = (id: string, showId = "song") => ({ showId, groupId: id, index: refs.findIndex((a) => a.id === id), refs })
    let live: LiveStanza = stanza(groupId)
    const publish = vi.fn()
    const timers = { cancelled: 0, ms: 0, callback: () => {} }
    const schedule = (callback: () => void, ms: number) => {
        timers.callback = callback
        timers.ms = ms
        return () => {
            timers.cancelled++
        }
    }
    const requests = createStageRequests({ getLive: () => live, publish, schedule })
    requests.outputChanged()

    return {
        requests,
        publish,
        timers,
        idle: () => timers.callback(),
        stanza,
        shown: () => publish.mock.calls[publish.mock.calls.length - 1][0],
        mainShows: (next: LiveStanza) => {
            live = next
            requests.outputChanged()
        }
    }
}

describe("stage stanza requests", () => {
    it("queues a request, and next makes it current", () => {
        const { requests, shown } = setup()

        requests.request(chorus)
        expect(shown().state).toBe("queued")

        requests.next()
        expect(shown().state).toBe("live")
        expect(shown().groupId).toBe("chorus")
    })

    it("keeps a stanza queued when requested again, and highlights it once current", () => {
        const { requests, shown } = setup()

        requests.request(chorus)
        requests.request(chorus)
        expect(shown().state).toBe("queued")
        expect(shown().flash).toBe(undefined)

        requests.next()
        requests.request(chorus)
        expect(shown().state).toBe("live")
        const first = shown().flash
        requests.request(chorus)
        expect(shown().flash > first).toBe(true)
    })

    it("only highlights the stanza on the main screen", () => {
        const { requests, shown } = setup("chorus")
        requests.request(chorus)
        expect(shown().state).toBe("synced")
        expect(shown().flash > 0).toBe(true)
    })

    it("highlights the held stanza and keeps what is queued", () => {
        const { requests, shown } = setup()
        requests.next() // verse 2 on stage
        requests.request(bridge)
        requests.request({ showId: "song", groupId: "verse2", layoutIndex: 1 })
        expect(shown()).toMatchObject({ groupId: "bridge", state: "queued", held: 1 })
        expect(shown().flash > 0).toBe(true)
    })

    it("syncs after being idle, restarted by every key", () => {
        const { requests, shown, idle, timers } = setup()
        requests.request(chorus)
        requests.next()
        expect(timers.cancelled).toBe(1)
        expect(timers.ms).toBe(20000)

        idle()
        expect(shown()).toBe(null)
    })

    // chorus is placed after verse 1 in the layout
    const hymn = ["verse1", "chorus", "verse2", "verse3", "verse4", "verse5", "verse6"].map((id, layoutIndex) => ({ id, layoutIndex }))
    const asked = (id: string) => ({ showId: "song", groupId: id, layoutIndex: hymn.findIndex((a) => a.id === id) })

    // what "next unseen" holds: press next, read it, then sync back
    function nextUnseen(test: ReturnType<typeof setup>) {
        test.requests.next()
        const groupId = test.shown()?.groupId
        test.requests.sync()
        return groupId
    }

    it("carries on from the furthest verse, not back to a skipped one or after the chorus", () => {
        const test = setup("verse1", hymn)
        const sung = (id: string) => {
            test.mainShows(test.stanza(id))
            return nextUnseen(test)
        }

        sung("verse2")
        expect(sung("verse3")).toBe("verse4")
        // verse 4 is skipped
        expect(sung("verse5")).toBe("verse6")
        expect(sung("chorus")).toBe("verse6")
        expect(sung("verse6")).toBe("verse1")
        expect(sung("chorus")).toBe("verse1")
        // starts again
        expect(sung("verse1")).toBe("chorus")
    })

    it("keeps the place after a chorus the singer asked for", () => {
        const test = setup("verse1", hymn)
        test.mainShows(test.stanza("verse5"))

        test.requests.request(asked("chorus"))
        test.requests.next()
        test.requests.next()
        expect(test.shown().groupId).toBe("verse6")
    })

    it("looks after the stanza the stage is on", () => {
        const { requests, shown } = setup()
        requests.request(chorus)
        requests.next()
        requests.next()
        expect(shown().groupId).toBe("bridge")
    })

    it("next steps through the next unseen stanzas without a request", () => {
        const { requests, shown } = setup()

        for (const groupId of ["verse2", "verse3", "chorus", "bridge"]) {
            requests.next()
            expect(shown().groupId).toBe(groupId)
            expect(shown().state).toBe("live")
        }
    })

    it("next goes round again after the last stanza", () => {
        const { requests, shown } = setup()
        const stage = () => {
            requests.next()
            return shown()?.groupId || "main screen"
        }

        const round = ["verse2", "verse3", "chorus", "bridge", "main screen"]
        expect([...round, ...round].map(() => stage())).toEqual([...round, ...round])
    })

    it("next skips what the main screen has already shown", () => {
        const { requests, shown, stanza, mainShows } = setup()
        mainShows(stanza("verse2"))

        requests.next()
        expect(shown().groupId).toBe("verse3")
    })

    it("keeps the stage text while another stanza is queued", () => {
        const { requests, shown, stanza, mainShows } = setup()
        requests.next() // verse 2 on stage
        requests.request(bridge)
        expect(shown().state).toBe("queued")
        expect(shown().held).toBe(1)

        mainShows(stanza("verse2"))
        expect(shown().held).toBe(undefined)
        expect(shown().groupId).toBe("bridge")
    })

    it("steps slide by slide through a song with one stanza", () => {
        const refs = [{ id: "all", layoutIndex: 0 }, ...[1, 2].map((layoutIndex) => ({ id: "child" + layoutIndex, type: "child", parent: { id: "all" }, layoutIndex }))]
        const { requests, shown, mainShows } = setup("all", refs)

        requests.next()
        expect(shown().layoutIndex).toBe(1)
        requests.next()
        expect(shown().layoutIndex).toBe(2)

        mainShows({ showId: "song", groupId: "all", index: 2, refs })
        expect(shown()).toBe(null)
    })

    it("starts a one stanza song again after its last slide", () => {
        const refs = [{ id: "all", layoutIndex: 0 }, ...[1, 2].map((layoutIndex) => ({ id: "child" + layoutIndex, type: "child", parent: { id: "all" }, layoutIndex }))]
        const { requests, shown } = setup("all", refs)
        const stage = () => {
            requests.next()
            return shown()?.layoutIndex ?? "main screen"
        }

        expect([1, 2, 3, 4, 5, 6].map(stage)).toEqual([1, 2, "main screen", 1, 2, "main screen"])
    })

    it("syncs when the main screen reaches the stanza", () => {
        const { requests, shown, stanza, mainShows } = setup()
        requests.request(chorus)
        requests.next()

        mainShows(stanza("verse2"))
        expect(shown().state).toBe("live")

        mainShows(stanza("chorus"))
        expect(shown()).toBe(null)
    })

    it("syncs a queued request, a song change, but not a cleared screen", () => {
        for (const [groupId, showId] of [
            ["chorus", "song"],
            ["verse1", "other"]
        ]) {
            const { requests, shown, stanza, mainShows } = setup()
            requests.request(chorus)
            mainShows(stanza(groupId, showId))
            expect(shown()).toBe(null)
        }

        const { requests, shown, mainShows } = setup()
        requests.request(chorus)
        mainShows(null)
        expect(shown().state).toBe("queued")
    })

    it("syncs manually, and starts again from the main screen", () => {
        const { requests, shown } = setup()
        requests.next()
        requests.next()
        requests.sync()
        expect(shown()).toBe(null)

        requests.next()
        expect(shown().groupId).toBe("verse2")
    })

    it("shows a queued request on stage right away, without moving on to another stanza", () => {
        const { requests, shown } = setup()

        requests.request(chorus)
        requests.showNow()
        expect(shown().state).toBe("live")
        expect(shown().groupId).toBe("chorus")

        // already current: does nothing, unlike next
        requests.showNow()
        expect(shown().groupId).toBe("chorus")
        expect(shown().state).toBe("live")
    })

    describe("with the main screen cleared", () => {
        // song is open, but nothing is on the main screen
        function cleared() {
            const refs = song
            let live: LiveStanza = null
            const context: LiveStanza = { showId: "song", groupId: null, index: -1, refs }
            const publish = vi.fn()
            const timers = { callback: () => {} }
            const schedule = (callback: () => void) => {
                timers.callback = callback
                return () => {}
            }
            const requests = createStageRequests({ getLive: () => live, getContext: () => context, publish, schedule })
            requests.outputChanged()
            return {
                requests,
                timers,
                shown: () => publish.mock.calls[publish.mock.calls.length - 1][0],
                mainShows: (groupId: string) => {
                    live = { showId: "song", groupId, index: refs.findIndex((a) => a.id === groupId), refs }
                    requests.outputChanged()
                },
                clear: () => {
                    live = null
                    requests.outputChanged()
                }
            }
        }

        it("works with a song that is open, before any slide was output", () => {
            const { requests, shown } = cleared()

            // next starts from the first stanza
            requests.next()
            expect(shown().groupId).toBe("verse1")
            expect(shown().state).toBe("live")
        })

        it("keeps a queued stanza when the idle time runs out, until the main screen shows something", () => {
            const { requests, timers, shown, mainShows } = cleared()

            requests.request(chorus)
            timers.callback()
            expect(shown().state).toBe("queued")

            // main screen is back: counts again, and syncs when idle
            mainShows("verse1")
            timers.callback()
            expect(shown()).toBe(null)
        })

        it("keeps the furthest stanza reached when the main screen is cleared", () => {
            const { requests, shown, mainShows, clear } = cleared()

            mainShows("verse1")
            mainShows("verse2")
            clear()

            requests.next()
            expect(shown().groupId).toBe("verse3")
        })
    })
})

// a layout where stanzas come again, like verse, chorus, verse, chorus, bridge, chorus
describe("next follows the order of the song", () => {
    const order = ["verse1", "chorus", "verse2", "chorus", "bridge", "chorus"]
    const refs = order.map((id, layoutIndex) => ({ id, layoutIndex }))
    const main = (index: number) => ({ showId: "song", groupId: order[index]!, index, refs })

    it("has the repeated chorus as next, in every place it comes", () => {
        const { requests, mainShows, shown } = setup("verse1", refs)

        const seen: number[] = []
        for (let i = 1; i < order.length; i++) {
            requests.next()
            seen.push(shown().layoutIndex)
            mainShows(main(i))
            expect(shown()).toBeNull()
        }
        expect(seen).toEqual([1, 2, 3, 4, 5])
    })

    it("can be a whole repeat ahead of the main screen", () => {
        const { requests, mainShows, shown } = setup("verse1", refs)
        mainShows(main(1))

        requests.next()
        requests.next()
        expect(shown()).toMatchObject({ groupId: "chorus", layoutIndex: 3, state: "live" })
        // the main screen still has the first chorus, the stage stays ahead
        mainShows(main(1))
        expect(shown()).toMatchObject({ layoutIndex: 3 })

        mainShows(main(3))
        expect(shown()).toBeNull()
    })

    it("counts a key that goes to the first chorus as the chorus that is next", () => {
        let mark = advanceMark(refs, -1, "verse1", 0)
        mark = advanceMark(refs, mark, "chorus", 1)
        mark = advanceMark(refs, mark, "verse2", 2)
        mark = advanceMark(refs, mark, "chorus", 1)

        expect(mark).toBe(3)
        // the same output again changes nothing
        expect(advanceMark(refs, mark, "chorus", 1)).toBe(3)
        expect(getNextStanza(refs, mark, 1)).toMatchObject({ groupId: "bridge" })
    })

    it("does not move when an earlier stanza is repeated, also the first one, while something is left", () => {
        expect(advanceMark(refs, 4, "verse2", 2)).toBe(4)
        // a chorus is still to come after the bridge
        expect(advanceMark(refs, 4, "verse1", 0)).toBe(4)
    })

    it("starts again with the first stanza only when nothing is left", () => {
        // the last chorus has been reached
        expect(advanceMark(refs, 5, "verse1", 0)).toBe(0)
    })

    it("does not start again when the first stanza is the chorus, which is pressed in the middle of the song", () => {
        const first = ["chorus", "verse1", "verse2", "verse3"].map((id, layoutIndex) => ({ id, layoutIndex }))
        let mark = advanceMark(first, -1, "chorus", 0)
        mark = advanceMark(first, mark, "verse1", 1)
        mark = advanceMark(first, mark, "verse2", 2)

        expect(advanceMark(first, mark, "chorus", 0)).toBe(2)
        expect(getNextStanza(first, 2, 0)).toMatchObject({ groupId: "verse3" })
        // only after the last verse does the chorus start the song again
        expect(advanceMark(first, 3, "chorus", 0)).toBe(0)
    })

    it("does not count a stanza that is left out (disabled) as something left", () => {
        const left = [{ id: "verse1", layoutIndex: 0 }, { id: "verse2", layoutIndex: 1 }, { id: "verse3", layoutIndex: 2, data: { disabled: true } }]
        expect(advanceMark(left, 1, "verse1", 0)).toBe(0)
    })
})

describe("the order of the song is changed while it is shown", () => {
    const make = (order: string[]) => order.map((id, layoutIndex) => ({ id, layoutIndex }))

    it("counts from where the main screen is in the new order", () => {
        const before = make(["verse1", "chorus", "verse2", "bridge", "chorus"])
        const after = make(["chorus", "verse2", "bridge", "chorus", "verse1"])
        const { requests, mainShows, shown } = setup("verse2", before)

        mainShows({ showId: "song", groupId: "verse2", index: 1, refs: after })
        requests.next()

        expect(shown()).toMatchObject({ groupId: "bridge", layoutIndex: 2 })
    })
})


describe("a mark taken from the other computer", () => {
    it("is where the song has been reached, and going back does not move it", () => {
        const { requests, mainShows, stanza } = setup("verse2")
        const key = requests.getMark().song
        expect(key).toContain("song:")

        requests.adoptMark(key, 3)
        expect(requests.getMark()).toEqual({ song: key, mark: 3 })

        mainShows(stanza("verse3"))
        expect(requests.getMark().mark).toBe(3)
    })
    it("goes on from there for the next stanza", () => {
        const { requests, mainShows, stanza, shown } = setup("verse1")
        mainShows(stanza("chorus"))
        const key = requests.getMark().song
        // the other computer has been to the bridge, so nothing after the chorus is new anymore
        requests.adoptMark(key, 4)
        mainShows(stanza("verse2"))
        requests.next()
        expect(shown().groupId).not.toBe("bridge")
    })
})

describe("a group is changed while the song is shown", () => {
    const make = (order: string[]) => order.map((id, layoutIndex) => ({ id, layoutIndex }))
    const before = make(["verse1", "chorus", "verse2", "bridge"])
    // the chorus slide got a new id
    const after = make(["verse1", "prechorus", "verse2", "bridge"])

    it("keeps how far the song has been", () => {
        const { requests, mainShows, shown } = setup("verse2", before)
        requests.getMark()
        mainShows({ showId: "song", groupId: "verse1", index: 0, refs: before })
        mainShows({ showId: "song", groupId: "verse1", index: 0, refs: after })
        requests.next()

        expect(shown()).toMatchObject({ groupId: "bridge" })
    })

    it("starts over when another arrangement is chosen", () => {
        const { requests, mainShows } = setup("verse2", before)
        mainShows({ showId: "song", layout: "a", groupId: "verse2", index: 2, refs: before })
        mainShows({ showId: "song", layout: "b", groupId: "verse1", index: 0, refs: make(["verse1", "verse2", "bridge"]) })

        expect(requests.getMark().mark).toBe(0)
    })
})
