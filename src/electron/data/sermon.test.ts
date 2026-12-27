import { createHash } from "crypto"
import fs from "fs"
import os from "os"
import path from "path"
import { afterAll, describe, expect, it, vi } from "vitest"

vi.mock("../IPC/main", () => ({ sendMain: vi.fn(), sendToMain: vi.fn(), requestMain: vi.fn() }))
vi.mock("../utils/files", () => {
    const fs = require("fs")
    const path = require("path")
    return {
        createFolder: (folder: string) => (fs.mkdirSync(folder, { recursive: true }), folder),
        getExtension: (name: string) => path.extname(name).substring(1).toLowerCase(),
        getDataFolderPath: () => "",
        sanitizeFileName: (name: string) => name
    }
})

vi.mock("../output/ppt/pptToShow", () => ({ pptToShow: vi.fn(async (filePath: string) => (require("fs").readFileSync(filePath, "utf8") === "bad" ? null : { from: require("path").basename(filePath) })) }))

import { readSermonFile } from "./sermon"
import { compressToZip } from "./zip"

const root = fs.mkdtempSync(path.join(os.tmpdir(), "sermon-test-"))
const imports = path.join(root, "Sermon")
afterAll(() => fs.rmSync(root, { recursive: true, force: true }))

const contents: { [name: string]: string } = { "slides.pptx": "slides", "bg.jpg": "background", "heart.png": "heart", "title.png": "title", "font.ttf": "font" }
const kept = Object.keys(contents)
    .filter((a) => a !== "slides.pptx")
    .sort()
const info = (text: string) => ({ size: Buffer.byteLength(text), sha256: createHash("sha256").update(text).digest("hex") })

async function make(name: string, change: { files?: { [name: string]: string }; extra?: { name: string; content: string }[] } = {}) {
    const files = Object.fromEntries(Object.entries(contents).map(([key, value]) => [key, info(value)]))
    const json = { format: "freeshow-sermon", version: 1, title: "Test", presentation: "slides.pptx", files, theme: { background: "bg.jpg", subject: "heart.png", title: "title.png", font: "font.ttf" }, slides: [{ text: ["John 3:16", "For God"], animation: { type: "verse" } }] }
    const filePath = path.join(root, `${name}.sermon`)
    await compressToZip([{ name: "sermon.json", content: JSON.stringify(json) }, ...Object.entries({ ...contents, ...change.files }).map(([key, content]) => ({ name: `files/${key}`, content })), ...(change.extra || [])], filePath)
    return filePath
}

describe("readSermonFile", () => {
    it("imports a complete file", async () => {
        const result = await readSermonFile(await make("good"), imports)
        expect(result).toMatchObject({ errors: [], warnings: [] })
        expect(result.presentation.from).toMatch(/^good_\w{8}\.pptx$/)
        expect(fs.readdirSync(result.folder).sort()).toEqual(kept)
    })

    it("stops when the presentation is damaged, and leaves nothing behind", async () => {
        const before = fs.readdirSync(imports)
        const result = await readSermonFile(await make("damaged", { files: { "slides.pptx": "SLIDES" } }), imports)
        expect(result.sermon).toBeNull()
        expect(fs.readdirSync(imports)).toEqual(before)
    })

    it("keeps the presentation when the font is damaged", async () => {
        const result = await readSermonFile(await make("font", { files: { "font.ttf": "FONT" } }), imports)
        expect(result.presentation).toBeTruthy()
        expect(result.sermon?.theme).toBeUndefined()
        expect(result.warnings).toHaveLength(1)
    })

    it("ignores programs and files that try to leave the folder", async () => {
        const result = await readSermonFile(
            await make("extra", {
                extra: [
                    { name: "files/run.js", content: "x" },
                    { name: "files/sub/a.jpg", content: "x" },
                    { name: "page.html", content: "x" }
                ]
            }),
            imports
        )
        expect(result.errors).toEqual([])
        expect(fs.readdirSync(result.folder).sort()).toEqual(kept)
    })

    it("gives a clear message for a file that is cut short or is something else", async () => {
        const cut = path.join(root, "cut.sermon")
        fs.writeFileSync(cut, fs.readFileSync(await make("whole")).subarray(0, 300))
        const text = path.join(root, "text.sermon")
        fs.writeFileSync(text, "hello")
        vi.spyOn(console, "error").mockImplementation(() => {})
        for (const file of [cut, text]) {
            const result = await readSermonFile(file, imports)
            expect(result.sermon).toBeNull()
            expect(result.errors[0]).toContain("damaged")
        }
    })
})
