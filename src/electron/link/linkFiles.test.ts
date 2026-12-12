import fs from "fs"
import os from "os"
import path from "path"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const state = vi.hoisted(() => ({ root: "" }))
vi.mock("../utils/files", async () => {
    const fsp = await import("fs/promises")
    const fsSync = await import("fs")
    const p = await import("path")
    return {
        getDataFolderRoot: () => state.root,
        getDataFolderPath: () => p.join(state.root, "Shows"),
        createFolder: (folder: string) => (fsSync.mkdirSync(folder, { recursive: true }), folder),
        doesPathExistAsync: async (file: string) => fsSync.existsSync(file),
        readFileAsync: (file: string) => fsp.readFile(file, "utf8"),
        writeFileAsync: (file: string, content: string) => fsp.writeFile(file, content),
        moveFileAsync: async (from: string, to: string) => (await fsp.rename(from, to), true),
        parseShow: (json: string) => JSON.parse(json)
    }
})
import { getShowFilePath, readLinkShows, removeLinkShows, writeLinkShows } from "./linkFiles"

const shows = () => path.join(state.root, "Shows")
const replaced = () => (fs.existsSync(path.join(state.root, "Replaced songs")) ? fs.readdirSync(path.join(state.root, "Replaced songs")) : [])
const read = (name: string) => JSON.parse(fs.readFileSync(path.join(shows(), name + ".show"), "utf8"))

beforeEach(() => {
    state.root = fs.mkdtempSync(path.join(os.tmpdir(), "link-"))
    fs.mkdirSync(shows())
})
afterEach(() => fs.rmSync(state.root, { recursive: true, force: true }))

describe("linkFiles", () => {
    it("never leaves the shows folder", () => {
        expect(getShowFilePath("../../evil")).toBe(null)
        expect(getShowFilePath("a\\b")).toBe(null)
        expect(getShowFilePath("")).toBe(null)
        expect(getShowFilePath("உம்மை பாடுவேன்")).toBe(path.join(shows(), "உம்மை பாடுவேன்.show"))
    })

    it("writes and reads songs", async () => {
        expect(await writeLinkShows({ shows: [{ id: "a", show: { name: "One" } }, { id: "b", show: { name: "../x" } }] })).toEqual(["a"])
        expect(await readLinkShows({ shows: [{ id: "a", name: "One" }, { id: "c", name: "Missing" }] })).toEqual([{ id: "a", show: { name: "One" } }])
    })

    it("keeps a different song with the same name", async () => {
        await writeLinkShows({ shows: [{ id: "a", show: { name: "One", text: "mine" } }] })
        await writeLinkShows({ shows: [{ id: "b", show: { name: "One", text: "theirs" } }] })
        expect(read("One")).toEqual(["b", { name: "One", text: "theirs" }])
        expect(replaced().length).toBe(1)
    })

    it("renames without leaving the old file", async () => {
        await writeLinkShows({ shows: [{ id: "a", show: { name: "One" } }] })
        await writeLinkShows({ shows: [{ id: "a", show: { name: "Two" }, previousName: "One" }] })
        expect(fs.readdirSync(shows())).toEqual(["Two.show"])
        // only the upper/lower case changed
        await writeLinkShows({ shows: [{ id: "a", show: { name: "TWO" }, previousName: "Two" }] })
        expect(fs.readdirSync(shows())).toEqual(["TWO.show"])
    })

    it("a rename does not overwrite another song", async () => {
        await writeLinkShows({ shows: [{ id: "a", show: { name: "One" } }, { id: "b", show: { name: "Two" } }] })
        await writeLinkShows({ shows: [{ id: "a", show: { name: "Two" }, previousName: "One" }] })
        expect(read("Two")[0]).toBe("a")
        expect(replaced().length).toBe(1)
    })

    it("keeps deleted songs, and only deletes the right one", async () => {
        await writeLinkShows({ shows: [{ id: "a", show: { name: "One" } }] })
        await removeLinkShows({ shows: [{ id: "other", name: "One" }] })
        expect(fs.readdirSync(shows())).toEqual(["One.show"])
        await removeLinkShows({ shows: [{ id: "a", name: "One" }] })
        expect(fs.readdirSync(shows())).toEqual([])
        expect(replaced().length).toBe(1)
    })
})
