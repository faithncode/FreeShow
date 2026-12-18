import { get } from "svelte/store"
import { uid } from "uid"
import { LINK_PORT, type LinkConfig, type LinkError, type LinkMessage, type LinkStatus } from "../../types/Link"
import { Main } from "../../types/IPC/Main"
import { peekStanzaAction, toggleStageMenuAction } from "../components/actions/apiHelper"
import { runNumpadAction } from "../components/actions/numpad"
import { isNumpadFunction } from "../components/actions/numpadKeys"
import { clone } from "../components/helpers/array"
import { setOutput } from "../components/helpers/output"
import { loadShows } from "../components/helpers/setShow"
import { _show } from "../components/helpers/shows"
import { clearSlide } from "../components/output/clear"
import { adoptStageMark, getLiveSlide, getStageMark, getStageSong, stageNext, stageSync } from "../components/stage/stageRequests"
import { getAlertSeconds } from "../components/stage/stanzaPress"
import { requestMain, sendMain } from "../IPC/main"
import { activePage, activeProject, activeShow, focusMode, loadedState, outLocked, outputs, projects, shows, singerAlert, special, stageShows } from "../stores"
import { newToast, waitUntilValueIsDefined } from "../utils/common"
import { translateText } from "../utils/language"
import { getStanzaId, getStanzaInfos } from "../../common/stanza"
import { getSongRefs } from "../components/stage/stanzaRefs"
import { checkShowMedia, setMediaSource } from "./linkMedia"
import { compareLibraries, libraryRequests, listenForChanges, receiveShows, startSendingChanges, stopSendingChanges } from "./linkLibrary"
import { getSlideKey, isNewerLive, isSafeId } from "./linkMerge"
import { applyStageLayouts, getStageLayoutPayload, type StageLayoutPayload } from "./linkStageSync"
import { addComputer, changeConnection, changeRole, choosePairing, isSharing, type LinkConnection, type LinkConnections, removeComputer, renameComputer, saveComputer, useComputer } from "./linkSaved"
import { linkAlert, type LinkAlertReason, linkDelivery, type LinkLive, linkLive, linkProgress, linkStatus, linkUnpaired, setLinkSender } from "./linkStore"
import { getStageMessage, receiveStageMessage } from "./stageMessage"

// Links this FreeShow to another computer: the same songs and projects, and what is shown on one is seen on the other.
// Each computer decides for itself if its own screens follow the other one, so a computer can never take over another.

export interface LinkSettings extends LinkConnections {
    // computers linked before
    known?: string[]
    deleted?: any
    // songs from a computer that does not share, only here to be shown
    borrowed?: { [showId: string]: string }
}

export const getLinkSettings = (): LinkSettings => get(special).link || {}
export function updateLinkSettings(values: LinkSettings) {
    special.update((a) => ({ ...a, link: { ...a.link, ...values } }))
}

export const createLinkCode = () => String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000))

// the laptop follows by default, the main computer never does until it's turned on there
export const isFollowing = (settings: LinkSettings = getLinkSettings()) => settings.follow ?? settings.role === "client"
// quiet: no popup, as the operator did it on purpose
export function setFollowing(follow: boolean, quiet = false) {
    updateLinkSettings({ follow })
    if (follow) {
        linkAlert.set(null)
        if (latestStage) applyStage(latestStage)
        showLinkedSlide().then(() => sendLive(true))
        if (get(outLocked)) tellFollower("locked")
        return
    }
    sendLive(true)
    if (!quiet) tellFollower("stopped")
}

// STAGE MONITOR

// the main computer sends its stage layouts and the one its stage monitor shows, the laptop uses them while it follows
let latestStage: StageLayoutPayload | null = null
let sentStage = ""
let stageTimeout: NodeJS.Timeout | null = null

function queueStageLayouts() {
    if (stageTimeout) clearTimeout(stageTimeout)
    stageTimeout = setTimeout(() => sendStageLayouts(), 400)
}
function sendStageLayouts(force = false) {
    if (!isReady || getLinkSettings().role !== "host") return
    const payload = getStageLayoutPayload(get(stageShows), get(outputs))
    const key = JSON.stringify(payload)
    if (!force && key === sentStage) return
    sentStage = key
    send("STAGE_LAYOUTS", payload)
}

