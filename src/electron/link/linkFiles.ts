import path from "path"
import type { LinkShowFile } from "../../types/Link"
import { createFolder, doesPathExistAsync, getDataFolderPath, getDataFolderRoot, moveFileAsync, parseShow, readFileAsync, writeFileAsync } from "../utils/files"

// Reads and writes the song files for the linked computer
// A song that is replaced or deleted by the other computer is kept in this folder
const REPLACED_FOLDER = "Replaced songs"

// the names come from another computer, so they must never lead outside of the shows folder
export function getShowFilePath(name: string, showsPath = getDataFolderPath("shows")): string | null {
    if (typeof name !== "string" || !name.trim() || /[/\\\0]/.test(name)) return null
    const filePath = path.join(showsPath, name + ".show")
    return path.dirname(filePath) === path.normalize(showsPath) ? filePath : null
}

async function readShow(filePath: string): Promise<[string, any] | null> {
    if (!(await doesPathExistAsync(filePath))) return null
    const show = parseShow((await readFileAsync(filePath)) || "{}")
    return Array.isArray(show) && show[1] ? show : null
}

async function keepReplaced(filePath: string) {
    const folder = createFolder(path.join(getDataFolderRoot(), REPLACED_FOLDER))
    const time = new Date().toISOString().slice(0, 19).replace("T", " ").replaceAll(":", "-")
    const moved = await moveFileAsync(filePath, path.join(folder, `${path.basename(filePath, ".show")} (${time}).show`))
    // never overwrite a song that could not be kept
    if (!moved) throw new Error("Could not keep the replaced song")
}

export async function readLinkShows({ shows }: { shows: { id: string; name: string }[] }): Promise<LinkShowFile[]> {
    const files = await Promise.all(
        shows.map(async ({ id, name }) => {
            const filePath = getShowFilePath(name || id)
            const show = filePath ? await readShow(filePath) : null
            return show ? { id, show: show[1] } : null
        })
    )
    return files.filter((a) => a !== null) as LinkShowFile[]
}

// returns the songs that were saved
export async function writeLinkShows({ shows, keepOld }: { shows: LinkShowFile[]; keepOld?: boolean }): Promise<string[]> {
    const written: string[] = []

    // one at a time, as songs can swap names
    for (const { id, show, previousName } of shows) {
        try {
            const filePath = getShowFilePath(show?.name || id)
            if (!filePath) continue

            // a different song with the same name
            const current = await readShow(filePath)
            if (current && current[0] !== id) await keepReplaced(filePath)

            const previousPath = previousName && previousName !== show.name ? getShowFilePath(previousName) : null
            if (previousPath && (await readShow(previousPath))?.[0] === id) await moveFileAsync(previousPath, filePath)

            if (keepOld && (await readShow(filePath))) await keepReplaced(filePath)

            await writeFileAsync(filePath, JSON.stringify([id, show]), id)
            written.push(id)
        } catch (err) {
            console.error("Link: could not save song:", id, err)
        }
    }

    return written
}

export async function removeLinkShows({ shows }: { shows: { id: string; name: string }[] }) {
    for (const { id, name } of shows) {
        try {
            const filePath = getShowFilePath(name || id)
            // another song could have the same name by now
            if (filePath && (await readShow(filePath))?.[0] === id) await keepReplaced(filePath)
        } catch (err) {
            console.error("Link: could not remove song:", id, err)
        }
    }
}
