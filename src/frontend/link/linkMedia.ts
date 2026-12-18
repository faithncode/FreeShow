import { get } from "svelte/store"
import { getShowImportNames, setShowImportPaths } from "../../common/linkMedia"
import { Main } from "../../types/IPC/Main"
import type { Show } from "../../types/Show"
import { clone } from "../components/helpers/array"
import { loadShows, setShow } from "../components/helpers/setShow"
import { requestMain } from "../IPC/main"
import { activeShow, saved, showsCache } from "../stores"
import { newToast } from "../utils/common"
import { translateText } from "../utils/language"
import { copyMedia, type MediaReply } from "./linkMediaCopy"
import { linkStatus } from "./linkStore"

// The pictures and fonts of imported presentations are copied from the other computer when this one does not have them

type Request = <T = any>(type: string, data?: any, timeout?: number) => Promise<T>

let request: Request | null = null
let watching = false
const pending = new Set<string>()
// shared while the connection was still being set up
const waitingFor = new Map<string, string[]>()
let queue: Promise<unknown> = Promise.resolve()

// "null" when the computers are not connected
export function setMediaSource(source: Request | null) {
    request = source
    if (!source) return

    const early = [...waitingFor]
    waitingFor.clear()
    early.forEach(([showId, names]) => queueMediaCopy(names, showId))

    if (!watching) {
        watching = true
        // a presentation opened here, also one that was shared before its files could be
        activeShow.subscribe((show) => {
            if (request && show?.id && (show.type || "show") === "show") void checkShowMedia(show.id)
        })
    } else {
        const open = get(activeShow)
        if (open?.id && (open.type || "show") === "show") void checkShowMedia(open.id)
    }
}

// points the show at the files that are on this computer, and gives the names of the ones that are not
export async function prepareShowMedia(show: Show): Promise<{ missing: string[]; changed: boolean }> {
    const names = getShowImportNames(show)
    if (!names.length) return { missing: [], changed: false }

    const files = (await requestMain(Main.LINK_CHECK_MEDIA, { names })) || []
    const changed = setShowImportPaths(show, new Map(files.filter((a) => a.exists).map((a) => [a.name, a.path])))
    return { missing: files.filter((a) => !a.exists).map((a) => a.name), changed }
}

export async function checkShowMedia(showId: string) {
    await loadShows([showId])
    const original = get(showsCache)[showId]
    if (!original) return

    const show = clone(original)
    const { missing, changed } = await prepareShowMedia(show)
    if (changed) {
        await setShow(showId, show)
        saved.set(false)
    }
    if (missing.length) queueMediaCopy(missing, showId)
}

export function queueMediaCopy(names: string[], showId: string) {
    // songs and presentations are compared before the connection counts as ready
    if (!request) return void waitingFor.set(showId, names)

    const wanted = names.filter((name) => !pending.has(name))
    if (!wanted.length) return
    wanted.forEach((name) => pending.add(name))

    // one presentation at a time
    queue = queue.then(() => copyNow(wanted, showId)).catch((err) => console.error("Link: could not copy files:", err))
}

async function copyNow(names: string[], showId: string) {
    const ask = async (list: string[]) => (request ? await request<MediaReply>("GET_FILES", { names: list }, 120000).catch(() => null) : null)
    const save = async (files: { name: string; data: string }[]) => (await requestMain(Main.LINK_WRITE_MEDIA, { files }, undefined, 120000)) || []

    try {
        const { saved: received, failed } = await copyMedia(names, { ask, save })
        const label = get(showsCache)[showId]?.name || ""
        const peer = get(linkStatus).peer?.name || "FreeShow"

        if (received.length) {
            await checkShowMedia(showId)
            newToast(translateText("link.files_received", null, [String(received.length), label, peer]))
        }
        if (failed.length) newToast(translateText("link.files_failed", null, [label, peer]))
    } finally {
        names.forEach((name) => pending.delete(name))
    }
}
