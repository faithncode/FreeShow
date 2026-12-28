import { get } from "svelte/store"
import { Main } from "../../types/IPC/Main"
import type { AtemLinkConfig } from "../../types/AtemLink"
import { getSermonLayoutState, getTakeKey, shownSermonLayouts, slideTakes } from "../components/output/layers/sermonState"
import { sendMain } from "../IPC/main"
import { outputs, special } from "../stores"

export const getAtemConfig = (): AtemLinkConfig => ({ enabled: false, address: "", ...(get(special).atemLink || {}), cameras: { "1": 1, "2": 2, "3": 3, "4": 4, ...(get(special).atemLink?.cameras || {}) } })

export function updateAtemConfig(changed: Partial<AtemLinkConfig>) {
    special.update((a) => ({ ...a, atemLink: { ...getAtemConfig(), ...changed } }))
}

// a new slide often gets another shot just after the click, then only that one is sent
const TAKE_DELAY = 300

// Tells the ATEM link what is set, and which layout is really on the output
export function initAtemLink() {
    let lastConfig = ""
    let lastLayout = ""
    let lastTake = ""
    let takeTimeout: NodeJS.Timeout | null = null

    // the stores answer at once, so everything above has to be there first
    function sendLayout() {
        const state = getAtemConfig().enabled ? getSermonLayoutState() : null
        const text = state ? JSON.stringify(state) : ""
        const isNew = text !== lastLayout
        lastLayout = text
        if (!state) return
        if (isNew) send()
        else if (getTakeKey() !== lastTake && !takeTimeout) takeTimeout = setTimeout(send, TAKE_DELAY)
    }

    function send() {
        if (takeTimeout) clearTimeout(takeTimeout)
        takeTimeout = null
        lastTake = getTakeKey()
        if (getAtemConfig().enabled) sendMain(Main.ATEM_LAYOUT, { ...getSermonLayoutState(), take: lastTake })
    }

    special.subscribe(() => {
        const config = getAtemConfig()
        const text = JSON.stringify(config)
        if (text === lastConfig) return
        lastConfig = text
        sendMain(Main.ATEM_LINK, config)
        sendLayout()
    })
    outputs.subscribe(sendLayout)
    shownSermonLayouts.subscribe(sendLayout)
    slideTakes.subscribe(sendLayout)
}