function applyStage(payload: StageLayoutPayload) {
    const result = applyStageLayouts(get(stageShows), get(outputs), payload)
    if (!result.changed) return
    stageShows.set(result.layouts)
    outputs.set(result.outputs)
}
function receiveStageLayouts(payload: StageLayoutPayload) {
    if (getLinkSettings().role !== "client" || !payload) return
    latestStage = payload
    if (isFollowing()) applyStage(payload)
}

// SAVED COMPUTERS

export const setLinkRole = (role: "" | LinkConfig["role"]) => updateLinkSettings(changeRole(getLinkSettings(), role, createLinkCode))
export const setLinkConnection = (values: Omit<LinkConnection, "active">) => updateLinkSettings(changeConnection(getLinkSettings(), values))
export const saveCurrentComputer = () => updateLinkSettings(saveComputer(getLinkSettings(), uid(), get(linkStatus).state === "connected" ? get(linkStatus).peer?.name || "" : ""))
export const renameSavedComputer = (id: string, name: string) => updateLinkSettings(renameComputer(getLinkSettings(), id, name))
export const removeSavedComputer = (id: string) => updateLinkSettings(removeComputer(getLinkSettings(), id))
export const addNewComputer = () => updateLinkSettings(addComputer())

let isSwitching = false
export function switchComputer(id: string) {
    const link = getLinkSettings()
    const values = useComputer(link, id)
    if (!values || (link.enabled && link.active === id)) return

    isSwitching = true
    updateLinkSettings(values)
}

// the saved name is the one the operators know
export function getLinkedName(link: LinkSettings = getLinkSettings(), status: LinkStatus = get(linkStatus)) {
    const saved = link.role === "client" && link.saved?.find((a) => a.id === link.active)
    return (saved && saved.name) || status.peer?.name || ""
}

// TELL THE FOLLOWER

const LOST_DELAY = 2500
let lostTimeout: NodeJS.Timeout | null = null
function tellFollower(reason: LinkAlertReason) {
    const link = getLinkSettings()
    if (link.role !== "client" || !link.enabled) return
    if (reason !== "lost" && get(linkStatus).state !== "connected") return
    linkAlert.set({ reason, name: getLinkedName(), time: Date.now() })
}
function connectionLost() {
    if (lostTimeout) clearTimeout(lostTimeout)
    // it could be back at once
    lostTimeout = setTimeout(() => get(linkStatus).state !== "connected" && tellFollower("lost"), LOST_DELAY)
}
function clearAlert() {
    if (lostTimeout) clearTimeout(lostTimeout)
    lostTimeout = null
    linkAlert.set(null)
}

// large stanza buttons instead of the slides: always there on the computer that follows, so someone can take over at once
export const isStanzaView = (settings: any = get(special)): boolean => settings.stanzaView ?? (!!settings.link?.enabled && settings.link.role === "client")
export const setStanzaView = (stanzaView: boolean) => special.update((a) => ({ ...a, stanzaView }))

// START

let initialized = false
export function initLink() {
    if (initialized) return
    initialized = true

    let running = ""
    special.subscribe((a) => {
        const link: LinkSettings = a.link || {}
        const ready = link.enabled && link.role && link.code && (link.role === "host" || link.ip)
        const config: LinkConfig | null = ready ? { role: link.role as LinkConfig["role"], code: link.code!, port: Number(link.port) || LINK_PORT, ...(link.role === "client" ? { ip: link.ip!.trim() } : {}) } : null

        const key = config ? JSON.stringify([config, isSharing(link)]) : ""
        if (key === running) return
        running = key

        if (config) start(config)
        else stop()
    })

    outputs.subscribe(() => sendLive())
    outputs.subscribe(queueStageLayouts)
    stageShows.subscribe(queueStageLayouts)
    saveSettings()

    waitUntilValueIsDefined(() => get(loadedState).includes("shows"), 200, 120000).then(pairRegularly)

    let wasLocked = get(outLocked)
    outLocked.subscribe((locked) => {
        if (locked === wasLocked) return
        wasLocked = locked
        if (!isReady) return

        if (locked) {
            if (isFollowing()) tellFollower("locked")
            sendLive(true)
            return
        }
        // catch up with what was changed while it was locked
        if (get(linkAlert)?.reason === "locked") linkAlert.set(null)
        if (isFollowing()) showLinkedSlide().then(() => sendLive(true))
    })
    // what is done here and has to reach the other computer: the operator is told if it did, or if it did not
    setLinkSender((type, data) => {
        const link = getLinkSettings()
        // a computer that is not linked has nothing to tell
        if (!link.enabled || !link.role) return
        if (!isReady) return reportDelivery(false)
        request(type, data, DELIVERY_TIMEOUT)
            .then(() => reportDelivery(true))
            .catch(() => reportDelivery(false))
    })
}

