import { describe, expect, it } from "vitest"
import { getImportMediaName, getShowImportNames, isSafeImportName, setShowImportPaths, splitByBudget } from "./linkMedia"

const WIN = "C:\\Users\\x\\Documents\\FreeShow\\Imports\\PowerPoint\\Deck\\image1.png"
const MAC = "/Users/x/Documents/FreeShow/Imports/PDF/Song/1.jpg"

const show = () => ({
    media: { m: { path: WIN }, own: { path: "/Users/x/FreeShow/Media/pic.png" } },
    slides: { s: { items: [{ type: "text" }, { type: "media", src: MAC }, { type: "media", src: "data:image/png;base64,AAAA" }] } },
    settings: { customFonts: [{ path: "/Users/x/FreeShow/Imports/PowerPoint/Deck/font1.fntdata" }] }
})

describe("link media names", () => {
    it("names a file by its place in the imports folder, from a Windows or a Mac path", () => {
        expect(getImportMediaName(WIN)).toBe("PowerPoint/Deck/image1.png")
        expect(getImportMediaName(MAC)).toBe("PDF/Song/1.jpg")
        for (const other of ["/Users/x/FreeShow/Media/pic.png", "/Users/x/Imports/Other/a/b.png", "data:image/png;base64,AAAA", undefined, 5]) expect(getImportMediaName(other)).toBe(null)
    })

    it("refuses names that could leave the imports folder", () => {
        expect(isSafeImportName("PowerPoint/Deck/a.png")).toBe(true)
        for (const bad of ["../Shows/a.show", "PowerPoint/../../a.png", "/etc/passwd", "PowerPoint/Deck/", "PowerPoint\\Deck\\a.png", "PDF/a.jpg", "Other/Deck/a.png", "PowerPoint/Deck/a\0.png", 5]) expect(isSafeImportName(bad)).toBe(false)
    })

    it("finds the files of a presentation in its media, its slide pictures and its fonts", () => {
        expect(getShowImportNames(show()).sort()).toEqual(["PDF/Song/1.jpg", "PowerPoint/Deck/font1.fntdata", "PowerPoint/Deck/image1.png"])
        expect(getShowImportNames(undefined)).toEqual([])
        expect(getShowImportNames({ slides: {} })).toEqual([])
    })

    it("points the presentation at this computer's files and leaves other paths alone", () => {
        const target = show()
        const paths = new Map(getShowImportNames(target).map((name) => [name, "/here/" + name]))

        expect(setShowImportPaths(target, paths)).toBe(true)
        expect(target.media.m.path).toBe("/here/PowerPoint/Deck/image1.png")
        expect(target.media.own.path).toBe("/Users/x/FreeShow/Media/pic.png")
        expect(target.slides.s.items[1].src).toBe("/here/PDF/Song/1.jpg")
        expect(target.slides.s.items[2].src).toBe("data:image/png;base64,AAAA")
        expect(target.settings.customFonts[0].path).toBe("/here/PowerPoint/Deck/font1.fntdata")
        // nothing to change the second time
        expect(setShowImportPaths(target, paths)).toBe(false)
    })

    it("splits files into answers that are not too large", () => {
        const file = (name: string, size: number) => ({ name, size })

        const three = splitByBudget([file("a", 30), file("b", 30), file("c", 30)], 40, 80)
        expect([three.take.map((a) => a.name), three.rest.map((a) => a.name), three.tooBig]).toEqual([["a"], ["b", "c"], []])

        expect(splitByBudget([file("big", 60)], 40, 80).take).toHaveLength(1)
        const huge = splitByBudget([file("huge", 80), file("a", 10)], 40, 80)
        expect([huge.tooBig.map((a) => a.name), huge.take.map((a) => a.name)]).toEqual([["huge"], ["a"]])
    })
})
