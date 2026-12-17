import { get } from "svelte/store"
import { Main } from "../../../types/IPC/Main"
import { requestMain } from "../../IPC/main"
import { showStanzaMenu, special } from "../../stores"
import { isTypingTarget } from "../../utils/shortcutsHelper"
import { stageNext, stageRequests, stageSync } from "../stage/stageRequests"
import { peekStanzaAction, toggleStageMenuAction } from "./apiHelper"
import { toLinked, linkStatus } from "../../link/linkStore"
import { createNumpadGuard, findNumpadDevice, getNumpadFunction, getNumpadTargets, isNumpadBackspace, type NumpadFunction } from "./numpadKeys"

// device path of the enabled singer numpad
export function getNumpadDevice(): string {
    const numpad = get(special).numpad
    return numpad?.enabled ? numpad.device || "" : ""
}

const guard = createNumpadGuard({
    isEnabled: () => !!getNumpadDevice(),
    isTyping: (target) => isTypingTarget(target instanceof Element ? target : null),
    redispatch: (e: KeyboardEvent) => {
        const copy = new KeyboardEvent("keydown", { key: e.key, code: e.code, shiftKey: e.shiftKey, repeat: e.repeat, bubbles: true, cancelable: true })
        guard.release(copy)
        const target = e.target instanceof Node && e.target.isConnected ? e.target : document.body
        target.dispatchEvent(copy)
    }
})

// update the saved path if the numpad was plugged into another port
export function reconnectNumpad(devices?: { path?: string }[]) {
    const saved = getNumpadDevice()
    if (!saved) return
    if (!devices) return void requestMain(Main.GET_HID_DEVICES, undefined, (data) => reconnectNumpad(data || []))

    const device = findNumpadDevice(
        saved,
        devices.map((a) => a.path || "")
    )
    if (device !== saved) special.update((a) => ({ ...a, numpad: { ...a.numpad, device } }))
}

export function initNumpadGuard() {
    window.addEventListener("keydown", guard.keydown, true)
}

export function receivedNumpad(data: number[]) {
    if (isNumpadBackspace(data)) guard.numpadBackspace()

    const action = getNumpadFunction(data)
    if (!action) return

    const targets = getNumpadTargets(get(special).numpad?.target, get(linkStatus).state === "connected")
    if (targets.here) runNumpadAction(action)
    if (targets.other) toLinked("NUMPAD", { action })
}

// also used for a key pressed on the numpad of the linked computer
export function runNumpadAction(action: NumpadFunction) {
    // any key keeps the stage from syncing back
    stageRequests.touch()

    if (action.type === "menu") toggleStageMenuAction()
    // "previous" returns the stage to what is on the main screen
    else if (action.type === "previous") stageSync()
    else if (action.type === "next") stageNext()
    else if (action.type === "peek") {
        peekStanzaAction({ key: action.key }, "numpad")
        if (get(showStanzaMenu)) toggleStageMenuAction(false)
    }
}
