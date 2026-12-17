import { describe, expect, it } from "vitest"
import { applyStageLayouts, getStageLayoutPayload } from "./linkStageSync"

const layout = (name: string) => ({ name, items: {}, settings: {} })

describe("getStageLayoutPayload", () => {
    it("is the stage layouts and the one the stage output shows", () => {
        const layouts = { a: layout("Lyrics"), b: layout("Clock") }
        const outputs = { led: { name: "LED" }, tv: { name: "Stage", stageOutput: "b" } }
        expect(getStageLayoutPayload(layouts, outputs)).toEqual({ layouts, outputLayout: "b" })
    })
    it("has no layout for the output when there is no stage output, or its layout is gone", () => {
        const layouts = { a: layout("Lyrics") }
        expect(getStageLayoutPayload(layouts, { led: {} }).outputLayout).toBe("")
        expect(getStageLayoutPayload(layouts, { tv: { stageOutput: "gone" } }).outputLayout).toBe("")
    })
})

describe("applyStageLayouts", () => {
    const remote = { layouts: { a: layout("Lyrics 2"), b: layout("Clock") }, outputLayout: "a" }

    it("replaces the layouts the main computer has and keeps the others", () => {
        const result = applyStageLayouts({ a: layout("Lyrics"), own: layout("Mine") }, {}, remote)
        expect(Object.keys(result.layouts).sort()).toEqual(["a", "b", "own"])
        expect(result.layouts.a.name).toBe("Lyrics 2")
        expect(result.layouts.own.name).toBe("Mine")
    })
    it("shows the layout of the main computer on every stage output of this one", () => {
        const outputs = { led: { name: "LED" }, tv: { stageOutput: "own" }, tv2: { stageOutput: "b" } }
        const result = applyStageLayouts({ own: layout("Mine") }, outputs, remote)
        expect(result.outputs.tv.stageOutput).toBe("a")
        expect(result.outputs.tv2.stageOutput).toBe("a")
        expect(result.outputs.led).toEqual({ name: "LED" })
    })
    it("leaves the outputs when the main computer shows no stage layout", () => {
        const outputs = { tv: { stageOutput: "own" } }
        const result = applyStageLayouts({ own: layout("Mine") }, outputs, { ...remote, outputLayout: "" })
        expect(result.outputs.tv.stageOutput).toBe("own")
    })
    it("says if anything changed, so nothing is saved again for nothing", () => {
        const first = applyStageLayouts({}, { tv: { stageOutput: "x" } }, remote)
        expect(first.changed).toBe(true)
        const second = applyStageLayouts(first.layouts, first.outputs, remote)
        expect(second.changed).toBe(false)
    })
    it("ignores a payload that is not layouts", () => {
        expect(applyStageLayouts({ own: layout("Mine") }, {}, { layouts: null, outputLayout: 5 } as any).changed).toBe(false)
    })
})
