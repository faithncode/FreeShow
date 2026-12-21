import { describe, expect, it } from "vitest"
import { withDeviceHandles } from "./deviceHandles"

describe("withDeviceHandles", () => {
    it("keeps the handle the device reports", () => {
        const [device] = withDeviceHandles([{ displayName: "DeckLink Mini", deviceHandle: "54:00000000:00360600" }])
        expect(device.deviceHandle).toBe("54:00000000:00360600")
    })

    it("names a device that reports no handle", () => {
        const [device] = withDeviceHandles([{ displayName: "UltraStudio Monitor 3G", deviceHandle: "" }])
        expect(device.deviceHandle).toBe("name:UltraStudio Monitor 3G")
    })

    it("uses the model name when there is no display name", () => {
        const [device] = withDeviceHandles([{ modelName: "UltraStudio Monitor 3G" } as any])
        expect(device.deviceHandle).toBe("name:UltraStudio Monitor 3G")
    })

    it("tells two identical devices apart", () => {
        const devices = withDeviceHandles([{ displayName: "UltraStudio" }, { displayName: "UltraStudio" }] as any[])
        expect(devices.map((a) => a.deviceHandle)).toEqual(["name:UltraStudio", "name:UltraStudio#2"])
    })
})
