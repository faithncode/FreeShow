import { describe, expect, it } from "vitest"
import type { SermonTexts } from "./sermonFile"
import { getSameShare, keepChoices, planShots, suggestSlides, type DraftSlide, type SourceSlide } from "./sermonSuggest"

const source = (texts: string[], extra: Partial<SourceSlide> = {}): SourceSlide => ({ texts, reference: "", hidden: false, art: [], scene: "", ...extra })
const page = (text: SermonTexts, file: string, extra: Partial<DraftSlide> = {}): DraftSlide => ({ text, check: false, shot: "half", animation: { type: "html", file }, ...extra })
const verse = (words: string): DraftSlide => ({ text: ["John 1:1", words], check: false, animation: { type: "verse" } })

describe("suggestSlides", () => {
    it("animates titles and verses, points stay normal slides", () => {
        const slides = suggestSlides([source([], { art: [{ file: "a.png", x: 0, y: 0, w: 9 }], scene: "s.jpg" }), source(["John 3:16", "For God so loved"], { reference: "John 3:16" }), source(["A point", "In two languages"]), source(["Hidden"], { hidden: true })])
        expect(slides.map((a) => a.animation?.type)).toEqual(["art", "verse", undefined, undefined])
    })

    it("does not animate a slide with three texts, and marks it", () => {
        expect(suggestSlides([source(["a", "b", "c"])])[0]).toEqual({ text: ["", ""], check: true })
    })
})

describe("keepChoices", () => {
    const before = [page(["one", "1"], "s1.html"), page(["two", "2"], "s2.html", { shot: "sideL" }), { text: ["three", "3"] as SermonTexts, check: false, off: { type: "html" as const, file: "s3.html" } }]

    it("keeps everything of slides with the same words, also when a slide is added", () => {
        const after = keepChoices(before, suggestSlides([source(["new", "n"]), source(["one", "1"]), source(["two changed", "2"]), source(["three", "3"])]))
        expect(after[1]).toBe(before[0])
        expect(after[3]).toBe(before[2])
        expect(after[0]).toMatchObject({ check: true })
        expect(after[2]).toMatchObject({ check: true })
        expect(after[2].animation).toBeUndefined()
    })

    it("always takes title pictures from the new presentation, and marks them", () => {
        const title = (file: string) => source([], { art: [{ file, x: 0, y: 0, w: 9 }], scene: "s.jpg" })
        const old = suggestSlides([title("a.png"), source(["one", "1"]), title("b.png")])
        const files = (slides: DraftSlide[]) => slides.map((a) => (a.animation?.type === "art" ? a.animation.art[0].file : ""))
        // removed, added and corrected
        expect(files(keepChoices(old, suggestSlides([source(["one", "1"]), title("b.png")])))).toEqual(["", "b.png"])
        expect(files(keepChoices(old, suggestSlides([title("new.png"), title("a.png"), source(["one", "1"]), title("b.png")])))).toEqual(["new.png", "a.png", "", "b.png"])
        const corrected = keepChoices(old, suggestSlides([title("a2.png"), source(["one", "1"]), title("b.png")]))
        expect(files(corrected)).toEqual(["a2.png", "", "b.png"])
        expect(corrected[0].check).toBe(true)
    })

    it("does not keep a list from before when one of its slides is changed", () => {
        const items: SermonTexts[] = [
            ["a", "1"],
            ["b", "2"]
        ]
        const list = items.map((text, at): DraftSlide => ({ text, check: false, animation: { type: "list", id: "l", items, at } }))
        expect(keepChoices(list, suggestSlides(items.map((a) => source(a)))).every((a) => a.animation)).toBe(true)
        expect(keepChoices(list, suggestSlides([source(["a", "1"]), source(["c", "2"])])).some((a) => a.animation)).toBe(false)
    })

    it("knows a correction from another sermon", () => {
        expect(getSameShare(before, suggestSlides([source(["one", "1"]), source(["two", "2"]), source(["other", "3"])]))).toBeCloseTo(2 / 3)
        expect(getSameShare(before, suggestSlides([source(["x", "1"])]))).toBe(0)
        expect(getSameShare(before, [])).toBe(0)
    })
})

describe("planShots", () => {
    it("gives both languages of a verse one shot, and the next verse another", () => {
        const shots = planShots([verse("a"), verse("அ"), verse("b"), verse("ஆ")], () => true).map((a) => a.shot)
        expect(shots).toEqual(["side", "side", "sideL", "sideL"])
    })

    it("only uses shots with room, and never changes a shot that was chosen", () => {
        const slides = [verse("a"), verse("அ"), page(["p", "p"], "s.html", { shot: "side" }), verse("same words"), verse("same words")]
        const planned = planShots(slides, (i, shot) => shot === "side" && i !== 1)
        expect(planned.map((a) => a.shot)).toEqual(["text", "text", "side", "side", "side"])
    })
})
