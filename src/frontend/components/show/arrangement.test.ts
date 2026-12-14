import { describe, expect, it } from "vitest"
import { addToArrangement, moveInArrangement, removeFromArrangement } from "./arrangement"

const order = ["v1", "c", "v2"].map((id) => ({ id }))
const ids = (list: { id: string }[]) => list.map((a) => a.id).join(" ")

describe("arrangement", () => {
    it("adds a group again with its settings, without 'go to start'", () => {
        const first = { id: "c", end: true, actions: { slide_shortcut: { key: "a" } } }
        const added = addToArrangement(order, "c", 3, first)

        expect(ids(added)).toBe("v1 c v2 c")
        expect(added[3]).toEqual({ id: "c", actions: { slide_shortcut: { key: "a" } } })
        expect(added[3]).not.toBe(first)
        expect(ids(order)).toBe("v1 c v2")
    })

    it("adds between two", () => {
        expect(ids(addToArrangement(order, "b", 1))).toBe("v1 b c v2")
    })

    it("moves to a gap, forwards and backwards", () => {
        expect(ids(moveInArrangement(order, 0, 3))).toBe("c v2 v1")
        expect(ids(moveInArrangement(order, 2, 0))).toBe("v2 v1 c")
        expect(moveInArrangement(order, 1, 2)).toBe(order)
    })

    it("removes one, but never the last", () => {
        expect(ids(removeFromArrangement(order, 1))).toBe("v1 v2")
        expect(removeFromArrangement([{ id: "v1" }], 0)).toHaveLength(1)
    })
})