const DELIVERY_TIMEOUT = 5000
let lastNotReceived = 0
function reportDelivery(ok: boolean) {
    const time = Date.now()
    linkDelivery.set({ ok, time })
    setTimeout(() => linkDelivery.update((a) => (a?.time === time ? null : a)), ok ? 2500 : 8000)
    if (ok || time - lastNotReceived < 4000) return
    lastNotReceived = time
    newToast(translateText("link.not_received", null, [getLinkedName()]))
}

// PAIRING

// connects to a saved computer that answers when the one in use does not, and says so when none does
export async function autoPair() {
    const link = getLinkSettings()
    if (link.role !== "client" || !link.enabled) return
    const targets = (link.saved || []).filter((a) => a.ip).map((a) => ({ id: a.id, name: a.name || a.ip!, ip: a.ip!.trim(), port: Number(a.port) || LINK_PORT }))
    if (!targets.length) return

    const reachable = await requestMain(Main.LINK_PROBE, targets.map(({ id, ip, port }) => ({ id, ip, port })))

    // it could have connected or been changed while asking
    const now = getLinkSettings()
    if (get(linkStatus).state === "connected" || now.role !== "client" || !now.enabled) return

    const chosen = choosePairing(now, reachable)
    if (chosen === null) return linkUnpaired.set({ names: targets.map((a) => a.name), time: Date.now() })

    linkUnpaired.set(null)
    if (chosen !== now.active) switchComputer(chosen)
}

const PAIR_INTERVAL = 10000
async function pairRegularly() {
    if (get(linkStatus).state === "connected") linkUnpaired.set(null)
    else await autoPair().catch((err) => console.error("Link: could not pair:", err))
    setTimeout(pairRegularly, PAIR_INTERVAL)
}

// the code and the saved computers are stored at once, not only when the app is saved
function saveSettings() {
    let previous = JSON.stringify(get(special).link)
    let timeout: NodeJS.Timeout | null = null
    special.subscribe((a) => {
        const current = JSON.stringify(a.link)
        if (!current || current === previous) return
        previous = current

        if (timeout) clearTimeout(timeout)
        timeout = setTimeout(() => sendMain(Main.LINK_SAVE, { link: getLinkSettings() }), 300)
    })
}

let starting = 0
async function start(config: LinkConfig) {
    const current = ++starting
    clearAlert()
    closeSession(config.role === "host")
    linkStatus.set({ state: config.role === "host" ? "waiting" : "connecting" })

    // an unfinished song list would look like songs are missing
    await waitUntilValueIsDefined(() => get(loadedState).includes("shows"), 200, 120000)
    if (current !== starting) return

    listenForChanges()
    sendMain(Main.LINK_START, config)
}

function stop() {
    starting++
    clearAlert()
    sendMain(Main.LINK_STOP)
    receiveLinkStatus({ state: "off" })
}

// CONNECTION

let isReady = false
let session = 0
// if songs and projects are kept the same, decided by the computer that connects
let sharing = false

function closeSession(isHost: boolean) {
    session++
    isReady = false
    setMediaSource(null)
    stopSendingChanges(isHost)
    linkProgress.set(null)
    linkLive.set(null)
    rejectRequests()
}

export function receiveLinkStatus(status: LinkStatus) {
    const isHost = getLinkSettings().role === "host"
    const wasConnected = get(linkStatus).state === "connected"
    const previousPeer = get(linkStatus).peer
    // keep the name, to tell which computer is missing
    linkStatus.set({ ...status, peer: status.peer || (status.state === "off" ? undefined : previousPeer) })

    closeSession(isHost)

    if (status.state !== "connected") {
        // what is on the screens stays there
        if (wasConnected && status.state !== "off") {
            if (isHost) newToast(translateText("link.lost", null, [previousPeer?.name || ""]))
            else connectionLost()
        }
        return
    }
    clearAlert()
    linkUnpaired.set(null)

    if (!isHost) connectToHost(session, status.peer!)
}

