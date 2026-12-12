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
        expect(convert("Intro\n\noh oh\n\nChorus\n\nhalle\n\nmore\n\nVerse 1\n\nline one")).toEqual(["intro|s|Intro|oh oh", "chorus|a|Chorus|halle + more", "verse|q|Verse 1|line one"])
    })
    it("has the label of a hotkey", () => {
        expect(convert("<s>\noh oh\n\n<q>\nline one\n\n<a>\nhalle\n\n<w>\nline two\n\n<b>\nbri", false)).toEqual(["intro|s|Intro|oh oh", "verse|q|Verse 1|line one", "chorus|a|Chorus|halle", "verse|w|Verse 2|line two", "bridge|b|Bridge|bri"])
    })
    it("reads a hotkey next to, above or below the label", () => {
        for (const label of ["[Chorus] <a>", "Chorus <a>", "<a>\n[Chorus]", "<a>\nChorus", "<a>\n\nChorus", "[Chorus]\n<a>", "Chorus: <A>", "<a> Chorus"]) expect(convert(`Verse 1\nline one\n\n${label}\nhalle`), label).toEqual(["verse|q|Verse 1|line one", "chorus|a|Chorus|halle"])
    })
    it("a hotkey without a label is not part of the stanza before", () => {
        expect(convert("[Verse 1]\nline one\n\nmore\n\n<a>\nhalle\n\nlast", false)).toEqual(["verse|q|Verse 1|line one + more", "chorus|a|Chorus|halle + last"].map((a, i) => (i ? a : a.replace("|q|", "||"))))
    })
    it("has one key for a repeated chorus, and none when it's off", () => {
        const song = "[Verse]\none\n\n[Chorus]\nhalle\n\n[Verse]\ntwo\n\n[Chorus]\nhalle"
        expect(convert(song).map((a: string) => a.split("|").slice(1, 3).join())).toEqual(["q,Verse 1", "a,Chorus", "w,Verse 2", ",Chorus"])
        expect(convert(song, false).every((a: string) => a.split("|")[1] === "")).toBe(true)
    })
    it("keeps lyrics that only contain a label word", () => {
        expect(convert("Verse 1\nSing the chorus\nBridge over water").length).toBe(1)
    })
})
