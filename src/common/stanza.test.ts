import { getGroupNames, getShownName } from "./stanza"
import { carryMark, isSameOrder } from "./stanza"
import { getTextKey } from "./stanza"
import { describe, expect, it } from "vitest"
import { findKeyIndex, getSlideKey, applyStageText, filterLines, fixLineBreaks, getStanzaUses, findStanzaByKey, getStanzaId, getStanzaIndexes, getStanzaInfos, getStanzaRefs, getStanzaStep, joinStanzaItems, joinStanzas } from "./stanza"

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

    it("a name set on one stanza replaces its label, and nothing else changes", () => {
        const refs = [parent("s0", 0, "q"), parent("s1", 1, "w"), parent("s2", 2, "e")]
        const slides = { s0: { group: "Verse" }, s1: { group: "Verse", stanzaLabel: " Pre-chorus " }, s2: { group: "Verse" } }
        const song = getStanzaInfos(refs, slides)

        expect(song.map((a) => `${a.label} ${a.key}`)).toEqual(["Verse 1 q", "Pre-chorus w", "Verse 3 e"])
        // the stanza keeps its place and number, so the others are numbered as before
        expect(song.map((a) => a.number)).toEqual([1, 2, 3])
        expect(findStanzaByKey(song, "w")?.index).toBe(1)
    })
    it("an empty custom name gives the usual label", () => {
        const refs = [parent("s0", 0, "q")]
        expect(getStanzaInfos(refs, { s0: { group: "Verse", stanzaLabel: "  " } })[0].label).toBe("Verse 1")
    })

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

describe("whole stanzas on the main screen", () => {
    // verse (0-2), chorus (3-4), verse again (5-7)
    const refs: any[] = [parent("a", 0), child("a2", 1, "a", 0), child("a3", 2, "a", 0), parent("c", 3), child("c2", 4, "c", 3), parent("a", 5), child("a2", 6, "a", 5), child("a3", 7, "a", 5)]
    const item = (...lines: string[]) => ({ style: "top:0;", autoFontSize: 90, lines: lines.map((value) => ({ align: "", text: [{ value, style: "" }] })) })
    const values = (a: any) => a.lines.map((line: any) => line.text[0].value)

    it("finds the slides of a stanza", () => {
        expect(getStanzaIndexes(refs, 1)).toEqual([0, 1, 2])
        expect(getStanzaIndexes(refs, 7)).toEqual([5, 6, 7])
        expect(getStanzaIndexes([parent("a", 0), child("a2", 1, "a", 0)], 0)).toBe(null)
        expect(getStanzaIndexes(refs, 20)).toBe(null)
    })
    it("goes stanza by stanza", () => {
        expect(getStanzaStep(refs, undefined, true)).toBe(0)
        expect(getStanzaStep(refs, 1, true)).toBe(3)
        expect(getStanzaStep(refs, 3, true)).toBe(5)
        expect(getStanzaStep(refs, 5, true)).toBe(-1)
        expect(getStanzaStep(refs, undefined, false)).toBe(5)
        expect(getStanzaStep(refs, 7, false)).toBe(3)
        expect(getStanzaStep(refs, 0, false)).toBe(-1)
        expect(getStanzaStep([parent("a", 0), child("a2", 1, "a", 0)], 0, true)).toBe(null)
    })
    it("skips disabled slides and loops", () => {
        const disabled = refs.map((ref, i) => (i === 3 || i === 4 ? { ...ref, data: { disabled: true } } : ref))
        expect(getStanzaStep(disabled, 0, true)).toBe(5)
        const first = refs.map((ref, i) => (i === 3 ? { ...ref, data: { disabled: true } } : ref))
        expect(getStanzaStep(first, 0, true)).toBe(4)
        expect(getStanzaIndexes(first, 4)).toEqual([4])
        expect(getStanzaStep(refs.map((ref, i) => (i === 7 ? { ...ref, data: { end: true } } : ref)), 5, true)).toBe(0)
    })
    it("joins the text without changing the slides", () => {
        const slides = [[item("1", "2"), { type: "media", src: "x" }], [item("3", "4")], [item("5")]]
        const before = JSON.stringify(slides)
        const joined = joinStanzaItems(slides)
        expect(joined.length).toBe(2)
        expect(values(joined[0])).toEqual(["1", "2", "3", "4", "5"])
        expect(joined[0]).toMatchObject({ textFit: "shrinkToFit", joined: true })
        expect(joined[0].autoFontSize).toBe(undefined)
        expect(JSON.stringify(slides)).toBe(before)
    })
    it("keeps the text when there are more or no textboxes", () => {
        expect(values(joinStanzaItems([[item("1")], [item("2"), item("3")]])[0])).toEqual(["1", "2", "3"])
        expect(values(joinStanzaItems([[{ type: "media" }], [item("2")]])[1])).toEqual(["2"])
    })
})

