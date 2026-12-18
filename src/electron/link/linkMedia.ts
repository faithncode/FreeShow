import { access, mkdir, readFile, stat, writeFile } from "fs/promises"
import { dirname, join } from "path"
import { isSafeImportName, splitByBudget } from "../../common/linkMedia"
import { getDataFolderPath } from "../utils/files"

// Pictures and fonts of imported presentations, for the linked computer
// Names are places in the imports folder, see common/linkMedia

const MB = 1024 * 1024
const BUDGET = 40 * MB
// as base64 this has to stay under the message size limit of the link (100 MB)
const HARD_LIMIT = 70 * MB

const getPath = (importsPath: string, name: string) => join(importsPath, ...name.split("/"))
const exists = (path: string) =>
    access(path).then(
        () => true,
        () => false
    )

export async function checkLinkMedia({ names }: { names: string[] }, importsPath = getDataFolderPath("imports")): Promise<{ name: string; path: string; exists: boolean }[]> {
    return Promise.all(
        names.filter(isSafeImportName).map(async (name) => {
            const path = getPath(importsPath, name)
            return { name, path, exists: await exists(path) }
        })
    )
}

export async function readLinkMedia({ names, budget, hardLimit }: { names: string[]; budget?: number; hardLimit?: number }, importsPath = getDataFolderPath("imports")): Promise<{ files: { name: string; data: string }[]; rest: string[]; missing: string[]; tooBig: string[] }> {
    const missing: string[] = []
    const found: { name: string; size: number }[] = []

    for (const name of names) {
        const info = isSafeImportName(name) ? await stat(getPath(importsPath, name)).catch(() => null) : null
        if (info?.isFile()) found.push({ name, size: info.size })
        else missing.push(name)
    }

    const { take, rest, tooBig } = splitByBudget(found, budget || BUDGET, hardLimit || HARD_LIMIT)

    const files: { name: string; data: string }[] = []
    for (const { name } of take) {
        const content = await readFile(getPath(importsPath, name)).catch(() => null)
        if (content) files.push({ name, data: content.toString("base64") })
        else missing.push(name)
    }

    return { files, rest: rest.map((a) => a.name), missing, tooBig: tooBig.map((a) => a.name) }
}

// gives the names that are on this computer now, a different file with the same name is never replaced
export async function writeLinkMedia({ files }: { files: { name: string; data: string }[] }, importsPath = getDataFolderPath("imports")): Promise<string[]> {
    const written: string[] = []

    for (const { name, data } of files) {
        if (!isSafeImportName(name)) continue

        try {
            const path = getPath(importsPath, name)
            const content = Buffer.from(data, "base64")
            await mkdir(dirname(path), { recursive: true })

            if (await exists(path)) {
                if ((await readFile(path)).equals(content)) written.push(name)
                continue
            }

            await writeFile(path, content, { flag: "wx" })
            written.push(name)
        } catch (err) {
            console.error("Link: could not save the file:", name, err)
        }
    }

    return written
}
