import { describe, expect, it, vi } from "vitest"
import { createNumpadGuard, createReportParser, findNumpadDevice, getNumpadTargets, getReportKeys, getNumpadFunction, getStanzaKeyLabel, isNumpadBackspace, isNumpadDigit, isNumpadFunction } from "./numpadKeys"

// mocked Raw Input data: [virtual key, scan code, flags]
const press = (scanCode: number, flags = 0) => [0, scanCode, flags]

const keyEvent = (code: string, extra: object = {}) => ({ code, target: null, preventDefault: vi.fn(), stopImmediatePropagation: vi.fn(), ...extra })

function setup(options: { enabled?: boolean; typing?: boolean } = {}) {
    let time = 1000
    const pending: (() => void)[] = []
    const redispatch = vi.fn()
    const guard = createNumpadGuard({
        isEnabled: () => options.enabled !== false,
        isTyping: () => !!options.typing,
        redispatch,
        now: () => time,
        delay: (callback) => pending.push(callback)
    })

    return { guard, redispatch, advance: (ms: number) => (time += ms), flush: () => pending.splice(0).forEach((a) => a()) }
}

describe("numpad layout", () => {
    it("maps all 18 keys", () => {
        // in physical order, left to right and top to bottom
        const keys = [press(69), press(53, 2), press(55), press(74), press(71), press(72), press(73), press(78), press(75), press(76), press(77), press(14), press(79), press(80), press(81), press(28, 2), press(82), press(83)]
        const result = keys.map((data) => {
            const action = getNumpadFunction(data)
            return action?.type === "peek" ? action.key : action?.type
        })

        expect(result).toEqual(["q", "w", "e", "menu", "r", "t", "y", "previous", "u", "i", "o", "next", "p", "[", "]", "a", "s", "b"])
    })

    it("accepts an extended NumLock", () => {
        expect(getNumpadFunction(press(69, 2))?.type).toBe("peek")
    })

    it("labels stanza keys like the stickers", () => {
        expect(["q", "r", "]", "a", "s", "b", "x"].map(getStanzaKeyLabel)).toEqual(["1", "4", "12", "C", "I", "B", "X"])
    })

    it("ignores other keys", () => {
        expect(getNumpadFunction(press(30))).toBeNull() // A
        expect(getNumpadFunction(press(28))).toBeNull() // main Enter
        expect(getNumpadFunction(press(71, 2))).toBeNull() // dedicated Home
        expect(getNumpadFunction([])).toBeNull()
    })

    it("detects Backspace", () => {
        expect(isNumpadBackspace(press(14))).toBe(true)
        expect(isNumpadBackspace(press(83))).toBe(false)
    })
})

describe("numpad detection", () => {
    // mocked device paths
    const path = (id: string, port: string) => `\\\\?\\HID#${id}#${port}#{guid}\\KBD`
    const saved = path("VID_3151&PID_3020&MI_00", "7&aaaa&0&0000")
    const moved = path("VID_3151&PID_3020&MI_00", "7&bbbb&0&0000")
    const laptop = path("VID_0B05&PID_1866&MI_01", "7&cccc&0&0000")

    it("only accepts number pad number keys", () => {
        expect(isNumpadDigit(press(71))).toBe(true)
        expect(isNumpadDigit(press(82))).toBe(true)
        expect(isNumpadDigit(press(71, 2))).toBe(false) // Home
        expect(isNumpadDigit(press(14))).toBe(false) // Backspace
        expect(isNumpadDigit(press(30))).toBe(false) // A
    })

    it("finds the numpad again in another port", () => {
        expect(findNumpadDevice(saved, [laptop, saved])).toBe(saved)
        expect(findNumpadDevice(saved, [laptop, moved])).toBe(moved)
    })

    it("keeps the saved device when it is missing or ambiguous", () => {
        const second = path("VID_3151&PID_3020&MI_00", "7&dddd&0&0000")
        expect(findNumpadDevice(saved, [laptop])).toBe(saved)
        expect(findNumpadDevice(saved, [moved, second])).toBe(saved)
    })
})

