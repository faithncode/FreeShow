import { describe, expect, it } from "vitest"
import { getStageUrl } from "./linkStage"

const client = { role: "client" as const, enabled: true, ip: "10.0.0.5", stageMode: "main" as const }

describe("getStageUrl", () => {
    it("is the stage page of the main computer when it is connected and chosen", () => {
        expect(getStageUrl(client, true)).toBe("http://10.0.0.5:5511/")
    })
    it("uses the stage port that was set", () => {
        expect(getStageUrl({ ...client, stagePort: 6000 }, true)).toBe("http://10.0.0.5:6000/")
    })
    it("is empty when the laptop keeps its own view, or is not connected", () => {
        expect(getStageUrl({ ...client, stageMode: "own" }, true)).toBe("")
        expect(getStageUrl({ ...client, stageMode: undefined }, true)).toBe("")
        expect(getStageUrl(client, false)).toBe("")
    })
    it("is empty for a main computer, a link that is off, or no address", () => {
        expect(getStageUrl({ ...client, role: "host" }, true)).toBe("")
        expect(getStageUrl({ ...client, enabled: false }, true)).toBe("")
        expect(getStageUrl({ ...client, ip: "" }, true)).toBe("")
    })
    it("never builds an address that is not a plain host", () => {
        expect(getStageUrl({ ...client, ip: "evil.com/x?" }, true)).toBe("")
        expect(getStageUrl({ ...client, ip: "10.0.0.5@evil.com" }, true)).toBe("")
    })
})
