import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "fs"
import { tmpdir } from "os"
import { join } from "path"
import { afterAll, describe, expect, it, vi } from "vitest"
import { checkLinkMedia, readLinkMedia, writeLinkMedia } from "./linkMedia"

vi.mock("../utils/files", () => ({ getDataFolderPath: () => "" }))

const base = mkdtempSync(join(tmpdir(), "link-media-"))
const imports = join(base, "Imports")
mkdirSync(join(imports, "PowerPoint", "Deck"), { recursive: true })
writeFileSync(join(imports, "PowerPoint", "Deck", "a.png"), "aaaa")
writeFileSync(join(imports, "PowerPoint", "Deck", "b.png"), "bbbb")
afterAll(() => rmSync(base, { recursive: true, force: true }))

const A = "PowerPoint/Deck/a.png"
const B = "PowerPoint/Deck/b.png"
const data = (text: string) => Buffer.from(text).toString("base64")

describe("link media files", () => {
    it("tells which files are here and leaves out unsafe names", async () => {
        const result = await checkLinkMedia({ names: [A, "PowerPoint/Deck/none.png", "../x"] }, imports)

        expect(result).toEqual([
            { name: A, path: join(imports, "PowerPoint", "Deck", "a.png"), exists: true },
            { name: "PowerPoint/Deck/none.png", path: join(imports, "PowerPoint", "Deck", "none.png"), exists: false }
        ])
    })

    it("reads files, keeps what does not fit for the next time and names the ones it can not send", async () => {
        const result = await readLinkMedia({ names: [A, B, "PowerPoint/Deck/none.png", "../x"], budget: 5 }, imports)
        expect(result.files).toEqual([{ name: A, data: data("aaaa") }])
        expect(result.rest).toEqual([B])
        expect(result.missing.sort()).toEqual(["../x", "PowerPoint/Deck/none.png"])
        expect((await readLinkMedia({ names: [A], hardLimit: 4 } as any, imports)).tooBig).toEqual([A])
    })

    it("writes files without replacing a different one, and never outside the folder", async () => {
        const names = await writeLinkMedia({ files: [
            { name: "PowerPoint/New/c.png", data: data("cccc") },
            { name: A, data: data("other") },
            { name: B, data: data("bbbb") },
            { name: "PowerPoint/../../evil.txt", data: data("x") }
        ] }, imports)

        expect(names).toEqual(["PowerPoint/New/c.png", B])
        expect(readFileSync(join(imports, "PowerPoint", "New", "c.png"), "utf8")).toBe("cccc")
        expect(readFileSync(join(imports, "PowerPoint", "Deck", "a.png"), "utf8")).toBe("aaaa")
        expect(existsSync(join(base, "evil.txt"))).toBe(false)
    })
})
