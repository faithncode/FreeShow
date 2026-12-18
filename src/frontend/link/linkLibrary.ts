import { get } from "svelte/store"
import type { LinkShowFile } from "../../types/Link"
import { Main } from "../../types/IPC/Main"
import type { Show, TrimmedShow } from "../../types/Show"
import { clone } from "../components/helpers/array"
import { checkName, formatToFileName } from "../components/helpers/show"
import { saveTextCache, setShow } from "../components/helpers/setShow"
import { requestMain, sendMain } from "../IPC/main"
import { activeProject, activeShow, categories, deletedShows, folders, notFound, outputs, projects, saved, shows, showsCache, special, templates } from "../stores"
import { prepareShowMedia, queueMediaCopy } from "./linkMedia"
import { type Deleted, isSafeId, isSameSong, planItems, planShows, projectToString, type Stamps, stripLocal } from "./linkMerge"
import { newToast } from "../utils/common"
import { translateText } from "../utils/language"
import { addLinkNews, linkProgress, linkStatus } from "./linkStore"

// Keeps songs, projects and project folders the same on both computers.
// When connecting everything is compared once (by the client), after that only changes are sent.

type SongEntry = LinkShowFile & { category?: any; template?: any }
type Request = <T = any>(type: string, data?: any, timeout?: number) => Promise<T>
type Send = (type: string, data?: any) => void
type DeletedItems = { shows: Deleted; projects: Deleted; folders: Deleted }
type Manifest = { name: string; time: number; shows: Stamps; deleted: DeletedItems; projects: any; folders: any }

const BATCH_SIZE = 25
const CHANGE_DELAY = 500
// opening a song can clean it up and mark it as changed: without this both computers could keep sending it back and forth
const SETTLE_TIME = 1500
const KEEP_DELETED = 1000 * 60 * 60 * 24 * 90
// a restored backup or reloaded file should never look like someone deleted the projects
const MAX_REMOVED_AT_ONCE = 10

let send: Send | null = null
let isHost = false

// last known state, anything that differs was changed on this computer
const knownShows = new Map<string, string>()
const knownProjects = new Map<string, string>()
const knownFolders = new Map<string, string>()
const receivedAt = new Map<string, number>()
const changedShows = new Set<string>()
const changedProjects = new Set<string>()
const changedFolders = new Set<string>()

const isSettling = (id: string) => Date.now() - (receivedAt.get(id) || 0) < SETTLE_TIME + CHANGE_DELAY
const showTime = (show: TrimmedShow | Show) => show.timestamps?.modified || show.timestamps?.created || 0
const showToString = (show: TrimmedShow) => JSON.stringify([showTime(show), show.name, show.category || ""])
const isLive = (id: string) => Object.values(get(outputs)).some((output) => output.out?.slide?.id === id)

// DELETED

function getDeleted(): DeletedItems {
    const deleted = get(special).link?.deleted || {}
    return { shows: deleted.shows || {}, projects: deleted.projects || {}, folders: deleted.folders || {} }
}
function updateDeleted(type: keyof DeletedItems, add: string[], remove: string[] = []) {
    const deleted = getDeleted()
    remove = remove.filter((id) => deleted[type][id])
    if (!add.length && !remove.length) return

    const items = Object.fromEntries(Object.entries(deleted[type]).filter(([id, time]) => !remove.includes(id) && Date.now() - time < KEEP_DELETED))
    add.forEach((id) => (items[id] = Date.now()))
    special.update((a) => ({ ...a, link: { ...a.link, deleted: { ...deleted, [type]: items } } }))
}

// songs from a computer that does not share stay here, unless they are used in a project
function isBorrowed(id: string) {
    if (!get(special).link?.borrowed?.[id]) return false
    return !Object.values(get(projects)).some((project) => project?.shows?.some((item) => item.id === id))
}
const getBorrowed = (): { [id: string]: string } => get(special).link?.borrowed || {}
const setBorrowed = (borrowed: { [id: string]: string }) => special.update((a) => ({ ...a, link: { ...a.link, borrowed } }))
function addBorrowed(ids: string[]) {
    if (ids.length) setBorrowed({ ...getBorrowed(), ...Object.fromEntries(ids.map((id) => [id, get(linkStatus).peer?.id || "unknown"])) })
}
function removeBorrowed(ids: string[]) {
    const borrowed = getBorrowed()
    if (ids.some((id) => borrowed[id])) setBorrowed(Object.fromEntries(Object.entries(borrowed).filter(([id]) => !ids.includes(id))))
}

// CHANGES ON THIS COMPUTER

