import { describe, expect, it, vi } from "vitest"

const h = vi.hoisted(() => {
    const store = (value: any) => ({ set: (v: any) => (value = v), update: (fn: any) => (value = fn(value)), subscribe: (fn: any) => (fn(value), () => {}) })
    const names = ["break", "bridge", "chorus", "intro", "outro", "pre_chorus", "tag", "verse"]
    const labels = { break: "Break", bridge: "Bridge", chorus: "Chorus", intro: "Intro", outro: "Outro", pre_chorus: "Pre-Chorus", tag: "Tag", verse: "Verse" }
    return { store, groups: Object.fromEntries(names.map((name) => [name, { name }])), labels }
})
vi.mock("../stores", () => {
    const s = h.store
    return { activePopup: s(null), activeProject: s(null), activeShow: s(null), alertMessage: s(""), dictionary: s({ groups: h.labels }), drawerTabsData: s({}), formatNewShow: s(false), groups: s(h.groups), special: s({}), splitLines: s(0), groupNumbers: s(true) }
})
vi.mock("../classes/Show", () => ({ ShowObj: class { name = ""; settings = {}; meta: any = {}; quickAccess = {}; slides = {}; layouts: any; constructor(_p: any, _c: any, id: string) { this.layouts = { [id]: { slides: [] } } } } }))
vi.mock("../components/edit/scripts/textStyle", () => {
    const getItemText = (item: any) => (item.lines || []).map((l: any) => l.text.map((t: any) => t.value).join("")).join("\n")
    return { getItemText, getSlideText: (slide: any) => (slide?.items || []).map(getItemText).join("\n") }
})
vi.mock("../components/helpers/array", () => ({ clone: (a: any) => (a === undefined ? a : JSON.parse(JSON.stringify(a))) }))
vi.mock("../components/helpers/history", () => ({ history: () => {} }))
vi.mock("../components/helpers/setShow", () => ({ setQuickAccessMetadata: (a: any) => a }))
vi.mock("../components/helpers/show", () => ({
    checkName: (a: string) => a,
    getCustomMetadata: () => ({}),
    getLabelId: (a: string) => a.toLowerCase().replace(/x[0-9]/g, "").replace(/[[\]'":0-9]/g, "").trim().replaceAll(" ", "_").replaceAll("-", "_")
}))
vi.mock("../components/helpers/shows", () => ({ _show: () => ({ get: () => null }) }))
vi.mock("../components/show/formatTextEditor", () => ({ linesToTextboxes: (lines: string[]) => [{ lines: lines.map((value) => ({ text: [{ value, style: "" }] })) }] }))
vi.mock("../show/slides", () => ({ VIRTUAL_BREAK_CHAR: "" }))
vi.mock("../utils/language", () => ({ translateText: (a: string) => a }))
vi.mock("./importHelpers", () => ({ setTempShows: () => {} }))

import { getStanzaInfos } from "../../common/stanza"
import { special } from "../stores"
import { convertText } from "./txt"

const convert = (text: string, autoAssignShortcuts = true) => {
    const { show } = convertText({ text, name: "Song", returnData: true, autoAssignShortcuts }) as any
    const layout = (Object.values(show.layouts)[0] as any).slides
    const text_ = (slide: any) => slide.items.flatMap((i: any) => i.lines.map((l: any) => l.text[0].value)).join("/")
    const infos = getStanzaInfos(layout.map((data: any, layoutIndex: number) => ({ id: data.id, layoutIndex, data })), show.slides)
    return layout.map((data: any) => {
        const slide = show.slides[data.id]
        const all = [text_(slide), ...(slide.children || []).map((id: string) => text_(show.slides[id]))].join(" + ")
        return `${slide.group}|${data.actions?.slide_shortcut?.key || ""}|${infos.find((a) => a.id === data.id)?.label}|${all}`
    })
}

describe("labels and hotkeys of imported lyrics", () => {
    it("has the keys of the labels, not of the order", () => {
        expect(convert("[Intro]\noh oh\n\n[Verse 1]\nline one\n\n[Chorus]\nhalle\n\n[Verse 2]\nline two\n\n[Pre-Chorus]\nup up\n\n[Bridge]\nbri")).toEqual([
            "intro|s|Intro|oh oh",
            "verse|q|Verse 1|line one",
            "chorus|a|Chorus|halle",
            "verse|w|Verse 2|line two",
            "pre_chorus|e|Pre Chorus|up up",
            "bridge|b|Bridge|bri"
        ])
    })
    it("finds labels without brackets, also without empty lines", () => {
        expect(convert("(Intro)\noh oh\nVerse 1\nline one\nCHORUS:\nhalle\nVerse 2 -\nline two\nPallavi\npal").map((a: string) => a.split("|").slice(1).join("|"))).toEqual(["s|Intro|oh oh", "q|Verse 1|line one", "a|Chorus|halle", "w|Verse 2|line two", expect.stringContaining("|Chorus|pal")])
    })
    it("keeps the text under a label that has an empty line below", () => {
        expect(convert("Intro\n\noh oh\n\nChorus\n\nhalle\n\nmore\n\nVerse 1\n\nline one")).toEqual(["intro|s|Intro|oh oh", "chorus|a|Chorus|halle", "verse|q|Verse 1|more", "verse|w|Verse 2|line one"])
    })
    it("has the label of a hotkey", () => {
        expect(convert("<s>\noh oh\n\n<q>\nline one\n\n<a>\nhalle\n\n<w>\nline two\n\n<b>\nbri", false)).toEqual(["intro|s|Intro|oh oh", "verse|q|Verse 1|line one", "chorus|a|Chorus|halle", "verse|w|Verse 2|line two", "bridge|b|Bridge|bri"])
    })
    it("reads a hotkey next to, above or below the label", () => {
        for (const label of ["[Chorus] <a>", "Chorus <a>", "<a>\n[Chorus]", "<a>\nChorus", "<a>\n\nChorus", "[Chorus]\n<a>", "Chorus: <A>", "<a> Chorus"]) expect(convert(`Verse 1\nline one\n\n${label}\nhalle`), label).toEqual(["verse|q|Verse 1|line one", "chorus|a|Chorus|halle"])
    })
    it("a tag or label only covers its own stanza", () => {
        const song = "one\n\n<a>\nhalle\n\ntwo\n\nthree\n\n<b>\nbri\n\nfour"
        expect(convert(song).map((a: string) => a.split("|").slice(0, 2).join() + "," + a.split("|")[3])).toEqual(["verse,q,one", "chorus,a,halle", "verse,w,two", "verse,e,three", "bridge,b,bri", "verse,r,four"])
    })
    it("has one group for a stanza that comes again, whichever copy is marked", () => {
        const short = (song: string) => convert(song).map((a: string) => a.split("|").slice(0, 3).join())
        // a repeated verse stays that verse, it is not made a chorus
        expect(short("one\n\ntwo\n\nOne,\n\nthree\n\ntwo")).toEqual(["verse,q,Verse 1", "verse,w,Verse 2", "verse,,Verse 1", "verse,e,Verse 3", "verse,,Verse 2"])
        // marked only the second time: the first one is the chorus too
        expect(short("one\n\nhalle\n\ntwo\n\n<a>\nhalle")).toEqual(["verse,q,Verse 1", "chorus,a,Chorus", "verse,w,Verse 2", "chorus,a,Chorus"])
        expect(short("one\n\nhalle x2\n\n[Chorus]\nhalle")).toEqual(["verse,q,Verse 1", "chorus,a,Chorus", "chorus,,Chorus", "chorus,,Chorus"])
    })
    it("keeps the lines below a label together when guessing is turned on", () => {
        special.set({ autoGroups: true })
        expect(convert("[Verse 1]\nline one\n\nmore\n\n<a>\nhalle\n\nlast").map((a: string) => a.split("|")[3])).toEqual(["line one + more", "halle + last"])
        special.set({})
    })
    it("has one key for a repeated chorus, and none when it's off", () => {
        const song = "[Verse]\none\n\n[Chorus]\nhalle\n\n[Verse]\ntwo\n\n[Chorus]\nhalle"
        expect(convert(song).map((a: string) => a.split("|").slice(1, 3).join())).toEqual(["q,Verse 1", "a,Chorus", "w,Verse 2", ",Chorus"])
        expect(convert(song, false).every((a: string) => a.split("|")[1] === "")).toBe(true)
    })
    it("has a stanza copied out again as that stanza sung again", () => {
        const song = "one\ntwo\n\n<a>\nhalle up\nhalle down\n\nhalle up\nhalle down\n\nHalle up,\nhalle down\n\nbye now\n\nbye bye"
        expect(convert(song, false).map((a: string) => a.split("|").filter((_, i) => i !== 2).join("|"))).toEqual(["verse||one/two", "chorus|a|halle up/halle down", "chorus|a|halle up/halle down", "chorus|a|halle up/halle down", "verse||bye now", "verse||bye bye"])
    })
    it("has only verses until a stanza is marked", () => {
        const stanzas = "la la la\nla la la\n\noh my\nso good\n\nhalle halle\nhalle halle\n\nbye now\nbye then"
        expect(convert(stanzas).map((a: string) => a.split("|").slice(0, 3).join())).toEqual(["verse,q,Verse 1", "verse,w,Verse 2", "verse,e,Verse 3", "verse,r,Verse 4"])
    })
    it("keeps lyrics that only contain a label word", () => {
        expect(convert("Verse 1\nSing the chorus\nBridge over water").length).toBe(1)
    })
})

describe("lyrics pasted from a document", () => {
    const texts = (text: string) => convert(text).map((a: string) => a.split("|")[3])

    it("keeps the lines that were made with a line break inside a paragraph", () => {
        expect(texts("one\u2028two\u2028three\n\nfour\vfive")).toEqual(["one/two/three", "four/five"])
    })
    it("splits at lines that only have spaces or tabs", () => {
        expect(texts("one\ntwo\n\t\nthree\n \u00a0 \nfour")).toEqual(["one/two", "three", "four"])
    })
    it("keeps repeated stanzas in the order of the song", () => {
        expect(texts("verse text here\nsecond line\n\nthe chorus is this\nand more\n\nverse text here\nsecond line\n\nthe chorus is this\nand more")).toEqual(["verse text here/second line", "the chorus is this/and more", "verse text here/second line", "the chorus is this/and more"])
    })
})
