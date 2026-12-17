import { writable } from "svelte/store"
import type { LinkStatus } from "../../types/Link"
import type { OutSlide } from "../../types/Show"

export interface LinkLive {
    count: number
    slide: OutSlide | null
    // what is shown to the operator
    song: string
    stanza: string
    // a presentation or PDF, these only exist on the other computer
    unsupported?: boolean
    projectId?: string
    // when the song was changed, to get it again if songs are not shared
    modified?: number
    // if that computer follows this one
    following?: boolean
    // the furthest stanza reached, so "next unseen" is the same on both
    mark?: { song: string; mark: number }
}

export const linkStatus = writable<LinkStatus>({ state: "off" })
// what is on the main screen of the other computer
export const linkLive = writable<LinkLive | null>(null)
// told to the operator of the computer that follows, until it's closed or solved
// lost: no connection, stopped: following was turned off, locked: the output is locked so nothing can change
export type LinkAlertReason = "lost" | "stopped" | "locked"
export const linkAlert = writable<{ reason: LinkAlertReason; name: string; time: number } | null>(null)

// no saved computer answers, told to the operator until one does (the names are the ones that were tried)
export const linkUnpaired = writable<{ names: string[]; time: number } | null>(null)

// if what was done here (a stanza, a numpad key, a message) reached the other computer
export const linkDelivery = writable<{ ok: boolean; time: number } | null>(null)

// songs left to sync, null when finished
export const linkProgress = writable<{ done: number; total: number } | null>(null)

// what was changed on the other computer, newest first
export interface LinkNews {
    id: string
    type: "added" | "changed" | "removed" | "project"
    name: string
    time: number
    isNew: boolean
}
export const linkNews = writable<LinkNews[]>([])
const MAX_NEWS = 30
export function addLinkNews(items: Pick<LinkNews, "id" | "type" | "name">[]) {
    if (!items.length) return
    linkNews.update((a) => {
        // an edited song that was just added is still new to the one reading this
        const added = items.map((item) => ({ ...item, type: item.type === "changed" && a.some((b) => b.id === item.id && b.isNew && b.type === "added") ? ("added" as const) : item.type, time: Date.now(), isNew: true }))
        return [...added, ...a.filter((b) => !items.some((item) => item.id === b.id))].slice(0, MAX_NEWS)
    })
}

// used by the parts of the app that tell the other computer something, without depending on the link itself
let sender: ((type: string, data: any) => void) | null = null
export const setLinkSender = (fn: typeof sender) => (sender = fn)
export const toLinked = (type: string, data: any) => sender?.(type, data)