let listening = false
export function listenForChanges() {
    if (listening) return
    listening = true

    Object.entries(get(shows)).forEach(([id, show]) => knownShows.set(id, showToString(show)))
    Object.entries(get(projects)).forEach(([id, project]) => knownProjects.set(id, projectToString(project)))
    Object.entries(get(folders)).forEach(([id, folder]) => knownFolders.set(id, projectToString(folder)))

    shows.subscribe(debounce(checkShows))
    projects.subscribe(debounce(() => checkItems("projects")))
    folders.subscribe(debounce(() => checkItems("folders")))
    deletedShows.subscribe((list) => {
        const listed = list.map((a) => a.id)
        if (!listed.length) return

        // the songs are still in the list at this moment, and this list is emptied when saving
        setTimeout(() => {
            const ids = listed.filter((id) => knownShows.has(id) && !get(shows)[id])
            if (!ids.length) return

            ids.forEach((id) => knownShows.delete(id))
            const own = ids.filter((id) => !isBorrowed(id))
            if (!own.length) return
            updateDeleted("shows", own)
            send?.("DELETE_SHOWS", { ids: own })
        })
    })
}

function debounce(callback: () => void) {
    let timeout: NodeJS.Timeout | null = null
    return () => {
        if (timeout) clearTimeout(timeout)
        timeout = setTimeout(callback, CHANGE_DELAY)
    }
}

// finds changes that are not noticed yet, so something just deleted is not brought back
function checkNow() {
    checkShows()
    checkItems("folders")
    checkItems("projects")
}

function checkShows() {
    const changed: string[] = []
    Object.entries(get(shows)).forEach(([id, show]) => {
        const value = showToString(show)
        if (knownShows.get(id) === value) return

        knownShows.set(id, value)
        if (!isSettling(id) && !isBorrowed(id)) changed.push(id)
    })

    // restored by undo
    updateDeleted("shows", [], changed)
    changed.forEach((id) => changedShows.add(id))
    sendChanges()
}

function checkItems(type: "projects" | "folders") {
    const known = type === "projects" ? knownProjects : knownFolders
    const changedItems = type === "projects" ? changedProjects : changedFolders
    const items: any = get(type === "projects" ? projects : folders)

    const changed: string[] = []
    Object.entries(items).forEach(([id, item]: any) => {
        const value = projectToString(item)
        if (known.get(id) === value) return

        known.set(id, value)
        changed.push(id)
        // not everything in the app updates this
        if (Date.now() - (item.modified || 0) > 2000) item.modified = Date.now()
    })

    const removed = [...known.keys()].filter((id) => !items[id])
    removed.forEach((id) => known.delete(id))
    if (removed.length && removed.length <= MAX_REMOVED_AT_ONCE) {
        updateDeleted(type, removed)
        send?.("DELETE_PROJECTS", { [type]: removed })
    }

    updateDeleted(type, [], changed)
    changed.forEach((id) => changedItems.add(id))
    sendChanges()
}

async function sendChanges() {
    if (!send) return

    const showIds = [...changedShows]
    changedShows.clear()
    // songs first, so the projects have something to open
    for (const ids of toBatches(showIds)) send?.("PUT_SHOWS", { shows: await readShows(ids) })

    if (!changedProjects.size && !changedFolders.size) return
    const data = { projects: pickItems(get(projects), [...changedProjects]), folders: pickItems(get(folders), [...changedFolders]) }
    changedProjects.clear()
    changedFolders.clear()
    send?.("PUT_PROJECTS", data)
}

const pickItems = (items: any, ids: string[]) => Object.fromEntries(ids.filter((id) => items[id]).map((id) => [id, stripLocal(items[id])]))

function toBatches(ids: string[]) {
    const batches: string[][] = []
    for (let i = 0; i < ids.length; i += BATCH_SIZE) batches.push(ids.slice(i, i + BATCH_SIZE))
    return batches
}

// SONGS

async function readShows(ids: string[]): Promise<SongEntry[]> {
    ids = ids.filter((id) => get(shows)[id])
    const cache = get(showsCache)
    const notLoaded = ids.filter((id) => !cache[id]).map((id) => ({ id, name: get(shows)[id].name }))
    const files = notLoaded.length ? (await requestMain(Main.LINK_READ_SHOWS, { shows: notLoaded }, undefined, 60000)) || [] : []

    const entries: SongEntry[] = [...ids.filter((id) => cache[id]).map((id) => ({ id, show: clone(cache[id]) })), ...files]
    return entries.map((entry) => {
        // the list is what the app uses when they differ
        const listed = get(shows)[entry.id]
        if (listed) entry.show = { ...entry.show, name: listed.name, category: listed.category, timestamps: listed.timestamps || entry.show.timestamps }

        const category = entry.show.category
        const template = entry.show.settings?.template
        if (category && get(categories)[category]) entry.category = { id: category, data: get(categories)[category] }
        if (template && get(templates)[template]) entry.template = { id: template, data: get(templates)[template] }
        return entry
    })
}

