import { createHash } from "crypto"
import { cp, mkdir, mkdtemp, readFile, rename, rm, stat } from "fs/promises"
import os from "os"
import path from "path"
import { checkSermon, isSafeSermonName, SERMON_FOLDER, type SermonFile } from "../../common/sermonFile"
import { pptToShow } from "../output/ppt/pptToShow"
import { getDataFolderPath, sanitizeFileName } from "../utils/files"
import { decompressZipStream } from "./zip"

// presentation: the same content as when importing a PowerPoint file
export type SermonImport = { errors: string[]; warnings: string[]; sermon: SermonFile | null; folder: string; presentation: any }

// The file is unpacked and checked in a temporary folder, and only kept when the presentation is good.
export async function readSermonFile(filePath: string, importsPath = getDataFolderPath("imports", SERMON_FOLDER)): Promise<SermonImport> {
    const name = sanitizeFileName(path.basename(filePath, path.extname(filePath)))
    const failed = (message: string): SermonImport => ({ errors: [message], warnings: [], sermon: null, folder: "", presentation: null })
    const temp = await mkdtemp(path.join(os.tmpdir(), "freeshow-sermon-"))
    const filesFolder = path.join(temp, "files")

    try {
        await mkdir(filesFolder)
        const entries = await decompressZipStream(filePath, true, {
            getOutputPath: (entry) => {
                const file = entry.startsWith("files/") ? entry.slice(6) : ""
                return isSafeSermonName(file) ? path.join(filesFolder, file) : undefined
            }
        })

        const json = entries.find((a) => a.name === "sermon.json")?.content
        if (typeof json !== "string") return failed("This is not a Live Sermon file.")
        const data = JSON.parse(json)
        const check = checkSermon(data, await getGoodFiles(data?.files, filesFolder))
        if (!check.sermon) return { ...failed(""), errors: check.errors }

        // a changed file gets a new name, so a sermon that is already in use keeps its pictures
        const newName = `${name}_${createHash("sha256").update(json).digest("hex").slice(0, 8)}`

        const presentationPath = path.join(temp, `${newName}.pptx`)
        await rename(path.join(filesFolder, check.sermon.presentation), presentationPath)
        const presentation = await pptToShow(presentationPath)
        if (!presentation) return failed("The presentation in the file could not be read.")

        const folder = path.join(importsPath, newName)
        await cp(filesFolder, folder, { recursive: true })

        return { errors: [], warnings: check.warnings, sermon: check.sermon, folder, presentation }
    } catch (err) {
        console.error("Could not import Live Sermon file:", filePath, err)
        return failed("The file is damaged or not complete. Copy it again and import it once more.")
    } finally {
        await rm(temp, { recursive: true, force: true }).catch(() => {})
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
