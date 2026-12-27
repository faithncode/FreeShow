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

vi.mock("../output/ppt/pptToShow", () => ({ pptToShow: vi.fn(async (filePath: string) => (!require("fs").existsSync(filePath) ? null : { from: require("path").basename(filePath) })) }))

import { openSermonSource, readSermonFile, saveSermonFile } from "./sermon"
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

describe("saveSermonFile", () => {
    const sources = path.join(root, "sources")
    fs.mkdirSync(sources)
    const source = (name: string, content: string) => (fs.writeFileSync(path.join(sources, name), content), path.join(sources, name))
    const get = () => ({
        folder: sources,
        name: "Caleb's Heart: இருதயம் 2026-12-27",
        sermon: { title: "Caleb's Heart", presentation: "slides.pptx", theme: { background: "bg.jpg", font: "font.ttf" }, slides: [{ text: ["John 3:16", "For God"], animation: { type: "verse" } }] } as any,
        files: [
            { name: "slides.pptx", path: source("My PPT.pptx", "slides") },
            { name: "bg.jpg", path: source("bg.jpg", "background") },
            { name: "font.ttf", data: Buffer.from("font").toString("base64") }
        ]
    })

    it("saves a file that is imported without warnings", async () => {
        const saved = await saveSermonFile(get())
        expect(path.basename(saved.path!)).toBe("Caleb's Heart இருதயம் 2026-12-27.sermon")
        const result = await readSermonFile(saved.path!, imports)
        expect(result).toMatchObject({ errors: [], warnings: [] })
        expect(result.sermon?.slides[0].animation).toEqual({ type: "verse" })
    })

    it("never saves over a file", async () => {
        const first = fs.readFileSync((await saveSermonFile(get())).path!)
        const third = await saveSermonFile(get())
        expect(path.basename(third.path!)).toBe("Caleb's Heart இருதயம் 2026-12-27 v3.sermon")
        expect(fs.readFileSync(path.join(sources, "Caleb's Heart இருதயம் 2026-12-27 v2.sermon")).equals(first)).toBe(true)
    })

    it("leaves nothing when a file is missing", async () => {
        const data = get()
        data.name = "Missing"
        data.files[1].path = path.join(sources, "gone.jpg")
        vi.spyOn(console, "error").mockImplementation(() => {})
        const saved = await saveSermonFile(data)
        expect(saved.error).toContain("could not be read")
        expect(fs.readdirSync(sources).some((a) => a.startsWith("Missing"))).toBe(false)
    })

    it("tells which animations will be off", async () => {
        const data = get()
        data.name = "Warn"
        data.sermon.slides.push({ text: ["a", "b"], animation: { type: "html", file: "gone.html" } })
        const saved = await saveSermonFile(data)
        expect(saved.path).toBeTruthy()
        expect(saved.warnings).toHaveLength(1)
        expect(saved.warnings![0]).toContain("Slide 2")
    })

    it("does not pack a presentation that was changed after it was added", async () => {
        const hash = createHash("sha256").update("slides").digest("hex")
        expect((await saveSermonFile({ ...get(), name: "Hash", hash })).path).toBeTruthy()
        expect((await saveSermonFile({ ...get(), name: "Old", hash: "other" })).error).toContain("Add it again")
        expect(fs.readdirSync(sources).some((a) => a.startsWith("Old"))).toBe(false)
    })

    it("leaves out a camera picture that is gone", async () => {
        const data: any = get()
        data.name = "Camera"
        data.sermon.theme.cameras = { "1": "cam.jpg" }
        data.files.push({ name: "cam.jpg", path: path.join(sources, "gone.jpg"), optional: true })
        const saved = await saveSermonFile(data)
        expect(saved.warnings![0]).toContain("gone.jpg")
        expect((await readSermonFile(saved.path!, imports)).warnings).toEqual([])
    })

    it("does not save what cannot be imported", async () => {
        const data = get()
        data.name = "Bad"
        data.sermon.slides = []
        expect((await saveSermonFile(data)).error).toBeTruthy()
        expect(fs.readdirSync(sources).some((a) => a.startsWith("Bad"))).toBe(false)
    })
})

describe("openSermonSource", () => {
    it("opens a presentation", async () => {
        const file = path.join(root, "Deck.pptx")
        fs.writeFileSync(file, "slides")
        expect(await openSermonSource(file, imports)).toMatchObject({ name: "Deck", path: file, presentation: { from: "Deck.pptx" } })
    })

    it("opens a saved file with its presentation and its choices", async () => {
        const result = await openSermonSource(await make("again"), imports)
        expect(result.sermon?.slides).toHaveLength(1)
        expect(fs.readFileSync(result.path!, "utf8")).toBe("slides")
        expect(fs.readFileSync(path.join(result.folder!, "bg.jpg"), "utf8")).toBe("background")
    })

    it("says when it cannot be opened", async () => {
        expect((await openSermonSource(path.join(root, "nothing.pptx"), imports)).error).toBeTruthy()
        expect((await openSermonSource(path.join(root, "text.sermon"), imports)).error).toBeTruthy()
    })
})
