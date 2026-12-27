import { describe, expect, it } from "vitest"
import { AccessGuard } from "./controllerAccess"

describe("AccessGuard", () => {
    it("only lets a connection in with the right password", () => {
        const guard = new AccessGuard()
        expect(guard.isIn("a", "123456")).toBe(false)
        expect(guard.enter("a", "000000", "123456", "tablet", 0)).toBe("wrong")
        expect(guard.isIn("a", "123456")).toBe(false)
        expect(guard.enter("a", " 123456 ", "123456", "tablet", 0)).toBe("ok")
        expect(guard.isIn("a", "123456")).toBe(true)
        expect(guard.isIn("b", "123456")).toBe(false)
    })

    it("asks again after the password is changed", () => {
        const guard = new AccessGuard()
        guard.enter("a", "123456", "123456", "tablet", 0)
        expect(guard.isIn("a", "654321")).toBe(false)
        expect(guard.list("654321")).toEqual([])
    })

    it("never lets anyone in without a password", () => {
        const guard = new AccessGuard()
        expect(guard.enter("a", "", "", "tablet", 0)).toBe("wrong")
        expect(guard.enter("a", undefined, "123456", "tablet", 0)).toBe("wrong")
        expect(guard.isIn("a", "")).toBe(false)
    })

    it("waits after five wrong tries, also from new connections", () => {
        const guard = new AccessGuard()
        for (let i = 0; i < 5; i++) expect(guard.enter(`id${i}`, "1", "123456", "tablet", i)).toBe("wrong")
        expect(guard.enter("new", "123456", "123456", "tablet", 10_000)).toBe("wait")
        expect(guard.enter("new", "123456", "123456", "tablet", 31_000)).toBe("ok")
    })

    it("does not keep other computers out", () => {
        const guard = new AccessGuard()
        for (let i = 0; i < 100; i++) guard.enter(`id${i}`, "1", "123456", "guesser", i * 1000)
        expect(guard.enter("switcher", "123456", "123456", "tablet", 100_000)).toBe("ok")
    })

    it("knows one device by its network", () => {
        const guard = new AccessGuard()
        for (let i = 0; i < 5; i++) guard.enter(`id${i}`, "1", "123456", `2001:db8:1:2::${i}`, i)
        expect(guard.enter("a", "123456", "123456", "2001:db8:1:2::99", 10)).toBe("wait")
        for (let i = 0; i < 5; i++) guard.enter(`v${i}`, "1", "123456", "::ffff:192.168.0.9", i)
        expect(guard.enter("b", "123456", "123456", "192.168.0.9", 10)).toBe("wait")
        expect(guard.enter("c", "123456", "123456", "192.168.0.10", 10)).toBe("ok")
    })

    it("does not count old mistakes", () => {
        const guard = new AccessGuard()
        for (let i = 0; i < 8; i++) expect(guard.enter("a", "1", "123456", "tablet", i * 40_000)).toBe("wrong")
    })
})
