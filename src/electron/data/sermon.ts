import { createHash } from "crypto"
import { cp, mkdir, mkdtemp, readFile, rename, rm, stat } from "fs/promises"
import os from "os"
import path from "path"
import { checkSermon, isSafeSermonName, SERMON_EXTENSION, SERMON_FOLDER, SERMON_FORMAT, SERMON_VERSION, type SermonFile, type SermonSave, type SermonSourceFile } from "../../common/sermonFile"
import { pptToShow } from "../output/ppt/pptToShow"
import { getDataFolderPath, sanitizeFileName } from "../utils/files"
import { compressToZip, decompressZipStream } from "./zip"

// presentation: the same content as when importing a PowerPoint file
export type SermonImport = { errors: string[]; warnings: string[]; sermon: SermonFile | null; folder: string; presentation: any }

const getHash = (content: Buffer | string) => createHash("sha256").update(content).digest("hex")

type Unpacked = { errors: string[]; warnings: string[]; sermon: SermonFile | null; newName: string }

const DAMAGED = "The file is damaged or not complete. Copy it again and import it once more."

// The file is unpacked and checked in a temporary folder, and only kept when the presentation is good.
export async function readSermonFile(filePath: string, importsPath = getDataFolderPath("imports", SERMON_FOLDER)): Promise<SermonImport> {
    const failed = (...errors: string[]): SermonImport => ({ errors, warnings: [], sermon: null, folder: "", presentation: null })

    return withTempFolder(filePath, failed(DAMAGED), async (temp) => {
        const filesFolder = path.join(temp, "files")
        const { errors, warnings, sermon, newName } = await unpack(filePath, filesFolder)
        if (!sermon) return failed(...errors)

        const presentationPath = path.join(temp, `${newName}.pptx`)
        await rename(path.join(filesFolder, sermon.presentation), presentationPath)
        const presentation = await pptToShow(presentationPath)
        if (!presentation) return failed("The presentation in the file could not be read.")

        const folder = path.join(importsPath, newName)
        await cp(filesFolder, folder, { recursive: true })

        return { errors: [], warnings, sermon, folder, presentation }
    })
}

// To make a file: a presentation, or a file that was made before
export async function openSermonSource(filePath: string, importsPath = getDataFolderPath("imports", SERMON_FOLDER)): Promise<SermonSourceFile> {
    const name = path.basename(filePath, path.extname(filePath))
    const failed = (error: string): SermonSourceFile => ({ name, error })

    if (path.extname(filePath).toLowerCase() !== `.${SERMON_EXTENSION}`) {
        // a changed presentation with the same name does not replace the pictures of the one before
        const hash = getHash(await readFile(filePath).catch(() => ""))
        const presentation = await pptToShow(filePath, `${sanitizeFileName(name)}_${hash.slice(0, 8)}`).catch(() => null)
        return presentation ? { name, path: filePath, hash, presentation } : failed("The presentation could not be read.")
    }

    return withTempFolder(filePath, failed(DAMAGED), async (temp) => {
        const filesFolder = path.join(temp, "files")
        const { errors, warnings, sermon, newName } = await unpack(filePath, filesFolder)
        if (!sermon) return failed(errors.join(" "))

        // the presentation is kept as well, to put it in the new file
        const folder = path.join(importsPath, `${newName}_edit`)
        await cp(filesFolder, folder, { recursive: true })
        const presentationPath = path.join(folder, sermon.presentation)
        const presentation = await pptToShow(presentationPath)
        return presentation ? { name, path: presentationPath, hash: getHash(await readFile(presentationPath)), warnings, presentation, sermon, folder } : failed("The presentation in the file could not be read.")
    })
}

async function withTempFolder<T>(filePath: string, failed: T, action: (temp: string) => Promise<T>): Promise<T> {
    const temp = await mkdtemp(path.join(os.tmpdir(), "freeshow-sermon-"))
    try {
        return await action(temp)
    } catch (err) {
        console.error("Could not open Live Sermon file:", filePath, err)
        return failed
    } finally {
        await rm(temp, { recursive: true, force: true }).catch(() => {})
    }
}