async function connectToHost(current: number, peer: { id: string; name: string }) {
    const share = isSharing(getLinkSettings())
    const switched = isSwitching
    isSwitching = false
    try {
        const isNew = share && !getLinkSettings().known?.includes(peer.id)
        if (isNew) {
            // both libraries are about to be combined
            const backups = await Promise.all([requestMain(Main.LINK_BACKUP, undefined, undefined, 120000), request("BACKUP", null, 120000)])
            if (backups.some((a) => !a)) console.error("Link: backup was not completed")
            if (current !== session) return
        }

        const summary = share ? await compareLibraries(request, isNew) : null
        if (current !== session) return
        if (isNew) updateLinkSettings({ known: [...(getLinkSettings().known || []), peer.id] })

        const live = await request<LinkLive & { message?: any; stage?: StageLayoutPayload }>("SYNCED", { share })
        if (current !== session) return
        linkProgress.set(null)
        ready(share)

        if (summary) newToast(translateText("link.connected", null, [getLinkedName() || peer.name, summary.received.toString(), summary.sent.toString()]))
        else newToast(translateText("link.linked_with", null, [getLinkedName() || peer.name]))
        if (summary && summary.clockDifference > 120000) newToast("link.clock")

        // a computer that follows shows the same slide, but nothing is cleared when connecting
        if (live) {
            linkLive.set(live)
            liveCount = Math.max(liveCount, Number(live.count) || 0)
            // the last song of another service should not stay there
            if (isFollowing() && (live.slide || (switched && !live.unsupported))) await showLinkedSlide()
            if (live.message !== undefined) receiveStageMessage(live.message)
            if (live.stage) receiveStageLayouts(live.stage)
            if (isFollowing() && get(outLocked)) tellFollower("locked")
        }
        sendLive(true)
        if (share) checkRegularly(current)
    } catch (err) {
        if (current !== session) return
        console.error("Link: could not sync:", err)
        linkProgress.set(null)
        newToast("link.sync_failed")
        // try again with a new connection
        const link = getLinkSettings()
        if (link.role === "client") setTimeout(() => current === session && restart(), 5000)
    }
}

// Changes are sent at once, this only finds what could have been missed (like an edit made while the same song was received).
// Nobody has to notice or tell that something is missing.
const CHECK_INTERVAL = 30000
function checkRegularly(current: number) {
    setTimeout(async () => {
        if (current !== session || !isReady) return
        try {
            await compareLibraries(request)
        } catch (err) {
            console.error("Link: could not check for changes:", err)
        }
        if (current !== session) return
        linkProgress.set(null)
        checkRegularly(current)
    }, CHECK_INTERVAL)
}

function restart() {
    const { role, code, port, ip } = getLinkSettings()
    if (role === "client" && ip && code) start({ role, code, port: Number(port) || LINK_PORT, ip: ip.trim() })
}

function ready(share: boolean) {
    isReady = true
    setMediaSource(request)
    sharing = share
    if (share) startSendingChanges((type, data) => send(type, data), getLinkSettings().role === "host")
}

// MESSAGES

const send = (type: string, data?: any) => sendMain(Main.LINK_SEND, { type, data })

const waiting = new Map<string, { resolve: (data: any) => void; reject: (err: Error) => void }>()
function request<T = any>(type: string, data?: any, timeout = 60000): Promise<T> {
    const requestId = uid(10)
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => finish(() => reject(new Error("Timed out: " + type))), timeout)
        const finish = (callback: () => void) => {
            clearTimeout(timer)
            waiting.delete(requestId)
            callback()
        }
        waiting.set(requestId, { resolve: (a) => finish(() => resolve(a)), reject: (err) => finish(() => reject(err)) })
        sendMain(Main.LINK_SEND, { type, data, requestId })
    })
}
function rejectRequests() {
    ;[...waiting.values()].forEach(({ reject }) => reject(new Error("Disconnected")))
}

