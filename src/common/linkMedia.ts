// Pictures and fonts of imported presentations are copied between linked computers.
// A file is named by its place in the imports folder, which is the same on both ("PowerPoint/Deck/image1.png"),
// while the full path differs (Windows and Mac). No file access here.

export const IMPORT_FOLDERS = ["PowerPoint", "PDF", "Sermon"]

export function getImportMediaName(mediaPath: unknown): string | null {
    if (typeof mediaPath !== "string" || mediaPath.startsWith("data:")) return null

    const parts = mediaPath.split(/[/\\]/)
    const start = parts.lastIndexOf("Imports") + 1
    if (!start) return null

    const name = parts.slice(start).join("/")
    return isSafeImportName(name) ? name : null
}

export function isSafeImportName(name: unknown): name is string {
    if (typeof name !== "string" || name.includes("\\") || name.includes("\0")) return false

    const parts = name.split("/")
    return parts.length >= 3 && IMPORT_FOLDERS.includes(parts[0]) && parts.every((part) => part && part !== "." && part !== "..")
}

// every place in a presentation that holds a file path: media, pictures on the slides and embedded fonts
function getPathFields(show: any): { object: any; key: "path" | "src" }[] {
    const items = Object.values<any>(show?.slides || {}).flatMap((slide) => slide?.items || [])

    return [
        ...Object.values<any>(show?.media || {}).map((object) => ({ object, key: "path" as const })),
        ...Object.values<any>(show?.sermon?.files || {}).map((object) => ({ object, key: "path" as const })),
        ...items.map((object: any) => ({ object, key: "src" as const })),
        ...(show?.settings?.customFonts || []).map((object: any) => ({ object, key: "path" as const }))
    ].filter(({ object }) => object)
}

export function getShowImportNames(show: any): string[] {
    const names = getPathFields(show).map(({ object, key }) => getImportMediaName(object[key]))
    return [...new Set(names.filter((name): name is string => !!name))]
}

// changes the paths in the given show, true if any of them was different
export function setShowImportPaths(show: any, paths: Map<string, string>): boolean {
    let changed = false

    getPathFields(show).forEach(({ object, key }) => {
        const name = getImportMediaName(object[key])
        const path = name ? paths.get(name) : undefined
        if (!path || object[key] === path) return

        object[key] = path
        changed = true
    })

    return changed
}

export function splitByBudget<T extends { name: string; size: number }>(files: T[], budget: number, hardLimit: number): { take: T[]; rest: T[]; tooBig: T[] } {
    const take: T[] = []
    const rest: T[] = []
    const tooBig: T[] = []
    let used = 0

    files.forEach((file) => {
        if (file.size >= hardLimit) return tooBig.push(file)
        // the first one is always taken, so asking again gets further
        if (take.length && used + file.size > budget) return rest.push(file)

        used += file.size
        return take.push(file)
    })

    return { take, rest, tooBig }
}