async function unpack(filePath: string, filesFolder: string): Promise<Unpacked> {
    await mkdir(filesFolder)
    const entries = await decompressZipStream(filePath, true, {
        getOutputPath: (entry) => {
            const file = entry.startsWith("files/") ? entry.slice(6) : ""
            return isSafeSermonName(file) ? path.join(filesFolder, file) : undefined
        }
    })

    const json = entries.find((a) => a.name === "sermon.json")?.content
    if (typeof json !== "string") return { errors: ["This is not a Live Sermon file."], warnings: [], sermon: null, newName: "" }
    const data = JSON.parse(json)
    const { errors, warnings, sermon } = checkSermon(data, await getGoodFiles(data?.files, filesFolder))

    // a changed file gets a new name, so a sermon that is already in use keeps its pictures
    const name = sanitizeFileName(path.basename(filePath, path.extname(filePath)))
    return { errors, warnings, sermon, newName: `${name}_${createHash("sha256").update(json).digest("hex").slice(0, 8)}` }
}

export async function saveSermonFile({ folder, name, sermon, files, hash }: SermonSave): Promise<{ path?: string; error?: string; warnings?: string[] }> {
    const entries: { name: string; content: Buffer }[] = []
    const info: SermonFile["files"] = {}
    const warnings: string[] = []

    for (const file of files) {
        try {
            const content = file.path ? await readFile(file.path) : Buffer.from(file.data || "", "base64")
            if (!content.length) throw new Error("The file is empty")
            if (hash && file.name === sermon.presentation && getHash(content) !== hash) return { error: "The presentation was changed after it was added. Add it again, and your choices stay." }
            entries.push({ name: `files/${file.name}`, content })
            info[file.name] = { size: content.length, sha256: createHash("sha256").update(content).digest("hex") }
        } catch (err) {
            console.error("Could not add to Live Sermon file:", file.name, err)
            // only for the previews
            if (file.optional) {
                warnings.push(`This picture was left out, as it could not be read: ${path.basename(file.path || file.name)}`)
                continue
            }
            return { error: `This file could not be read: ${file.path || file.name}` }
        }
    }

    // the same check as when it is imported
    const data: SermonFile = { ...sermon, format: SERMON_FORMAT, version: sermon.slides.some((a) => a.animation?.type === "html") ? SERMON_VERSION : 1, files: info }
    if (data.theme?.cameras) data.theme = { ...data.theme, cameras: Object.fromEntries(Object.entries(data.theme.cameras).filter(([, file]) => info[file])) }
    const check = checkSermon(data, new Set(Object.keys(info)))
    if (check.errors.length) return { error: check.errors.join(" ") }
    warnings.push(...check.warnings)

    const safeName =
        name
            .replace(/[/\\\0:*?"<>|]/g, "")
            .replace(/\s+/g, " ")
            .trim() || "Sermon"
    let filePath = ""
    for (let version = 1; !filePath; version++) {
        const next = path.join(folder, `${safeName}${version > 1 ? ` v${version}` : ""}.${SERMON_EXTENSION}`)
        if (!(await stat(next).catch(() => null))) filePath = next
    }

    try {
        await compressToZip([{ name: "sermon.json", content: JSON.stringify(data) }, ...entries], filePath)
        return { path: filePath, warnings }
    } catch (err) {
        console.error("Could not save Live Sermon file:", err)
        return { error: "The file could not be saved in this folder." }
    }
}

async function getGoodFiles(files: any, folder: string): Promise<Set<string>> {
    const good = new Set<string>()

    for (const [name, info] of Object.entries<any>(files && typeof files === "object" ? files : {})) {
        if (!isSafeSermonName(name)) continue
        const filePath = path.join(folder, name)
        const size = (await stat(filePath).catch(() => null))?.size
        if (!size || size !== info?.size) continue
        if (
            createHash("sha256")
                .update(await readFile(filePath))
                .digest("hex") === info?.sha256
        )
            good.add(name)
    }

    return good
}
