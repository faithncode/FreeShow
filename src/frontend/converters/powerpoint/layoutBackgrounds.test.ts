import { describe, expect, it } from "vitest"
import { getBackgroundKey, getLayoutKey, pickBackgroundSources } from "./layoutBackgrounds"

const text = { type: "text" }
const decoration = { type: "media", decoration: true }
const slide = (layoutNumber: number | undefined, items: any[], bgImage: string | null = null) => ({ layoutNumber, items, bgImage })

describe("backgrounds per layout", () => {
    it("names a layout by its number, and slides without one share the master", () => {
        expect(getLayoutKey({ layoutNumber: 3 })).toBe("layout3")
        expect(getLayoutKey({})).toBe("master")
    })

    it("takes the first text slide with a background for each layout", () => {
        const a = slide(2, [text], "a.png")
        const b = slide(2, [text], "b.png")
        const c = slide(3, [text, decoration])
        const sources = pickBackgroundSources([a, b, c])

        expect(sources.get("layout2")).toBe(a)
        expect(sources.get("layout3")).toBe(c)
    })

    it("uses a picture-only slide when no text slide of that layout has a background", () => {
        const noBackground = slide(5, [text])
        const picture = slide(5, [], "p.png")
        const sources = pickBackgroundSources([noBackground, picture])

        expect(sources.get("layout5")).toBe(picture)
    })

    it("prefers a text slide of another layout as the first background", () => {
        const picture = slide(6, [], "p.png")
        const withText = slide(2, [text], "a.png")
        const sources = pickBackgroundSources([picture, withText])

        expect([...sources.keys()]).toEqual(["layout2", "layout6"])
    })

    it("gives no source to a layout without background or decoration", () => {
        const sources = pickBackgroundSources([slide(4, [text])])
        expect(sources.has("layout4")).toBe(false)
    })

    it("skips slides that could not be converted", () => {
        const a = slide(2, [text], "a.png")
        expect(pickBackgroundSources([undefined, a, undefined]).get("layout2")).toBe(a)
    })

    it("gives a layout without a source the first background found", () => {
        const sources = pickBackgroundSources([slide(2, [text], "a.png"), slide(3, [text], "b.png")])

        expect(getBackgroundKey(sources, { layoutNumber: 3 })).toBe("layout3")
        expect(getBackgroundKey(sources, { layoutNumber: 9 })).toBe("layout2")
        expect(getBackgroundKey(new Map(), { layoutNumber: 3 })).toBeNull()
    })
})
