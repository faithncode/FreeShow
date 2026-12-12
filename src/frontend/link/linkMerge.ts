// What to send and what to receive when two computers are linked (pure logic, no app imports, so it can be tested)

export type ShowStamp = { name: string; modified: number }
export type Stamps = { [id: string]: ShowStamp }
export type Deleted = { [id: string]: number }

export type ShowsPlan = {
    pull: string[]
    push: string[]
    // deleted on the other computer
    deleteLocal: string[]
    // deleted on this computer
    deleteRemote: string[]
}

// newest change wins, and nothing is removed unless it was deleted on one of the computers after its last change
export function planShows(local: Stamps, remote: Stamps, deletedLocal: Deleted = {}, deletedRemote: Deleted = {}): ShowsPlan {
    const plan: ShowsPlan = { pull: [], push: [], deleteLocal: [], deleteRemote: [] }

    new Set([...Object.keys(local), ...Object.keys(remote)]).forEach((id) => {
        const here = local[id]
        const there = remote[id]

        if (here && there) {
            if (there.modified > here.modified) plan.pull.push(id)
            else if (here.modified > there.modified) plan.push.push(id)
        } else if (there) {
            if ((deletedLocal[id] || 0) > there.modified) plan.deleteRemote.push(id)
            else plan.pull.push(id)
        } else {
            if ((deletedRemote[id] || 0) > here.modified) plan.deleteLocal.push(id)
            else plan.push.push(id)
        }
    })

    return plan
}

type Item = { modified?: number; created?: number; deleted?: boolean }
type Items = { [id: string]: Item }
const getTime = (item: Item) => item.modified || item.created || 0

// projects and folders are small, so the whole object is compared and sent
export function planItems(local: Items, remote: Items, deletedLocal: Deleted = {}, deletedRemote: Deleted = {}): ShowsPlan {
    const toStamps = (items: Items) => Object.fromEntries(Object.entries(items).map(([id, item]) => [id, { name: "", modified: getTime(item) }]))
    return planShows(toStamps(local), toStamps(remote), deletedLocal, deletedRemote)
}

// values that only matter on one computer
const LOCAL_PROJECT_KEYS = ["used", "sourcePath"]
export function projectToString(project: any): string {
    return JSON.stringify(stripLocal(project, true))
}
export function stripLocal(project: any, ignoreModified = false): any {
    if (!project) return project

    const stripped = { ...project }
    LOCAL_PROJECT_KEYS.forEach((key) => delete stripped[key])
    if (ignoreModified) delete stripped.modified
    // "Mark as played" is reset on every startup
    if (Array.isArray(stripped.shows)) stripped.shows = stripped.shows.map(({ played: _played, ...item }: any) => item)
    return stripped
}

// songs imported on both computers have different ids, but are the same song if the lyrics are the same
export function getLyrics(show: any): string {
    const slides = show?.slides || {}
    const layout = show?.layouts?.[show?.settings?.activeLayout] || Object.values(show?.layouts || {})[0]
    const order: string[] = (layout as any)?.slides?.flatMap((ref: any) => [ref.id, ...(slides[ref.id]?.children || [])]) || Object.keys(slides)

    return order
        .flatMap((id) => slides[id]?.items || [])
        .flatMap((item: any) => item?.lines || [])
        .map((line: any) => (line?.text || []).map((a: any) => a?.value || "").join(""))
        .join(" ")
        .normalize("NFC")
        .toLowerCase()
        .replace(/\s+/g, " ")
        .trim()
}
export function isSameSong(a: any, b: any): boolean {
    return getLyrics(a) === getLyrics(b)
}

// never trust a file name from the network
export function isSafeId(id: unknown): id is string {
    return typeof id === "string" && id.length > 0 && id.length < 100 && !["__proto__", "constructor", "prototype"].includes(id)
}

// LIVE SLIDE

// only what decides which slide is shown, so a slide received from the other computer is not sent back
export function getSlideKey(slide: any): string {
    if (!slide?.id) return ""
    if (slide.id === "temp") return JSON.stringify(["temp", slide.tempItems])
    return JSON.stringify([slide.id, slide.layout || "", slide.index ?? -1, slide.line || 0, slide.revealCount || 0])
}

// both computers count every slide change. When both change at the same time the host decides,
// otherwise they would swap slides with each other
export function isNewerLive(currentCount: number, incomingCount: number, isHost: boolean): boolean {
    return incomingCount > currentCount || (incomingCount === currentCount && !isHost)
}
