import { describe, expect, it } from "vitest"
import { SERMON_COLORS } from "./sermonFile"
import { getContrast, getSermonColors } from "./sermonColors"

describe("getSermonColors", () => {
    const cases: [string, string, string][] = [
        ["light paper, brown", "#261c16", "#b06a16"],
        ["dark sky, gold", "#ffffff", "#ffd166"],
        ["dark, deep blue accent", "#f4f4f4", "#1b2a8a"],
        ["light, pale accent", "#111111", "#ffe9a8"],
        ["gray only", "#222222", "#888888"]
    ]

    it("is readable for light and dark presentations and any accent", () => {
        for (const [name, ink, accent] of cases) {
            const colors = getSermonColors(ink, accent)
            const isDark = getContrast(ink, "#000000") > getContrast(ink, "#ffffff")
            const paper = isDark ? "#1c1c22" : "#fffaf1"
            expect(getContrast(colors.key, paper), `${name} key`).toBeGreaterThanOrEqual(4.5)
            expect(getContrast(colors.mute, paper), `${name} mute`).toBeGreaterThanOrEqual(4.5)
            expect(getContrast(colors.soft, paper), `${name} soft`).toBeGreaterThanOrEqual(4.5)
            expect(getContrast(colors.on, colors.accent), `${name} on`).toBeGreaterThanOrEqual(4)
        }
    })

    it("has all colors as plain hex, also when it is given something else", () => {
        for (const [ink, accent] of [
            ["#261c16", "#b06a16"],
            ["rgb(1,2,3)", ""],
            ["#fff", "red"]
        ]) {
            const colors = getSermonColors(ink, accent)
            for (const key of SERMON_COLORS) expect(colors[key]).toMatch(/^#[0-9a-f]{6}([0-9a-f]{2})?$/)
        }
    })
})