describe("pasted text and repeats", () => {
    it("has the line breaks of Word and Pages", () => {
        expect(fixLineBreaks("a\u2028b\vc\r\nd\re\n\nf")).toBe("a\nb\nc\nd\ne\n\nf")
    })
    it("has every time a stanza is used", () => {
        const refs: any[] = [parent("a", 0), child("a2", 1, "a", 0), parent("c", 2), parent("a", 3), child("a2", 4, "a", 3), parent("c", 5), parent("c", 6)]
        expect(getStanzaUses(refs).map((use) => use.map((ref) => ref.layoutIndex))).toEqual([[0, 1], [2], [3, 4], [5], [6]])
    })
})

describe("keys of a stanza that comes again", () => {
    // verse (two slides), chorus, verse, chorus: only the first ones have a key set
    const key = (k: string) => ({ actions: { slide_shortcut: { key: k } } })
    const refs = [{ id: "v", data: key("q") }, { id: "v2", data: {} }, { id: "c", data: key("a") }, { id: "v", data: {} }, { id: "v2", data: {} }, { id: "c", data: {} }]

    it("is on every time", () => {
        expect(refs.map((_, i) => getSlideKey(refs, i))).toEqual(["q", "", "a", "q", "", "a"])
    })

    it("goes to the next time it comes", () => {
        expect(findKeyIndex(refs, "a", -1)).toBe(2)
        expect(findKeyIndex(refs, "a", 2)).toBe(5)
        expect(findKeyIndex(refs, "q", 2)).toBe(3)
        expect(findKeyIndex(refs, "Q", 0)).toBe(3)
    })

    it("goes back to the closest one when it does not come again", () => {
        expect(findKeyIndex(refs, "q", 5)).toBe(3)
        expect(findKeyIndex(refs, "a", 5)).toBe(2)
        // in the middle of the last one: to its start
        expect(findKeyIndex(refs, "q", 4)).toBe(3)
        expect(findKeyIndex([refs[0]!], "q", 0)).toBe(0)
        expect(findKeyIndex(refs, "z", 0)).toBe(-1)
    })
})


describe("redrawing the stage text", () => {
    const item = (value: string, style = "") => ({ type: "text", style: "top:0", lines: [{ align: "", text: [{ value, style }] }] })

    it("changes when the words or their style change, so an edit shows without moving away", () => {
        expect(getTextKey([item("Avar")])).not.toBe(getTextKey([item("Avar ZZZ")]))
        expect(getTextKey([item("Avar")])).not.toBe(getTextKey([item("Avar", "color:red")]))
    })

    it("stays the same for the same text, so it is not redrawn for nothing", () => {
        expect(getTextKey([item("Avar")])).toBe(getTextKey([item("Avar")]))
        expect(getTextKey(undefined)).toBe(getTextKey([]))
    })
})

