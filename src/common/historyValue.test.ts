import { describe, expect, it } from "vitest"
import { pickSubValues, setSubValue } from "./historyValue"
import { getCustomName } from "./stanza"

// what undo stores and puts back when one value of some slides is changed
describe("undo of a value that was not there before", () => {
    const slides: any = { a: { group: "Verse 1", items: [] }, b: { group: "Verse 2", stanzaLabel: "Bridge", items: [] } }
    const undo = (id: string) => {
        const before = JSON.parse(JSON.stringify(pickSubValues(slides, [id], "stanzaLabel")))
        const slide: any = { ...slides[id], stanzaLabel: "Pre Chorus" }
        setSubValue(slide, "stanzaLabel", before[id])
        return slide
    }

    it("removes it, and does not put the whole slide there", () => {
        expect(undo("a")).toEqual({ group: "Verse 1", items: [] })
    })

    it("puts the old one back when there was one", () => {
        expect(undo("b").stanzaLabel).toBe("Bridge")
    })
})

describe("a custom stanza name saved wrongly before", () => {
    it("is ignored, so the usual name shows and renaming works", () => {
        expect(getCustomName({ group: "Verse 1" })).toBe("")
        expect(getCustomName(undefined)).toBe("")
        expect(getCustomName("  Pre Chorus ")).toBe("Pre Chorus")
    })
})