// created when used, as these modules import each other
const getReceivers = (): { [type: string]: (data: any) => any } => ({
    GET_FILES: (data) => requestMain(Main.LINK_READ_MEDIA, { names: Array.isArray(data?.names) ? data.names : [] }, undefined, 60000),
    ...libraryRequests,
    BACKUP: () => requestMain(Main.LINK_BACKUP, undefined, undefined, 110000),
    // the client has compared everything
    SYNCED: (data) => {
        ready(data?.share !== false)
        sentStage = ""
        return { ...getLive(), message: getStageMessage(), stage: getStageLayoutPayload(get(stageShows), get(outputs)) }
    },
    MESSAGE: receiveStageMessage,
    STAGE_LAYOUTS: receiveStageLayouts,
    NUMPAD: (data) => (isNumpadFunction(data?.action) ? runNumpadAction(data.action) : undefined),
    LIVE: receiveLive,
    // the other computer asks where this one is, to take its place in the song
    SYNC: () => getLive(),
    SINGER: receiveSinger
})

// one at a time and in order, so a slide is never shown before its song has been received
let queue: Promise<any> = Promise.resolve()
export function receiveLinkMessage(message: LinkMessage) {
    if (message.type === "REPLY") {
        waiting.get(message.replyTo || "")?.resolve(message.data)
        return
    }

    if (isReady && !sharing && /^(PUT|DELETE)_/.test(message.type)) return

    const receivers = getReceivers()
    const receiver = Object.prototype.hasOwnProperty.call(receivers, message.type) ? receivers[message.type] : null
    if (!receiver) return

    const handle = async () => {
        try {
            const result = await receiver(message.data ?? {})
            if (message.requestId) sendMain(Main.LINK_SEND, { type: "REPLY", replyTo: message.requestId, data: result })
        } catch (err) {
            console.error("Link: could not handle:", message.type, err)
        }
    }

    // only reads, and both computers could be waiting for a song from each other
    if (message.type === "GET_SHOWS" || message.type === "GET_FILES") handle()
    else queue = queue.then(handle)
}

// LIVE SLIDE

let liveCount = 0
let liveKey = ""

function getLive(): LinkLive {
    const slide: any = getLiveSlide()
    const supported = slide && (slide.id === "temp" || ((slide.type || "show") === "show" && !!get(shows)[slide.id]))
    return {
        count: liveCount,
        slide: supported ? clone(slide) : null,
        song: slide ? get(shows)[slide.id]?.name || slide.name || "" : "",
        stanza: supported && slide.id !== "temp" ? getStanzaName(slide) : "",
        ...(slide && !supported ? { unsupported: true } : {}),
        projectId: get(activeProject) || undefined,
        modified: supported && slide.id !== "temp" ? getModified(slide.id) : undefined,
        following: isFollowing() && !get(outLocked),
        mark: getStageMark()
    }
}

const getModified = (showId: string) => get(shows)[showId]?.timestamps?.modified || get(shows)[showId]?.timestamps?.created || 0

function getStanzaName(slide: { id: string; layout?: string; index?: number }) {
    return getStanzaLabel(slide.id, getSongRefs(slide.id, slide.layout), slide.index ?? -1)
}

// same name as on the stage and the phones ("Verse 2")
export function getStanzaLabel(showId: string, ref: any[], index: number) {
    const id = getStanzaId(ref[index])
    return getStanzaInfos(ref, _show(showId).get("slides")).find((a) => a.id === id)?.label || ""
}

// "infoOnly" tells the other computer what is shown here, without changing anything there
function sendLive(infoOnly = false) {
    const key = getSlideKey(getLiveSlide())
    const changed = key !== liveKey
    if (!changed && !infoOnly) return
    if (changed) liveCount++
    liveKey = key

    if (isReady) send("LIVE", { ...getLive(), infoOnly })
}

async function receiveLive(live: LinkLive & { infoOnly?: boolean }) {
    if (typeof live?.count !== "number") return
    // only the one at the main computer needs to know, as the other one is in another room
    if (getLinkSettings().role === "host" && get(linkLive)?.following && live.following === false) newToast(translateText("link.not_following", null, [get(linkStatus).peer?.name || ""]))
    linkLive.set(live)
    // "next unseen" is always the one of the computer that is followed, also when the slide did not change
    if (live.mark && isFollowing()) adoptStageMark(live.mark)

    const isNewer = isNewerLive(liveCount, live.count, getLinkSettings().role === "host")
    liveCount = Math.max(liveCount, live.count)
    if (live.infoOnly || !isNewer || !isFollowing()) return

    await showLinkedSlide()
    sendLive(true)
}