function trimShow(show: Show): TrimmedShow {
    return {
        name: show.name,
        category: show.category || null,
        timestamps: show.timestamps || { created: 0, modified: null, used: null },
        quickAccess: show.quickAccess || {},
        ...(show.origin ? { origin: show.origin } : {}),
        ...(show.private ? { private: true } : {}),
        ...(show.locked ? { locked: true } : {})
    }
}

// "keepOld" is used when everything is compared, as both computers could have been edited
// "quiet" is used the first time, when everything is new
// "borrowed" is used for songs of a computer that does not share, these are not sent to others
export async function receiveShows(entries: SongEntry[], keepOld = false, quiet = false, borrowed = false) {
    const valid = (Array.isArray(entries) ? entries : []).filter((a) => isSafeId(a?.id) && a.show && typeof a.show === "object" && a.show.slides && a.show.layouts)
    const sendBack: string[] = []
    const files: LinkShowFile[] = []
    const missingFiles: { [id: string]: string[] } = {}

    for (const entry of valid) {
        const { id, show } = entry
        show.name = formatToFileName(show.name || "") || id

        const sameName = Object.entries(get(shows)).find(([otherId, a]) => otherId !== id && a.name?.toLowerCase() === show.name.toLowerCase())
        if (sameName && borrowed) {
            show.name = checkName(`${show.name} (${get(linkStatus).peer?.name || "FreeShow"})`, id)
        } else if (sameName) {
            // the host keeps its song, and the client sorts it out when it gets that
            if (isHost) {
                sendBack.push(sameName[0])
                continue
            }
            await solveSameName(sameName[0], id, show)
        }

        // songs only point to these, so missing ones are added but existing ones are never changed
        addMissing(categories, entry.category)
        addMissing(templates, entry.template)

        // imported presentations point at pictures in a folder of the other computer
        missingFiles[id] = (await prepareShowMedia(show)).missing

        const previousName = get(shows)[id]?.name
        files.push({ id, show, ...(previousName && previousName !== show.name ? { previousName } : {}) })
    }

    // saved right away, so nothing is lost if the app is not closed properly
    const written = files.length ? (await requestMain(Main.LINK_WRITE_SHOWS, { shows: files, keepOld }, undefined, 120000)) || [] : []
    const received = files.filter((a) => written.includes(a.id))

    const added = received.filter(({ id }) => !get(shows)[id])
    if (!quiet) tellAboutShows(received, added)

    const trimmed: { [id: string]: TrimmedShow } = {}
    for (const { id, show } of received) {
        trimmed[id] = trimShow(show)
        knownShows.set(id, showToString(trimmed[id]))
        receivedAt.set(id, Date.now())
        changedShows.delete(id)

        if (get(showsCache)[id]) await setShow(id, show)
        else saveTextCache(id, show)
    }
    if (received.length) {
        if (borrowed) addBorrowed(added.map((a) => a.id))
        else removeBorrowed(received.map((a) => a.id))
        shows.update((a) => ({ ...a, ...trimmed }))
        notFound.update((a) => ({ ...a, show: a.show.filter((id) => !trimmed[id]) }))
        updateDeleted("shows", [], Object.keys(trimmed))
        saved.set(false)
        received.forEach(({ id }) => queueMediaCopy(missingFiles[id] || [], id))
    }

    if (sendBack.length) send?.("PUT_SHOWS", { shows: await readShows(sendBack) })
    return received.map((a) => a.id)
}

function tellAboutShows(received: LinkShowFile[], added: LinkShowFile[]) {
    addLinkNews(received.map((a) => ({ id: a.id, name: a.show.name, type: added.includes(a) ? ("added" as const) : ("changed" as const) })))
    if (added.length) tell("link.news_added", added.map((a) => a.show.name))
}

// the one at this computer could be in another room, and can't be told in person
function tell(text: string, names: string[], project = "") {
    const list = names.slice(0, 3).join(", ") + (names.length > 3 ? ` +${names.length - 3}` : "")
    newToast(translateText(text, null, [get(linkStatus).peer?.name || "", list, project]))
}