describe("keeping the place when the song is edited while it is shown", () => {
    // "id/parent" is a slide inside the stanza of "parent"
    const make = (list: string[]) =>
        list.map((entry, layoutIndex) => {
            const [id, parent] = entry.split("/")
            return parent ? { id: id!, type: "child", layoutIndex, parent: { id: parent, layoutIndex: list.findIndex((a) => a === parent) } } : { id: id!, layoutIndex }
        })
    const before = make(["v1", "v2", "b/v2", "c/v2", "v3", "d/v3", "v4"])

    it("stays when a slide in the middle gets its own group, even though it gets a new id", () => {
        const after = make(["v1", "v2", "new", "c/new", "v3", "d/v3", "v4"])
        expect(isSameOrder(before, after)).toBe(true)
        expect(carryMark(before, after, 4)).toBe(4)
    })

    it("stays when the slide it was at gets a new id", () => {
        const after = make(["v1", "v2", "b/v2", "c/v2", "new", "d/new", "v4"])
        expect(carryMark(before, after, 4)).toBe(4)
    })

    it("is the start of the stanza it is in after two are joined", () => {
        const after = make(["v1", "v2", "b/v2", "c/v2", "v3/v2", "d/v2", "v4"])
        expect(carryMark(before, after, 4)).toBe(1)
    })

    it("follows the slide when slides are added, removed or moved before it", () => {
        expect(carryMark(before, make(["extra", "v1", "v2", "b/v2", "c/v2", "v3", "d/v3", "v4"]), 4)).toBe(5)
        expect(carryMark(before, make(["v2", "b/v2", "c/v2", "v3", "d/v3", "v4"]), 4)).toBe(3)
        const moved = make(["v3", "d/v3", "v1", "v2", "b/v2", "c/v2", "v4"])
        expect(isSameOrder(before, moved)).toBe(false)
        expect(carryMark(before, moved, 4)).toBe(0)
    })

    it("starts over when the slide it was at is deleted", () => {
        expect(carryMark(before, make(["v1", "v2", "b/v2", "c/v2", "v4"]), 4)).toBe(-1)
        expect(carryMark(before, before, -1)).toBe(-1)
    })
})

describe("the names in the bars above the song", () => {
    const ref = (id: string, layoutIndex: number, key = "") => ({ id, layoutIndex, data: key ? { actions: { slide_shortcut: { key } } } : {} })
    const slides = { c: { group: "Verse" }, v1: { group: "Verse" }, v2: { group: "Verse" } }

    it("are the ones on the stanza cards, so a verse with the chorus key is the chorus", () => {
        expect(getGroupNames([ref("c", 0, "a"), ref("v1", 1, "q"), ref("v2", 2, "w")], slides)).toEqual({ c: "Chorus", v1: "Verse 1", v2: "Verse 2" })
    })

    it("gives the slides joined into one stanza the same name", () => {
        const numbered = { a: { group: "Verse 1" }, b: { group: "Verse 1" } }
        const joined = [ref("a", 0), { id: "b", type: "child", layoutIndex: 1, parent: { id: "a", layoutIndex: 0 }, data: {} }]
        expect(getGroupNames(joined, numbered)).toEqual({ a: "Verse 1", b: "Verse 1" })
    })
})

describe("one name everywhere", () => {
    const ref = (id: string, layoutIndex: number) => ({ id, layoutIndex, data: {} })

    it("leaves groups that are not stanzas as they were, unless named for this song", () => {
        const slides = { s: { group: "Slide" }, n: { group: "Slide", stanzaLabel: "Welcome" } }
        expect(getGroupNames([ref("s", 0), ref("n", 1)], slides)).toEqual({ n: "Welcome" })
    })

    it("has a short form for the small labels", () => {
        expect(getShownName("Verse", "Chorus")).toBe("Chorus")
        expect(getShownName("V", "Chorus")).toBe("C")
        expect(getShownName("V", "Verse 2")).toBe("V2")
    })
})
