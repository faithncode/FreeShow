import { describe, expect, it } from "vitest"
import { checkSermon, decodeText, getAnimationFiles, getSermonReport, hasSameWords, isSafeSermonName, isSameSermon } from "./sermonFile"
import { getShowImportNames } from "./linkMedia"

const theme = { background: "bg.jpg", subject: "heart.png", title: "title.png", font: "font.ttf" }
const names = ["slides.pptx", "bg.jpg", "heart.png", "title.png", "font.ttf", "scene.webp"]
const make = (slides: any[], extra = {}): any => ({ format: "freeshow-sermon", version: 1, title: "Test", presentation: "slides.pptx", files: {}, theme, slides, ...extra })
const compare = { text: ["அவர் இழந்ததை எண்ணவில்லை; நன்மைகளை எண்ணினார்.", "He did not count losses; he counted good things."], animation: { type: "compare", icon: "x", first: ["அவர் இழந்ததை எண்ணவில்லை;", "He did not count losses;"], second: ["நன்மைகளை எண்ணினார்.", "he counted good things."] } }
const verse = { text: ["John 3:16", "For God so loved"], animation: { type: "verse" } }

describe("checkSermon", () => {
    it("accepts a complete file", () => {
        const check = checkSermon(make([compare, verse]), new Set(names))
        expect(check).toMatchObject({ errors: [], warnings: [], animated: 2 })
    })

    it("refuses other files, and files from a newer FreeShow", () => {
        for (const data of [null, "text", {}, { format: "other" }, make([]), make([verse], { version: 3 }), make([verse], { title: "" })]) {
            const check = checkSermon(data, new Set(names))
            expect(check.sermon).toBeNull()
            expect(check.errors).toHaveLength(1)
        }
    })

    it("refuses the file when the presentation is missing", () => {
        const check = checkSermon(make([compare, verse]), new Set(names.filter((a) => a !== "slides.pptx")))
        expect(check.sermon).toBeNull()
        expect(check.errors[0]).toContain("presentation")
    })

    it("keeps the normal slides when a picture of the animations or the font is missing", () => {
        for (const missing of ["bg.jpg", "font.ttf"]) {
            const check = checkSermon(make([compare, verse]), new Set(names.filter((a) => a !== missing)))
            expect(check.sermon?.slides).toHaveLength(2)
            expect(check.sermon?.theme).toBeUndefined()
            expect(check.animated).toBe(0)
            expect(check.warnings).toHaveLength(1)
        }
    })

    it("turns off only the animation that changes the words", () => {
        const changed = { ...compare, animation: { ...compare.animation, second: ["வேறு வார்த்தை", "other words"] } }
        const check = checkSermon(make([changed, verse]), new Set(names))
        expect(check.animated).toBe(1)
        expect(check.sermon?.slides[0].animation).toBeUndefined()
        expect(check.sermon?.slides[1].animation).toBeDefined()
        expect(check.warnings[0]).toContain("Slide 1")
    })

    it("turns off animations that are unknown or not complete", () => {
        const bad = [{ type: "video" }, { type: "thought", icon: "bomb", key: ["John", "God"] }, { type: "timeline", points: ["1", "2"], at: 5, key: ["John", "God"] }, { type: "list", id: "a", items: [["a", "b"]], at: 0 }, { type: "list", id: "a", items: [["a", "b"]], at: "length" }, { type: "compare", icon: "x", first: ["Jo", "For Go"], second: ["hn 3:16", "d so loved"] }, { type: "art", scene: "scene.webp", art: [{ file: "gone.png", x: 0, y: 0, w: 1 }] }]
        const check = checkSermon(make(bad.map((animation) => ({ ...verse, animation }))), new Set(names))
        expect(check.animated).toBe(0)
        expect(check.warnings).toHaveLength(bad.length)
        expect(check.sermon?.slides).toHaveLength(bad.length)
    })

    it("accepts a page for a slide, and turns off only the ones that are not complete", () => {
        const page = (animation: any, text = verse.text) => ({ text, animation: { type: "html", ...animation } })
        const slides = [page({ file: "s1.html" }), page({ file: "s1.html", assets: ["scene.webp"] }, ["", "One language"]), page({ file: "gone.html" }), page({ file: "bg.jpg" }), page({ file: "s1.html", assets: ["gone.png"] }), page({ file: "s1.html" }, ["", ""])]
        const check = checkSermon(make(slides, { version: 2 }), new Set([...names, "s1.html"]))
        expect(check.sermon?.slides.map((a) => !!a.animation)).toEqual([true, true, false, false, false, false])
        expect(check.warnings).toHaveLength(4)
        expect(getAnimationFiles(check.sermon!)).toEqual(expect.arrayContaining(["s1.html", "scene.webp"]))
    })

    it("only keeps plain colors and places inside the slide", () => {
        const check = checkSermon(make([verse], { theme: { ...theme, colors: { ink: "#fff", key: "red;background:url(http://x)" }, boxes: { text: [1, 2, 3, 99999], title: [1, 2, 3] } } }), new Set(names))
        expect(check.sermon?.theme?.colors).toEqual({ ink: "#fff" })
        expect(check.sermon?.theme?.boxes?.title).toEqual([1, 2, 3])
        expect(check.sermon?.theme?.boxes?.text).toEqual([34, 59, 1347, 965])
    })

    it("refuses names that could leave the folder or are not pictures or fonts", () => {
        for (const name of ["../a.jpg", "a/b.jpg", "a\\b.jpg", "C:a.jpg", ".a.jpg", "a.js", "a.svg", ""]) expect(isSafeSermonName(name)).toBe(false)
        expect(isSafeSermonName("001.jpg")).toBe(true)
    })

    it("does not put markup from the file in the report", () => {
        expect(getSermonReport("<img src=x>", 1, 1, ["<img src=y>"])).not.toContain("<img")
    })
})