function addMissing(store: any, item: any) {
    if (!isSafeId(item?.id) || !item.data || get(store as typeof categories)[item.id]) return
    store.update((a: any) => ({ ...a, [item.id]: item.data }))
}

// the same song was imported on both computers: use the one from the host
// a different song with the same name: keep both
async function solveSameName(localId: string, hostId: string, hostShow: Show) {
    const local = (await readShows([localId]))[0]
    if (!local) return

    if (isSameSong(local.show, hostShow) && !isLive(localId)) {
        projects.update((a) => {
            Object.values(a).forEach((project) => {
                if (!project?.shows?.some((item) => item.id === localId)) return
                project.shows = project.shows.map((item) => {
                    if (item.id !== localId) return item
                    const { layout: _layout, layoutInfo: _layoutInfo, ...newItem } = item
                    return { ...newItem, id: hostId }
                })
                project.modified = Date.now()
            })
            return a
        })
        removeShows([localId])
        if (get(activeShow)?.id === localId) activeShow.set({ ...get(activeShow)!, id: hostId })
        return
    }

    const name = checkName(`${local.show.name} (2)`, localId)
    const show = { ...local.show, name, timestamps: { ...local.show.timestamps, modified: Date.now() } }
    await requestMain(Main.LINK_WRITE_SHOWS, { shows: [{ id: localId, show, previousName: local.show.name }] })
    if (get(showsCache)[localId]) await setShow(localId, show)
    // found as a change, and sent to the host
    shows.update((a) => ({ ...a, [localId]: trimShow(show) }))
}

function removeShows(ids: string[]) {
    const removed = ids.filter((id) => get(shows)[id]).map((id) => ({ id, name: get(shows)[id].name }))
    if (!removed.length) return

    ids.forEach((id) => {
        knownShows.delete(id)
        changedShows.delete(id)
    })
    showsCache.update((a) => {
        ids.forEach((id) => delete a[id])
        return a
    })
    shows.update((a) => {
        ids.forEach((id) => delete a[id])
        return a
    })
    // moved to the "Replaced songs" folder
    sendMain(Main.LINK_REMOVE_SHOWS, { shows: removed })
    saved.set(false)
}

export function receiveDeletedShows(ids: string[]) {
    // a song is never removed while it is on the screen, it's removed the next time the computers connect
    const remove = (Array.isArray(ids) ? ids : []).filter((id) => isSafeId(id) && get(shows)[id] && !isLive(id))
    if (remove.includes(get(activeShow)?.id || "")) activeShow.set(null)
    addLinkNews(remove.map((id) => ({ id, name: get(shows)[id].name, type: "removed" as const })))
    removeShows(remove)
    updateDeleted("shows", remove)
}

// PROJECTS

export function receiveProjects(data: { projects?: any; folders?: any }, quiet = false) {
    if (!quiet) tellAboutProjects(data?.projects)

    // folders first, so the projects have a place
    receiveItems("folders", data?.folders)
    receiveItems("projects", data?.projects)
}

function tellAboutProjects(items: any) {
    Object.entries(items || {}).forEach(([id, item]: any) => {
        if (!isSafeId(id) || !Array.isArray(item?.shows) || typeof item.name !== "string") return
        const previous = get(projects)[id]
        if (previous && projectToString(previous) === projectToString(item)) return

        addLinkNews([{ id, name: item.name, type: "project" }])
        const before = new Set((previous?.shows || []).map((a) => a.id))
        const names = item.shows.filter((a: any) => a?.id && !before.has(a.id)).map((a: any) => get(shows)[a.id]?.name || a.name || "")
        if (names.some(Boolean)) tell("link.news_project", names.filter(Boolean), item.name)
    })
}

function receiveItems(type: "projects" | "folders", items: any) {
    const store: any = type === "projects" ? projects : folders
    const known = type === "projects" ? knownProjects : knownFolders
    const valid = Object.entries(items || {}).filter(([id, item]: any) => isSafeId(id) && item && typeof item.name === "string" && (type === "folders" || Array.isArray(item.shows)))
    if (!valid.length) return

    store.update((a: any) => {
        valid.forEach(([id, item]: any) => {
            const used = a[id]?.used
            a[id] = { ...item, ...(used ? { used } : {}) }
            known.set(id, projectToString(a[id]))
        })
        return a
    })
    updateDeleted(
        type,
        [],
        valid.map(([id]) => id)
    )
    saved.set(false)
}

