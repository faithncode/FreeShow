import { describe, expect, it } from "vitest"
import { CONTROL_LOST_DELAY, getControlFollow, isControlHolder } from "./linkControl"

describe("who is in control", () => {
    it("the main computer follows the laptop only while the laptop is in control", () => {
        expect(getControlFollow("host", "client")).toBe(true)
        expect(getControlFollow("host", "host")).toBe(false)
    })
    it("the laptop follows the main computer unless it is in control", () => {
        expect(getControlFollow("client", "host")).toBe(true)
        expect(getControlFollow("client", "client")).toBe(false)
    })
    it("knows if this computer holds the control", () => {
        expect(isControlHolder("client", "client")).toBe(true)
        expect(isControlHolder("host", "client")).toBe(false)
    })
    it("gives the control back to the main computer after a short time without a link", () => {
        expect(CONTROL_LOST_DELAY).toBeGreaterThanOrEqual(5000)
        expect(CONTROL_LOST_DELAY).toBeLessThanOrEqual(30000)
    })
})
