import { describe, expect, it } from "vitest"
import { getIdleSeconds, getPress, getPressSettings } from "./stanzaPress"

describe("stanza presses", () => {
    it("keeps what was set before this could be changed", () => {
        expect(getPressSettings({}, "numpad")).toEqual({ first: "queue", second: "none", seconds: 7 })
        expect(getPressSettings({ stageRequestMode: "peek", stagePeekDuration: 12 }, "numpad")).toEqual({ first: "peek", second: "none", seconds: 12 })
        expect(getPressSettings({ stageRequestMode: "peek" }, "phone").first).toBe("peek")
    })

    it("the app goes to next unseen first, then on stage", () => {
        expect(getPress({ stageRequestMode: "peek" }, "app", false).action).toBe("queue")
        expect(getPress({}, "app", true).action).toBe("stage")
    })

    it("each way of pressing has its own settings", () => {
        const special = { stanzaPress: { numpad: { first: "peek", seconds: 7 }, app: { first: "stage", second: "live" } } }
        expect(getPress(special, "numpad", false)).toEqual({ action: "peek", seconds: 7 })
        expect(getPress(special, "app", false).action).toBe("stage")
        expect(getPress(special, "app", true).action).toBe("live")
    })

    it("does the same as the linked computer, or what is set here", () => {
        expect(getPress({}, "linked", false, { press: "peek", seconds: 5 })).toEqual({ action: "peek", seconds: 5 })
        expect(getPress({ stanzaPress: { linked: { first: "alert" } } }, "linked", false, { press: "peek" }).action).toBe("alert")
    })

    it("the linked computer can never change the main screen", () => {
        expect(getPress({}, "linked", false, { press: "live" }).action).toBe("queue")
        expect(getPress({ stanzaPress: { linked: { first: "live" } } }, "linked", false, { press: "stage" }).action).toBe("stage")
    })

    it("can be turned off, also for pressing again", () => {
        const special = { stanzaPress: { app: { first: "off", second: "live" }, linked: { first: "off" } } }
        expect(getPress(special, "app", false).action).toBe("off")
        expect(getPress(special, "app", true).action).toBe("off")
        expect(getPress(special, "linked", false, { press: "stage" }).action).toBe("off")
        expect(getPress(special, "numpad", false).action).toBe("queue")
    })

    it("ignores wrong values", () => {
        expect(getPressSettings({ stanzaPress: { app: { first: "x", second: "y", seconds: 900 } } }, "app")).toEqual({ first: "queue", second: "stage", seconds: 7 })
        expect(getIdleSeconds({ stanzaPress: { idleSeconds: 0 } })).toBe(0)
        expect(getIdleSeconds({ stanzaPress: { idleSeconds: null } })).toBe(20)
    })
})
