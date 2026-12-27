import { get } from "svelte/store"
import { Main } from "../../types/IPC/Main"
import type { AtemLinkConfig } from "../../types/AtemLink"
import { getSermonLayoutState, shownSermonLayouts } from "../components/output/layers/sermonState"
import { sendMain } from "../IPC/main"
import { outputs, special } from "../stores"

export const getAtemConfig = (): AtemLinkConfig => ({ enabled: false, address: "", ...(get(special).atemLink || {}), cameras: { "1": 1, "2": 2, "3": 3, "4": 4, ...(get(special).atemLink?.cameras || {}) } })

export function updateAtemConfig(changed: Partial<AtemLinkConfig>) {
    special.update((a) => ({ ...a, atemLink: { ...getAtemConfig(), ...changed } }))
}

// Tells the ATEM link what is set, and which layout is really on the output
export function initAtemLink() {
    let lastConfig = ""
    let lastLayout = ""

    // the stores answer at once, so everything above has to be there first
    function sendLayout() {
        const state = getAtemConfig().enabled ? getSermonLayoutState() : null
        const text = state ? JSON.stringify(state) : ""
        if (state && text !== lastLayout) sendMain(Main.ATEM_LAYOUT, state)
        lastLayout = text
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
}