it("the pictures and font of the animations follow the show to a linked computer", () => {
    const show = { media: { a: { path: "/data/Imports/Sermon/Test_1/1.jpg" } }, sermon: { files: { "font.ttf": { path: "C:\\data\\Imports\\Sermon\\Test_1\\font.ttf" } } } }
    expect(getShowImportNames(show)).toEqual(["Sermon/Test_1/1.jpg", "Sermon/Test_1/font.ttf"])
})

describe("hasSameWords", () => {
    const items = (...lines: string[]) => lines.map((value) => ({ lines: [{ text: [{ value }] }] }))
    const slide: any = { text: ["John 3:16", "For God so loved"], animation: { type: "verse" } }

    it("does not care about spaces, line breaks or the order of the text boxes", () => {
        expect(hasSameWords(slide, items("For God\u00a0so  loved ", "John 3:16"))).toBe(true)
    })

    it("is false when a word is changed, added or removed", () => {
        for (const text of ["For God so love", "For God so loved us", "For so loved"]) expect(hasSameWords(slide, items("John 3:16", text))).toBe(false)
        expect(hasSameWords(slide, undefined)).toBe(false)
    })

    it("a title slide has no text, so added text is shown", () => {
        const title: any = { text: ["", ""], animation: { type: "art", scene: "a.webp", art: [] } }
        expect(hasSameWords(title, [])).toBe(true)
        expect(hasSameWords(title, items("New text"))).toBe(false)
    })

    it("a list is not animated when one of its slides is edited", () => {
        const texts = [
            ["a", "one"],
            ["b", "two"]
        ]
        const slides = texts.map((text, at) => ({ items: items(...text), sermon: { text, animation: { type: "list", id: "x", items: texts, at } } }))
        const show = { slides: { 1: slides[0], 2: slides[1] } }
        expect(isSameSermon(show, slides[0])).toBe(true)
        expect(isSameSermon({ slides: { 1: slides[0], 2: { ...slides[1], items: items("b", "changed") } } }, slides[0])).toBe(false)
    })
})

describe("slides of other sermons", () => {
    it("animates a point in one language", () => {
        const one = { text: ["Those who wait, seek are those who recognise Jesus", ""], animation: { type: "thought", icon: "heart", key: ["recognise Jesus", ""] } }
        const two = { text: ["It is not enough to begin; one must also end.", ""], animation: { type: "compare", icon: "x", first: ["It is not enough to begin;", ""], second: ["one must also end.", ""] } }
        expect(checkSermon(make([one, two]), new Set(names))).toMatchObject({ warnings: [], animated: 2 })
    })

    it("accepts a thought without highlighted words, but not an empty slide", () => {
        const plainThought = { text: ["Only this", ""], animation: { type: "thought", icon: "heart", key: ["", ""] } }
        expect(checkSermon(make([plainThought]), new Set(names)).animated).toBe(1)
        expect(checkSermon(make([{ ...plainThought, text: ["", ""] }]), new Set(names)).animated).toBe(0)
    })

    it("does not need a subject and a small title", () => {
        const { subject: _s, title: _t, ...rest } = theme
        expect(checkSermon(make([verse], { theme: rest }), new Set(names))).toMatchObject({ warnings: [], animated: 1 })
        expect(checkSermon(make([verse], { theme: { ...theme, subject: "gone.png" } }), new Set(names)).animated).toBe(0)
    })

    it("knows text that is stored as HTML", () => {
        const items = [{ lines: [{ text: [{ value: "Lessons of Anna &amp; Simeon &lt;3&nbsp;&quot;now&quot;" }] }] }]
        expect(hasSameWords({ text: ['Lessons of Anna & Simeon <3 "now"', ""], animation: { type: "verse" } }, items)).toBe(true)
        expect(decodeText("a &amp;lt; b<br>c &#39;d&#39;")).toBe("a &lt; b c 'd'")
    })
})
