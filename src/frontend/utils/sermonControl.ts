import { get } from "svelte/store"
import { isSameSermon } from "../../common/sermonFile"
import { CONTROLLER } from "../../types/Channels"
import type { SermonControl } from "../../types/SermonControl"
import { encodeFilePath } from "../components/helpers/media"
import { _show } from "../components/helpers/shows"
import { getLayoutChoice, getSermonOutputId, shownSermonLayouts } from "../components/output/layers/sermonState"
import { outputs, serverData, showsCache } from "../stores"
import { controllerGuard } from "./controllerAccess"

// The camera page of the controller: the person at the switcher sees the slide with every shot, and chooses one

export function getSermonControl(): SermonControl {
    const id = getSermonOutputId()
    const output = get(outputs)[id]
    const out = output?.out?.slide
    const show = get(showsCache)[out?.id || ""]
    const ref = show && out ? _show(out.id).layouts([out.layout]).ref()[0] || [] : []
    const slide = show?.slides?.[ref[out?.index ?? -1]?.id]
    const isLive = !!slide?.sermon?.animation && isSameSermon(show, slide)

    return {
        mode: output?.sermonMode || "normal",
        shown: get(shownSermonLayouts)[id] || null,
        choice: getLayoutChoice(output, out),
        hold: output?.sermonLayout?.slide === "*",
        showId: out?.id || "",
        name: show?.name || "",
        number: (out?.index ?? -1) + 1,
        count: ref.length,
        slide: isLive ? slide!.sermon! : null,
        sermon: show?.sermon || null
    }
}

let lastSent = ""
let timeout: NodeJS.Timeout | null = null
let listening = false

export function startSermonControl() {
    if (listening) return
    listening = true
    ;[outputs, showsCache, shownSermonLayouts].forEach((store: any) => store.subscribe(changed))
}

function changed() {
    if (timeout) return
    timeout = setTimeout(() => {
        timeout = null
        const state = getSermonControl()
        const text = JSON.stringify(state)
        if (text === lastSent) return
        lastSent = text
        const password = get(serverData)?.controller?.password || ""
        controllerGuard.list(password).forEach((id) => window.api.send(CONTROLLER, { id, channel: "SERMON", data: state }))
    }, 40)
}

// only the files of the animations, by their name in the sermon
export async function sendSermonFile({ showId, name }: { showId?: string; name?: string }, connectionId: string) {
    const path = get(showsCache)[showId || ""]?.sermon?.files?.[name || ""]?.path
    let url = ""

    if (path) {
        try {
            const blob = await (await fetch(encodeFilePath(path))).blob()
            url = await new Promise<string>((resolve, reject) => {
                const reader = new FileReader()
                reader.onload = () => resolve(reader.result as string)
                reader.onerror = () => reject(reader.error)
                reader.readAsDataURL(blob)
            })
        } catch (err) {
            console.error("Could not read Live Sermon file:", name, err)
        }
    }

    window.api.send(CONTROLLER, { id: connectionId, channel: "SERMON_FILE", data: { showId, name, url } })
}