export function receiveDeletedProjects(data: { projects?: string[]; folders?: string[] }) {
    ;(["projects", "folders"] as const).forEach((type) => {
        const store: any = type === "projects" ? projects : folders
        const ids = (data?.[type] || []).filter((id) => isSafeId(id) && get(store as typeof projects)[id])
        if (!ids.length) return

        if (type === "projects" && ids.includes(get(activeProject) || "")) activeProject.set(null)
        ids.forEach((id) => (type === "projects" ? knownProjects : knownFolders).delete(id))
        store.update((a: any) => {
            ids.forEach((id) => delete a[id])
            return a
        })
        updateDeleted(type, ids)
        saved.set(false)
    })
}

// COMPARE EVERYTHING

export const libraryRequests: { [type: string]: (data: any) => any } = {
    // asked for by the client, the host is ready for changes after this
    MANIFEST: () => {
        checkNow()
        changedShows.clear()
        changedProjects.clear()
        changedFolders.clear()
        return getManifest()
    },
    GET_SHOWS: async ({ ids }) => ({ shows: await readShows((ids || []).filter(isSafeId)) }),
    PUT_SHOWS: ({ shows: entries, keepOld, quiet }) => receiveShows(entries, !!keepOld, !!quiet),
    PUT_PROJECTS: (data) => (receiveProjects(data, !!data?.quiet), true),
    DELETE_SHOWS: ({ ids }) => (receiveDeletedShows(ids), true),
    DELETE_PROJECTS: (data) => (receiveDeletedProjects(data), true)
}

const getStamps = (): Stamps =>
    Object.fromEntries(
        Object.entries(get(shows))
            .filter(([id]) => !isBorrowed(id))
            .map(([id, show]) => [id, { name: show.name, modified: showTime(show) }])
    )

function getManifest(): Manifest {
    const strip = (items: any) => pickItems(items, Object.keys(items))
    return { name: "", time: Date.now(), shows: getStamps(), deleted: getDeleted(), projects: strip(get(projects)), folders: strip(get(folders)) }
}

export type LinkSummary = { received: number; sent: number; removed: number; clockDifference: number }

// only done by the client, the host answers
export async function compareLibraries(request: Request, quiet = false): Promise<LinkSummary> {
    const remote = await request<Manifest>("MANIFEST")
    checkNow()
    const clockDifference = Math.abs(Date.now() - remote.time)
    const deleted = getDeleted()
    changedShows.clear()
    changedProjects.clear()
    changedFolders.clear()

    const plan = planShows(getStamps(), remote.shows, deleted.shows, remote.deleted.shows)
    const total = plan.pull.length + plan.push.length
    let done = 0
    const progress = (count: number) => linkProgress.set({ done: (done += count), total })
    if (total) progress(0)

    receiveDeletedShows(plan.deleteLocal)
    if (plan.deleteRemote.length) await request("DELETE_SHOWS", { ids: plan.deleteRemote })

    let received = 0
    for (const ids of toBatches(plan.pull)) {
        const result = await request<{ shows: SongEntry[] }>("GET_SHOWS", { ids })
        received += (await receiveShows(result.shows, true, quiet)).length
        progress(ids.length)
    }

    // some could have been replaced by the same song from the host
    let sent = 0
    for (const ids of toBatches(plan.push)) {
        const entries = await readShows(ids)
        if (entries.length) sent += ((await request<string[]>("PUT_SHOWS", { shows: entries, keepOld: true, quiet })) || []).length
        progress(ids.length)
    }

    const projectsPlan = planItems(get(projects), remote.projects, deleted.projects, remote.deleted.projects)
    const foldersPlan = planItems(get(folders), remote.folders, deleted.folders, remote.deleted.folders)
    receiveProjects({ projects: pickItems(remote.projects, projectsPlan.pull), folders: pickItems(remote.folders, foldersPlan.pull) }, quiet)
    receiveDeletedProjects({ projects: projectsPlan.deleteLocal, folders: foldersPlan.deleteLocal })
    if (projectsPlan.deleteRemote.length || foldersPlan.deleteRemote.length) await request("DELETE_PROJECTS", { projects: projectsPlan.deleteRemote, folders: foldersPlan.deleteRemote })
    await request("PUT_PROJECTS", { projects: pickItems(get(projects), projectsPlan.push), folders: pickItems(get(folders), foldersPlan.push), quiet })

    return { received, sent, removed: plan.deleteLocal.length, clockDifference }
}

// changes are only sent after everything was compared
export function startSendingChanges(sendFunction: Send, asHost: boolean) {
    send = sendFunction
    isHost = asHost
    sendChanges()
}
export function stopSendingChanges(asHost: boolean) {
    send = null
    isHost = asHost
}
