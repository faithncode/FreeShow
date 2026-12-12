// What happens when a stanza is picked, set on each computer (pure logic, no app imports, so it can be tested)

// queue: waits in the "next unseen" box
// stage: current on stage until the main screen catches up or the stage is synced
// peek: current on stage for some seconds
// live: on the main screen of this computer
// alert: only tells the operators
// none: nothing more (only for the second press)
// off: picking a stanza does nothing at all (only for the first press)
export type PressAction = "queue" | "stage" | "peek" | "live" | "alert" | "none" | "off"
// app: the stanza buttons in FreeShow, phone: /stanza and /numpad, linked: picked on the linked computer
export type PressSource = "numpad" | "app" | "phone" | "linked"
export type PressSettings = { first: PressAction | "same"; second: PressAction; seconds: number }

export const FIRST_ACTIONS: PressAction[] = ["queue", "stage", "peek", "live", "alert", "off"]
export const SECOND_ACTIONS: PressAction[] = ["none", "stage", "peek", "live"]
// the linked computer can never change the main screen with this
export const LINKED_ACTIONS: (PressAction | "same")[] = ["same", "queue", "stage", "peek", "alert", "off"]

export const DEFAULT_SECONDS = 7
export const DEFAULT_IDLE_SECONDS = 20

const pick = <T>(value: any, allowed: T[], fallback: T): T => (allowed.includes(value) ? value : fallback)
export function getSeconds(value: any, fallback: number, min = 1, max = 60) {
    const seconds = Number(value)
    return value !== undefined && value !== null && value !== "" && seconds >= min && seconds <= max ? seconds : fallback
}

export function getPressSettings(special: any, source: PressSource): PressSettings {
    const saved = special?.stanzaPress?.[source] || {}
    // this was one setting for both the numpad and the phone before
    const usesOld = source === "numpad" || source === "phone"
    const seconds = getSeconds(saved.seconds, usesOld ? getSeconds(special?.stagePeekDuration, DEFAULT_SECONDS) : DEFAULT_SECONDS)

    if (source === "linked") return { first: pick(saved.first, LINKED_ACTIONS, "same"), second: "none", seconds }

    const first = pick(saved.first, FIRST_ACTIONS, usesOld && special?.stageRequestMode === "peek" ? "peek" : "queue")
    const second = pick(saved.second, SECOND_ACTIONS, source === "numpad" ? "none" : "stage")
    return { first, second, seconds }
}

export const getAlertSeconds = (special: any) => getSeconds(special?.stanzaPress?.alertSeconds, DEFAULT_SECONDS)
// 0 = the stage never goes back by itself
export const getIdleSeconds = (special: any) => getSeconds(special?.stanzaPress?.idleSeconds, DEFAULT_IDLE_SECONDS, 0, 600)

export type SentPress = { press?: any; seconds?: any }

export function getPress(special: any, source: PressSource, isRepeated: boolean, sent: SentPress = {}): { action: PressAction; seconds: number } {
    const settings = getPressSettings(special, source)
    if (settings.first === "off") return { action: "off", seconds: settings.seconds }
    if (source !== "linked") return { action: isRepeated ? settings.second : (settings.first as PressAction), seconds: settings.seconds }

    if (settings.first !== "same") return { action: settings.first, seconds: settings.seconds }
    const allowed = [...LINKED_ACTIONS, "none"].filter((a) => a !== "same" && a !== "off") as PressAction[]
    return { action: pick(sent.press, allowed, "queue"), seconds: getSeconds(sent.seconds, settings.seconds) }
}
