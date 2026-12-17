import { describe, expect, it } from "vitest"
import { getLyrics, getSlideKey, isNewerLive, isSafeId, isSameSong, planItems, planShows, projectToString } from "./linkMerge"

const s = (modified: number, name = "Song") => ({ name, modified })

describe("planShows", () => {
    it("exchanges what only one computer has", () => {
        expect(planShows({ a: s(1) }, { b: s(1) })).toEqual({ pull: ["b"], push: ["a"], deleteLocal: [], deleteRemote: [] })
    })
    it("uses the newest change and skips equal ones", () => {
        expect(planShows({ a: s(5), b: s(1), c: s(3) }, { a: s(2), b: s(9), c: s(3) })).toEqual({ pull: ["b"], push: ["a"], deleteLocal: [], deleteRemote: [] })
    })
    it("only deletes what was deleted after the last change", () => {
        expect(planShows({ a: s(1) }, {}, {}, { a: 5 }).deleteLocal).toEqual(["a"])
        expect(planShows({}, { a: s(1) }, { a: 5 }).deleteRemote).toEqual(["a"])
        // edited after it was deleted on the other computer
        expect(planShows({ a: s(9) }, {}, {}, { a: 5 })).toEqual({ pull: [], push: ["a"], deleteLocal: [], deleteRemote: [] })
    })
    it("an empty computer never removes anything", () => {
        const plan = planShows({}, { a: s(1), b: s(1) })
        expect(plan.pull).toEqual(["a", "b"])
        expect(plan.deleteRemote).toEqual([])
    })
})

describe("planItems", () => {
    it("falls back to the created time", () => {
        expect(planItems({ p: { created: 1 } }, { p: { created: 1, modified: 4 } }).pull).toEqual(["p"])
        expect(planItems({ p: { created: 1 } }, { p: { created: 1 } })).toEqual({ pull: [], push: [], deleteLocal: [], deleteRemote: [] })
    })
})

describe("projectToString", () => {
    it("ignores what only matters on one computer", () => {
        const a = { name: "Sunday", modified: 1, used: 1, shows: [{ id: "x", played: true }] }
        const b = { name: "Sunday", modified: 2, used: 9, shows: [{ id: "x" }] }
        expect(projectToString(a)).toBe(projectToString(b))
        expect(projectToString({ ...b, shows: [] })).not.toBe(projectToString(b))
    })
})

describe("isSameSong", () => {
    const song = (ids: string[], lines: string[]) => ({
        settings: { activeLayout: "l" },
        layouts: { l: { slides: ids.map((id) => ({ id })) } },
        slides: Object.fromEntries(ids.map((id, i) => [id, { items: [{ lines: [{ text: [{ value: lines[i] }] }] }] }]))
    })
    it("compares the lyrics, not the ids", () => {
        expect(isSameSong(song(["a", "b"], ["உம்மை  பாடுவேன்", "Ummai Paaduven"]), song(["x", "y"], ["உம்மை பாடுவேன்", "ummai paaduven "]))).toBe(true)
        expect(isSameSong(song(["a"], ["one"]), song(["a"], ["two"]))).toBe(false)
    })
    it("handles broken songs", () => {
        expect(getLyrics(null)).toBe("")
        expect(getLyrics({ slides: { a: {} } })).toBe("")
    })
})

describe("live slide", () => {
    it("ignores values that differ between computers", () => {
        expect(getSlideKey({ id: "a", layout: "l", index: 2, projectIndex: 4 })).toBe(getSlideKey({ id: "a", layout: "l", index: 2, line: 0 }))
        expect(getSlideKey({ id: "a", layout: "l", index: 2 })).not.toBe(getSlideKey({ id: "a", layout: "l", index: 3 }))
        expect(getSlideKey(null)).toBe("")
    })
    it("the host decides when both change at the same time", () => {
        expect(isNewerLive(3, 4, true)).toBe(true)
        expect(isNewerLive(4, 4, true)).toBe(false)
        expect(isNewerLive(4, 4, false)).toBe(true)
        expect(isNewerLive(5, 4, false)).toBe(false)
    })
})

describe("isSafeId", () => {
    it("rejects ids that could break objects", () => {
        expect(isSafeId("abc123")).toBe(true)
        expect(isSafeId("__proto__")).toBe(false)
        expect(isSafeId(5)).toBe(false)
        expect(isSafeId("")).toBe(false)
    })
})

describe("a computer that was off", () => {
    it("pulls a song that was edited on the other computer meanwhile", () => {
        expect(planShows({ a: s(1) }, { a: s(8) })).toEqual({ pull: ["a"], push: [], deleteLocal: [], deleteRemote: [] })
    })
    it("deletes a song that was deleted meanwhile, unless it was edited after", () => {
        expect(planShows({ a: s(3) }, {}, {}, { a: 5 }).deleteLocal).toEqual(["a"])
        expect(planShows({ a: s(6) }, {}, {}, { a: 5 }).deleteLocal).toEqual([])
    })
    it("keeps a song that was added on both computers with the same stamp once", () => {
        expect(planShows({ a: s(4) }, { a: s(4) })).toEqual({ pull: [], push: [], deleteLocal: [], deleteRemote: [] })
    })
    it("keeps a song that was deleted and added again after the delete", () => {
        expect(planShows({}, { a: s(9) }, { a: 5 })).toEqual({ pull: ["a"], push: [], deleteLocal: [], deleteRemote: [] })
    })
})

describe("projects", () => {
    it("uses the modified time, and the created time when there is no other", () => {
        expect(planItems({ p: { modified: 2 } }, { p: { modified: 7 } }).pull).toEqual(["p"])
        expect(planItems({ p: { created: 9 } }, { p: { created: 3 } }).push).toEqual(["p"])
    })
    it("deletes a project that was deleted on the other computer after its last change", () => {
        expect(planItems({ p: { modified: 2 } }, {}, {}, { p: 6 }).deleteLocal).toEqual(["p"])
    })
})