describe("numpad keyboard guard", () => {
    it("blocks number pad keys", () => {
        const { guard } = setup()
        for (const code of ["Numpad9", "NumpadDecimal", "NumpadEnter", "NumLock"]) {
            const e = keyEvent(code)
            guard.keydown(e)
            expect(e.stopImmediatePropagation).toHaveBeenCalled()
        }
    })

    it("leaves other keys, shortcuts, and a disabled numpad alone", () => {
        const events = [keyEvent("ArrowLeft"), keyEvent("Delete"), keyEvent("NumpadAdd", { ctrlKey: true })]
        const { guard } = setup()
        events.forEach(guard.keydown)

        const disabled = keyEvent("Numpad1")
        setup({ enabled: false }).guard.keydown(disabled)

        for (const e of [...events, disabled]) expect(e.preventDefault).not.toHaveBeenCalled()
    })

    it("drops a Backspace sent by the numpad, in either order", () => {
        const { guard, redispatch, advance, flush } = setup()

        guard.keydown(keyEvent("Backspace"))
        advance(10)
        guard.numpadBackspace()
        flush()

        advance(1000)
        guard.numpadBackspace()
        advance(10)
        guard.keydown(keyEvent("Backspace"))
        flush()

        expect(redispatch).not.toHaveBeenCalled()
    })

    it("re-sends a Backspace from the main keyboard", () => {
        const { guard, redispatch, advance, flush } = setup()
        guard.numpadBackspace()
        advance(1000)

        const e = keyEvent("Backspace")
        guard.keydown(e)
        expect(e.preventDefault).toHaveBeenCalled()
        flush()
        expect(redispatch).toHaveBeenCalledWith(e)
    })

    it("does not delay Backspace while typing, and passes released events", () => {
        const typing = keyEvent("Backspace")
        setup({ typing: true }).guard.keydown(typing)

        const released = keyEvent("Backspace")
        const { guard } = setup()
        guard.release(released)
        guard.keydown(released)

        for (const e of [typing, released]) expect(e.preventDefault).not.toHaveBeenCalled()
    })
})

describe("numpad keyboard reports (macOS)", () => {
    // [modifiers, reserved, 6 keys]
    const report = (...keys: number[]) => [0, 0, ...keys, ...Array(6 - keys.length).fill(0)]

    it("reads the held keys, also with a report id in front", () => {
        expect(getReportKeys(report(0x59, 0x5a))).toEqual([0x59, 0x5a])
        expect(getReportKeys([1, ...report(0x62)])).toEqual([0x62])
        // too many keys held
        expect(getReportKeys(report(1, 1, 1, 1, 1, 1))).toEqual([])
    })

    it("turns keypad keys into the same key presses as on Windows", () => {
        const parser = createReportParser()

        // keypad 7 is verse 4
        const press = parser.parse("numpad", report(0x5f))
        expect(press).toEqual([[0, 71, 0]])
        expect(getNumpadFunction(press[0])).toEqual({ type: "peek", key: "r" })
        expect(isNumpadDigit(press[0])).toBe(true)
    })

    it("sends extended keys with the extended flag", () => {
        const parser = createReportParser()

        // keypad Enter is the chorus, keypad / is verse 2
        expect(getNumpadFunction(parser.parse("numpad", report(0x58))[0])).toEqual({ type: "peek", key: "a" })
        parser.parse("numpad", report())
        expect(getNumpadFunction(parser.parse("numpad", report(0x54))[0])).toEqual({ type: "peek", key: "w" })
    })

    it("sends a key once while it is held, and again after it is released", () => {
        const parser = createReportParser()

        expect(parser.parse("numpad", report(0x5c))).toHaveLength(1)
        expect(parser.parse("numpad", report(0x5c))).toHaveLength(0)
        // a second key is held with the first one
        expect(parser.parse("numpad", report(0x5c, 0x5d))).toHaveLength(1)
        expect(parser.parse("numpad", report())).toHaveLength(0)
        expect(parser.parse("numpad", report(0x5c))).toHaveLength(1)
    })

    it("recognises Backspace, and ignores other keys", () => {
        const parser = createReportParser()

        expect(isNumpadBackspace(parser.parse("numpad", report(0x2a))[0])).toBe(true)
        parser.parse("numpad", report())
        // the letter A is not a numpad key
        expect(parser.parse("numpad", report(0x04))).toEqual([])
    })

    it("keeps each device apart", () => {
        const parser = createReportParser()

        expect(parser.parse("a", report(0x59))).toHaveLength(1)
        expect(parser.parse("b", report(0x59))).toHaveLength(1)
    })
})

describe("which computer a numpad drives", () => {
    it("is this computer unless it is set otherwise", () => {
        expect(getNumpadTargets(undefined, true)).toEqual({ here: true, other: false })
        expect(getNumpadTargets("here", true)).toEqual({ here: true, other: false })
    })
    it("can be the linked computer, or both", () => {
        expect(getNumpadTargets("other", true)).toEqual({ here: false, other: true })
        expect(getNumpadTargets("both", true)).toEqual({ here: true, other: true })
    })
    it("stays on this computer when there is no link", () => {
        expect(getNumpadTargets("other", false)).toEqual({ here: true, other: false })
        expect(getNumpadTargets("both", false)).toEqual({ here: true, other: false })
    })
})

describe("a numpad key from the other computer", () => {
    it("accepts the known keys", () => {
        expect(isNumpadFunction({ type: "menu" })).toBe(true)
        expect(isNumpadFunction({ type: "next" })).toBe(true)
        expect(isNumpadFunction({ type: "peek", key: "a" })).toBe(true)
    })
    it("ignores anything else", () => {
        expect(isNumpadFunction({ type: "peek" })).toBe(false)
        expect(isNumpadFunction({ type: "peek", key: 5 })).toBe(false)
        expect(isNumpadFunction({ type: "delete" })).toBe(false)
        expect(isNumpadFunction(null)).toBe(false)
        expect(isNumpadFunction("next")).toBe(false)
    })
})
