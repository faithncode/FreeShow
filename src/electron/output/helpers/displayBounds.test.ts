import { describe, expect, it } from "vitest"
import { pickSavedDisplayBounds } from "./displayBounds"

const mac = { id: 1, bounds: { x: 0, y: 0, width: 2560, height: 1440 } }
const tv = { id: 2, bounds: { x: 2560, y: 0, width: 1920, height: 1080 } }
const other = { id: 3, bounds: { x: -1920, y: 0, width: 1920, height: 1080 } }
const never = () => false

describe("an output goes back to its saved display", () => {
    it("moves to the saved display when its old coordinates are now on another one", () => {
        // the TV was at x 2560, but another monitor is plugged in there now
        const bounds = { x: 2560, y: 0, width: 1920, height: 1080 }
        const displays = [mac, { id: 4, bounds: { x: 2560, y: 0, width: 1280, height: 720 } }, { id: 2, bounds: { x: -1920, y: 0, width: 1920, height: 1080 } }]

        expect(pickSavedDisplayBounds(displays, "2", bounds, never)).toEqual({ x: -1920, y: 0, width: 1920, height: 1080 })
    })

    it("keeps its own bounds when they are on the saved display (a window smaller than the screen)", () => {
        const bounds = { x: 2700, y: 100, width: 1280, height: 720 }
        expect(pickSavedDisplayBounds([mac, tv], "2", bounds, never)).toBeNull()
    })

    it("does nothing when the saved display is not connected, or none is saved", () => {
        const bounds = { x: 0, y: 0, width: 1920, height: 1080 }
        expect(pickSavedDisplayBounds([mac, other], "2", bounds, never)).toBeNull()
        expect(pickSavedDisplayBounds([mac, tv], null, bounds, never)).toBeNull()
        expect(pickSavedDisplayBounds([mac, tv], "", bounds, never)).toBeNull()
    })

    it("never goes onto the display the app itself is on", () => {
        const bounds = { x: 5000, y: 0, width: 1920, height: 1080 }
        expect(pickSavedDisplayBounds([mac, tv], "1", bounds, (b) => b.x === 0)).toBeNull()
    })

    it("returns a copy, so the display is not changed later", () => {
        const result = pickSavedDisplayBounds([mac, tv], "2", { x: 0, y: 0, width: 1920, height: 1080 }, never)!
        result.x = 99
        expect(tv.bounds.x).toBe(2560)
    })
})
