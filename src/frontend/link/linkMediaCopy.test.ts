import { describe, expect, it, vi } from "vitest"
import { copyMedia, type MediaReply } from "./linkMediaCopy"

const reply = (files: string[], rest: string[] = [], missing: string[] = [], tooBig: string[] = []): MediaReply => ({ files: files.map((name) => ({ name, data: "" })), rest, missing, tooBig })
const save = async (files: { name: string }[]) => files.map((a) => a.name)

describe("copying files from the other computer", () => {
    it("asks again for the rest until everything is here", async () => {
        const ask = vi.fn().mockResolvedValueOnce(reply(["a"], ["b"])).mockResolvedValueOnce(reply(["b"]))

        expect(await copyMedia(["a", "b"], { ask, save })).toEqual({ saved: ["a", "b"], failed: [] })
        expect(ask.mock.calls).toEqual([[["a", "b"]], [["b"]]])
    })

    it("names what could not be copied", async () => {
        const ask = async () => reply(["a"], [], ["b"], ["c"])
        expect(await copyMedia(["a", "b", "c"], { ask, save })).toEqual({ saved: ["a"], failed: ["b", "c"] })

        // no answer, or the file could not be written here
        expect(await copyMedia(["a", "b"], { ask: async () => null, save })).toEqual({ saved: [], failed: ["a", "b"] })
        expect(await copyMedia(["a"], { ask: async () => reply(["a"]), save: async () => [] })).toEqual({ saved: [], failed: ["a"] })
    })

    it("stops when asking again gets nothing further, and asks nothing for nothing", async () => {
        const ask = vi.fn().mockResolvedValue(reply([], ["a"]))
        expect(await copyMedia(["a"], { ask, save })).toEqual({ saved: [], failed: ["a"] })
        expect(ask).toHaveBeenCalledTimes(1)

        ask.mockClear()
        await copyMedia([], { ask, save })
        expect(ask).not.toHaveBeenCalled()
    })
})
