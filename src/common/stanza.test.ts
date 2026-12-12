import { describe, expect, it } from "vitest"
import { applyStageText, filterLines, findStanzaByKey, getStanzaId, getStanzaInfos, getStanzaRefs, joinStanzas } from "./stanza"

const parent = (id: string, layoutIndex: number, key = "") => ({ type: "parent", id, index: layoutIndex, layoutIndex, data: key ? { actions: { slide_shortcut: { key } } } : {} })
const child = (id: string, layoutIndex: number, parentId: string, parentIndex: number) => ({ type: "child", id, layoutIndex, parent: { id: parentId, layoutIndex: parentIndex } })
const ids = (refs: any[]) => refs.map(getStanzaId)

describe("language", () => {
    const pairs = ["இயேசு", "yesu", "ராஜா", "raja"]
    it("keeps one side of each pair", () => {
        expect(filterLines(pairs, "original")).toEqual(pairs)
        expect(filterLines(pairs, "tamil")).toEqual(["இயேசு", "ராஜா"])
        expect(filterLines(pairs, "tanglish")).toEqual(["yesu", "raja"])
    })
    it("leaves anything else as it is", () => {
        expect(filterLines(["Amazing", "grace"], "tamil")).toEqual(["Amazing", "grace"])
        expect(filterLines([...pairs, "extra"], "tamil")).toEqual([...pairs, "extra"])
    })
})

describe("stanzas", () => {
    const slides = { a: { group: "Verse 1" }, b: { group: "Verse 1" }, b2: { group: null }, c: { group: "Chorus" }, d: { group: "Chorus" }, e: { group: "Verse 1" } }

    it("joins slides in a row with the same numbered name", () => {
        const refs = joinStanzas([parent("a", 0, "q"), parent("b", 1), child("b2", 2, "b", 1), parent("c", 3), parent("d", 4)], slides)
        expect(ids(refs)).toEqual(["a", "a", "a", "c", "d"])
        expect(refs[2].parent?.layoutIndex).toBe(0)
        expect(refs.map((a) => a.layoutIndex)).toEqual([0, 1, 2, 3, 4])
    })
    it("keeps a repeated stanza and another shortcut apart", () => {
        const repeated = joinStanzas([parent("a", 0), parent("a", 1)], slides)
        expect(repeated.map((a) => a.type)).toEqual(["parent", "parent"])
        expect(getStanzaRefs(repeated, "a").length).toBe(1)
        expect(ids(joinStanzas([parent("a", 0, "q"), parent("e", 1, "w")], slides))).toEqual(["a", "e"])
    })
    it("has the slides once when the stanza is used again", () => {
        const refs = joinStanzas([parent("a", 0), parent("b", 1), parent("c", 2), parent("a", 3), parent("b", 4)], slides)
        expect(getStanzaRefs(refs, "a").map((a) => a.id)).toEqual(["a", "b"])
    })
})

describe("stage layout", () => {
    it("shows whole stanzas without changing the layout", () => {
        const item = { type: "slide_text", slideOffset: 0 }
        expect(applyStageText(item, {})).toBe(item)
        expect(applyStageText(item, { wholeStanza: true })).toMatchObject({ showGroupLines: true, highlightCurrentLine: false })
        expect(applyStageText({ type: "slide_text", slideOffset: 1, lineCount: 3 }, { wholeStanza: true, stanzaLanguage: "tamil" })).toMatchObject({ showNextUnseen: true, nextStanzaLines: 3, lineFilter: "tamil" })
        expect(item).toEqual({ type: "slide_text", slideOffset: 0 })
    })
    it("keeps a box that is set up already, and other items", () => {
        expect(applyStageText({ type: "slide_text", showNextUnseen: true, nextStanzaLines: 5 }, { wholeStanza: true })).toMatchObject({ nextStanzaLines: 5 })
        const clock = { type: "clock" }
        expect(applyStageText(clock, { wholeStanza: true })).toBe(clock)
    })
})

describe("labels and keys", () => {
    const infos = (...list: [string, string?][]) => {
        const refs = list.map(([, key], i) => parent("s" + i, i, key || ""))
        return getStanzaInfos(refs, Object.fromEntries(list.map(([group], i) => ["s" + i, { group }])))
    }
    const labels = (list: ReturnType<typeof infos>) => list.map((a) => `${a.label} ${a.key}`)

    it("a slide called Verse with the chorus key is the chorus", () => {
        expect(labels(infos(["Verse", "a"], ["Verse", "q"], ["Verse", "w"]))).toEqual(["Chorus a", "Verse 1 q", "Verse 2 w"])
    })
    it("songs with the keys in order have the right labels, and the numpad finds them", () => {
        const song = infos(["verse", "q"], ["chorus", "w"], ["verse", "e"], ["Refrain", "t"], ["bridge", "y"])
        expect(song.map((a) => a.label)).toEqual(["Verse 1", "Chorus", "Verse 2", "Refrain", "Bridge"])
        expect(findStanzaByKey(song, "w")?.index).toBe(2)
        expect(findStanzaByKey(song, "a")?.index).toBe(1)
    })
    it("gives keys to songs without any", () => {
        expect(labels(infos(["Intro"], ["Pallavi"], ["Anupallavi"], ["Charanam 1"], ["Charanam 2"], ["Tag"]))).toEqual(["Intro s", "Chorus a", "Bridge b", "Verse 1 q", "Verse 2 w", "Tag e"])
        expect(labels(infos(["Chorus"], ["Chorus"], ["Verse 1"]))).toEqual(["Chorus a", "Chorus w", "Verse 1 q"])
    })
})
