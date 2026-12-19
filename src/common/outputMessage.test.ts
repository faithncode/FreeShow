import { describe, expect, it } from "vitest"
import { isForOtherOutput } from "./outputMessage"

describe("which screen a message is for", () => {
    it("gives the open song to every screen, its id is a song and not a screen", () => {
        expect(isForOtherOutput({ channel: "STAGE_CONTEXT", data: { id: "song1", layout: "l1" } }, "stage1")).toBe(false)
    })

    it("still keeps a message for one screen away from the others", () => {
        expect(isForOtherOutput({ channel: "PRESENT", data: { id: "stage1" } }, "main1")).toBe(true)
        expect(isForOtherOutput({ channel: "PRESENT", data: { id: "stage1" } }, "stage1")).toBe(false)
        expect(isForOtherOutput({ channel: "SHOWS", data: {} }, "main1")).toBe(false)
    })
})