// manual sync: ask the other computer where it is, then take its place in the song ("next unseen") and clear what the stage was holding
export async function syncNow() {
    const peer = get(linkStatus).peer?.name || ""
    if (!isReady) return reportDelivery(false)

    try {
        const live = await request<LinkLive>("SYNC", {}, DELIVERY_TIMEOUT)
        if (live?.mark) adoptStageMark(live.mark)
        stageSync()
        newToast(translateText("link.synced", null, [peer]))
    } catch {
        reportDelivery(false)
    }
}

// show what the other computer shows, on the outputs of this computer
export async function showLinkedSlide() {
    await showLinkedSlideNow()
    // "next unseen" is where the other computer has reached, also when this one came in later or was run by hand
    const mark = get(linkLive)?.mark
    if (mark && isFollowing()) adoptStageMark(mark)
}

async function showLinkedSlideNow() {
    const live = get(linkLive)
    if (!live || live.unsupported || get(outLocked)) return

    const slide: any = live.slide
    if (!slide) {
        if (!getLiveSlide()) return
        liveKey = ""
        clearSlide(true)
        return
    }

    if (slide.id === "temp") {
        if (getSlideKey(slide) === getSlideKey(getLiveSlide())) return
        liveKey = getSlideKey(slide)
        setOutput("slide", slide)
        return
    }
    if (!isSafeId(slide.id)) return

    // changes are not sent when songs are not shared
    const isOld = !sharing && (live.modified || 0) > getModified(slide.id)
    if (!get(shows)[slide.id] || isOld) {
        const result = await request<{ shows: any[] }>("GET_SHOWS", { ids: [slide.id] }).catch(() => null)
        await receiveShows(result?.shows || [], isOld, !sharing, !sharing)
    }
    await loadShows([slide.id])
    await checkShowMedia(slide.id)
    // another slide could have been shown while loading
    if (get(linkLive) !== live) return

    const show = _show(slide.id).get()
    if (!show) return newToast("link.song_missing")

    const layout = show.layouts[slide.layout] ? slide.layout : show.settings.activeLayout
    const newSlide: any = { id: slide.id, layout, index: slide.index, line: slide.line || 0, ...(slide.revealCount ? { revealCount: slide.revealCount } : {}) }
    openSong(slide.id, live.projectId)

    if (getSlideKey(newSlide) === getSlideKey(getLiveSlide())) return
    // set before, so it's not sent back
    liveKey = getSlideKey(newSlide)
    setOutput("slide", newSlide)
}

// open it as well, so the operator can continue from the same place
function openSong(id: string, projectId?: string) {
    if (get(activePage) !== "show" || get(focusMode)) return

    const project = projectId ? get(projects)[projectId] : null
    if (project && get(activeProject) !== projectId) activeProject.set(projectId!)
    if (get(activeShow)?.id === id) return

    const index = project?.shows?.findIndex((item) => item.id === id) ?? -1
    activeShow.set({ id, type: "show", ...(index > -1 ? { index } : {}) })
}

// SINGER

function receiveSinger(data: any) {
    if (!isReady || !data) return
    const isSameSong = !!data.showId && data.showId === getStageSong()
    const name = get(linkStatus).peer?.name || ""

    if (data.action === "menu") return toggleStageMenuAction(!!data.open, true)
    if (data.action === "request") {
        if (isSameSong) return peekStanzaAction({ groupId: data.groupId, layoutIndex: data.layoutIndex, key: data.key, press: data.press, seconds: data.seconds }, "linked", name || "Linked")
        // this computer shows something else: only tell the operator
        singerAlert.set({ stanza: String(data.stanza || ""), key: data.key ? String(data.key) : undefined, timestamp: Date.now(), until: Date.now() + getAlertSeconds(get(special)) * 1000, from: name })
    } else if (isSameSong && data.action === "next") stageNext(true)
    else if (isSameSong && data.action === "sync") stageSync(true)
}

// STATUS TEXT

const errors: { [key in LinkError]: string } = {
    code: "link.error_code",
    locked: "link.error_locked",
    busy: "link.error_busy",
    same: "link.error_same",
    port: "link.error_port",
    unreachable: "link.error_unreachable"
}
export function getLinkStatusText(status: LinkStatus, _updater: any = null): string {
    if (status.state === "connected") return translateText("link.linked_with", null, [status.peer?.name || ""])
    if (status.error) return translateText(errors[status.error])
    if (status.state === "waiting") return translateText("link.waiting")
    if (status.state === "connecting") return translateText("link.connecting")
    return ""
}
