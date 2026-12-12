import { get } from "svelte/store"
import { OUTPUT, STAGE } from "../../types/Channels"
import { special, stageMessage } from "../stores"
import { send } from "../utils/request"
import { toLinked } from "./linkStore"

// A message from the operator on the stage monitors: the ones of this computer, the linked computer, and browsers showing a stage layout.
// It is never on the main screen.

// times are sent as seconds left, as the clocks of the computers can be different
export type StageMessageData = { text: string; seconds?: number } | null

const MAX_LENGTH = 300
const MAX_RECENT = 8

let timeout: NodeJS.Timeout | null = null
function setMessage(data: StageMessageData) {
    if (timeout) clearTimeout(timeout)
    timeout = null

    const text = typeof data?.text === "string" ? data.text.trim().slice(0, MAX_LENGTH) : ""
    const seconds = Math.min(Math.max(Number(data?.seconds) || 0, 0), 3600)
    const message = text ? { text, ...(seconds ? { until: Date.now() + seconds * 1000 } : {}) } : null

    stageMessage.set(message)
    send(STAGE, ["STAGE_MESSAGE"], message)
    send(OUTPUT, ["STAGE_MESSAGE"], message)

    // each computer hides it by itself, so it never stays there if the link is lost
    if (message && seconds) timeout = setTimeout(() => setMessage(null), seconds * 1000)
}

export function showStageMessage(text: string, seconds = 0) {
    text = text.trim().slice(0, MAX_LENGTH)
    if (!text) return

    setMessage({ text, seconds })
    toLinked("MESSAGE", { text, seconds })
    special.update((a) => ({ ...a, stageMessages: [text, ...(a.stageMessages || []).filter((b: string) => b !== text)].slice(0, MAX_RECENT) }))
}

export function hideStageMessage() {
    setMessage(null)
    toLinked("MESSAGE", { text: "" })
}

// from the linked computer
export const receiveStageMessage = (data: any) => setMessage(data)

export function getStageMessage(): StageMessageData {
    const message = get(stageMessage)
    if (!message) return null
    return { text: message.text, ...(message.until ? { seconds: Math.max(1, Math.round((message.until - Date.now()) / 1000)) } : {}) }
}
