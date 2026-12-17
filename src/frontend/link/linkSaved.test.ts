import { describe, expect, it } from "vitest"
import { addComputer, changeConnection, changeRole, choosePairing, getPairingOrder, isSharing, type LinkConnections, removeComputer, saveComputer, useComputer } from "./linkSaved"

const apply = (link: LinkConnections, values: LinkConnections | null) => ({ ...link, ...values })
let codes = 0
const createCode = () => "code" + ++codes

describe("linkSaved", () => {
    it("keeps the code of the main computer when the role is changed and back", () => {
        let link = apply({}, changeRole({}, "host", createCode))
        const code = link.code
        expect(code).toBeTruthy()
        link = apply(link, changeRole(link, "", createCode))
        link = apply(link, changeRole(link, "client", createCode))
        expect(link.code).toBe("")
        link = apply(link, changeRole(link, "host", createCode))
        expect(link).toMatchObject({ role: "host", enabled: true, code })
    })

    it("switches between two computers, and only shares songs with the first one", () => {
        let link: LinkConnections = { role: "client", enabled: true, ip: "10.0.0.1", code: "111111" }
        link = apply(link, saveComputer(link, "a", "Mac Studio"))
        link = apply(link, addComputer())
        expect(link).toMatchObject({ ip: "", code: "", enabled: false })
        link = apply(link, changeConnection(link, { ip: "10.0.0.2" }))
        link = apply(link, changeConnection(link, { code: "222222" }))
        link = apply(link, saveComputer(link, "b", "English PC"))
        expect(isSharing(link)).toBe(false)

        link = apply({ ...link, follow: false }, useComputer(link, "a"))
        expect(link).toMatchObject({ ip: "10.0.0.1", code: "111111", active: "a", enabled: true, follow: undefined })
        expect(isSharing(link)).toBe(true)
        link = apply(link, useComputer(link, "b"))
        expect(link).toMatchObject({ ip: "10.0.0.2", code: "222222", active: "b" })
        expect(isSharing(link)).toBe(false)
        expect(useComputer(link, "unknown")).toBe(null)
    })

    it("a new code is kept for the saved computer, and the others are not changed", () => {
        let link: LinkConnections = { role: "client", ip: "2", code: "old", active: "b", saved: [{ id: "a", name: "A", ip: "1", code: "x" }, { id: "b", name: "B", ip: "2", code: "old" }] }
        link = apply(link, changeConnection(link, { code: "new" }))
        expect(link.saved!.map((a) => a.code)).toEqual(["x", "new"])
    })

    it("does not save the same computer twice, and can be removed", () => {
        let link: LinkConnections = { role: "client", ip: "1", code: "x" }
        link = apply(link, saveComputer(link, "a", ""))
        link = apply({ ...link, active: undefined }, saveComputer({ ...link, code: "y" }, "b", "Again"))
        expect(link.saved).toEqual([expect.objectContaining({ id: "a", name: "1", code: "y" })])
        link = apply(link, removeComputer(link, "a"))
        expect(link).toMatchObject({ saved: [], active: undefined, ip: "1" })
    })
})

describe("pairing", () => {
    const saved = [
        { id: "a", name: "Mac Studio", ip: "10.0.0.1" },
        { id: "b", name: "English PC", ip: "10.0.0.2" }
    ]

    it("tries the active computer first", () => {
        expect(getPairingOrder({ saved, active: "b" }).map((a) => a.id)).toEqual(["b", "a"])
        expect(getPairingOrder({ saved }).map((a) => a.id)).toEqual(["a", "b"])
    })

    it("keeps the active computer when it answers", () => {
        expect(choosePairing({ saved, active: "a" }, ["b", "a"])).toBe("a")
    })

    it("uses another saved computer when the active one does not answer", () => {
        expect(choosePairing({ saved, active: "a" }, ["b"])).toBe("b")
    })

    it("returns null when nothing answers", () => {
        expect(choosePairing({ saved, active: "a" }, [])).toBeNull()
    })

    it("returns null with no saved computers", () => {
        expect(choosePairing({}, ["a"])).toBeNull()
    })
})
