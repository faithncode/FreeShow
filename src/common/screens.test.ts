import { describe, expect, it } from "vitest"
import { describeScreen, findScreen, placeOnScreen } from "./screens"

const screen = (id: number, label: string, x: number, more: any = {}) => ({ id, label, bounds: { x, y: 0, width: 1920, height: 1080 }, scaleFactor: 1, internal: false, ...more })
const laptop = screen(1, "Built-in", 0, { internal: true })
const tv = screen(2, "SAMSUNG TV", 1920)
const projector = screen(3, "EPSON PJ", 3840)
const saved = { screen: "2", screenInfo: describeScreen(tv), bounds: tv.bounds }

describe("finding the saved screen", () => {
    it("finds it as saved, and after the cables are swapped", () => {
        expect(findScreen(saved, [laptop, tv, projector])?.id).toBe(2)
        expect(findScreen(saved, [laptop, screen(3, "EPSON PJ", 1920), screen(2, "SAMSUNG TV", 3840)])?.id).toBe(2)
    })

    it("finds it by name when it got a new id or another place", () => {
        expect(findScreen(saved, [laptop, screen(7, "SAMSUNG TV", -1920)])?.id).toBe(7)
    })

    it("does not move to another screen when it is missing", () => {
        expect(findScreen(saved, [laptop, projector])).toBe(null)
        expect(findScreen(saved, [laptop])).toBe(null)
        // the id can be given to another screen
        expect(findScreen(saved, [laptop, screen(2, "EPSON PJ", 1920)])).toBe(null)
    })

    it("still finds it when its resolution or scaling changed", () => {
        expect(findScreen(saved, [laptop, screen(9, "SAMSUNG TV", 1920, { bounds: { x: 1920, y: 0, width: 1280, height: 720 } })])?.id).toBe(9)
    })

    it("uses the place for two screens of the same name, and guesses neither when that moved too", () => {
        const two = { screen: "2", screenInfo: describeScreen(screen(2, "TV", 1920)) }
        expect(findScreen(two, [screen(8, "TV", 1920), screen(9, "TV", 3840)])?.id).toBe(8)
        expect(findScreen(two, [screen(8, "TV", -1920), screen(9, "TV", 3840)])).toBe(null)
    })

    it("leaves a screen of the same name that another output has", () => {
        const two = { screen: "2", screenInfo: describeScreen(screen(2, "TV", 1920)) }
        expect(findScreen(two, [laptop, screen(3, "TV", 3840)], ["3"])).toBe(null)
    })

    it("works with what was saved before names were kept", () => {
        expect(findScreen({ screen: "2", bounds: tv.bounds }, [laptop, tv])?.id).toBe(2)
        expect(findScreen({ screen: "2", bounds: tv.bounds }, [laptop, screen(5, "", 1920)])?.id).toBe(5)
        expect(findScreen({ screen: "2", bounds: tv.bounds }, [laptop])).toBe(null)
    })
})

describe("the window on the screen", () => {
    it("fills the screen as it is now, so it does not bleed over or shrink", () => {
        const smaller = screen(2, "SAMSUNG TV", -1280, { bounds: { x: -1280, y: 0, width: 1280, height: 720 } })
        expect(placeOnScreen(saved, smaller)).toEqual(smaller.bounds)
    })

    it("keeps a window that was made smaller than the screen at its place on it", () => {
        const small = { ...saved, bounds: { x: 2020, y: 50, width: 800, height: 450 } }
        expect(placeOnScreen(small, screen(2, "SAMSUNG TV", -1920))).toEqual({ x: -1820, y: 50, width: 800, height: 450 })
    })
})
