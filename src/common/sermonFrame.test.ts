import { describe, expect, it } from "vitest"
import type { SermonTexts } from "./sermonFile"
import { checkFrameReport, getFrameHtml, type FrameArea, type FrameText } from "./sermonFrame"

const area: FrameArea = [100, 100, 1000, 800]
const text: SermonTexts = ["தேவன் காத்தார்.", "God kept him."]
const box = (index: number, words: string, top: number, extra: Partial<FrameText> = {}): FrameText => ({ index, words, size: 64, visible: true, left: 100, right: 900, top, bottom: top + 80, ...extra })
const good = [box(0, text[0], 100), box(1, text[1], 200)]
const check = (texts: FrameText[], others: any[] = [], verse = false) => checkFrameReport({ texts, others: others.map((a) => ({ left: 0, right: 0, top: 0, bottom: 0, ...a })) }, text, area, verse)

describe("checkFrameReport", () => {
    it("accepts all words at full size, also in parts", () => {
        expect(check(good)).toEqual([])
        expect(check([box(0, text[0], 100), box(1, "God", 200), box(1, "kept him.", 300)], [{ text: "45", size: 200 }])).toEqual([])
    })

    it("refuses words that are missing, twice, or in another order", () => {
        for (const parts of [["God kept"], ["God kept", "kept him."], ["him.", "God kept"]]) expect(check([good[0], ...parts.map((a, i) => box(1, a, 200 + i * 100))])[0]).toContain("words")
    })

    it("refuses small, hidden, covered and outside text", () => {
        expect(check([good[0], box(1, text[1], 200, { size: 63 })])[0]).toContain("63px")
        expect(check([good[0], box(1, text[1], 200, { visible: false })])[0]).toContain("hidden")
        expect(check([good[0], box(1, text[1], 150)])[0]).toContain("over other text")
        expect(check([good[0], box(1, text[1], 200, { right: 1110 })])[0]).toContain("outside")
        expect(check([good[0], box(1, text[1], 850)])[0]).toContain("outside")
    })

    it("needs larger text for a verse, but not for its reference", () => {
        expect(check(good, [], true)).toEqual(["text is 64px, at least 70px"])
        expect(check([box(0, text[0], 100, { size: 48 }), box(1, text[1], 200, { size: 70 })], [], true)).toEqual([])
    })

    it("allows numbers of its own, but no words", () => {
        expect(check(good, [{ text: "Hope", size: 90 }])[0]).toContain("Hope")
        expect(check(good, [{ text: "நன்றி", size: 90 }])).toHaveLength(1)
        expect(check(good, [{ text: "45", size: 20 }])).toHaveLength(1)
    })

    it("refuses a number over the words", () => {
        expect(check(good, [{ text: "45", size: 200, left: 300, right: 600, top: 120, bottom: 300 }])).toEqual(["a number is over the text"])
        expect(check(good, [{ text: "45", size: 200, left: 300, right: 600, top: 400, bottom: 600 }])).toEqual([])
    })

    it("refuses an answer that is not a report", () => {
        expect(checkFrameReport({} as any, text, area)).toEqual(["no report"])
        expect(check([good[0], box(1, text[1], 200, { size: NaN })])).toHaveLength(1)
    })
})

describe("getFrameHtml", () => {
    const html = getFrameHtml({ html: '<script>x</script><img src="asset:a.png"><img src="asset:aa.png">', font: "data:font", colors: { ink: "#123456" }, assets: { "a.png": "data:1", "aa.png": "data:2" } })

    it("has the policy before anything of the page", () => {
        expect(html.indexOf("default-src 'none'")).toBeGreaterThan(0)
        expect(html.indexOf("default-src 'none'")).toBeLessThan(html.indexOf("<style"))
        expect(html.indexOf("default-src 'none'")).toBeLessThan(html.indexOf("<script>x"))
        expect(html).not.toMatch(/(connect|default)-src [^;]*https?/)
    })

    it("puts in the colors and pictures", () => {
        expect(html).toContain("--ink:#123456;")
        expect(html).toContain('<img src="data:1"><img src="data:2">')
    })
})
