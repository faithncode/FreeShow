import type { Output } from "../../../types/Output"
import type { Show } from "../../../types/Show"
import type { StageLayout } from "../../../types/Stage"
import { lastAttemptedLayoutId, lastAttemptedPassword, openLayout, setError, translate } from "./helpers"
import { send } from "./socket"
import { _, _get, _set, _update, activeTimers, events, metronome, metronomeTimer, outputSlideCache, peekStanza, pressOff, progressData, stageContext, stageMessage, showStanzaMenu, stream, timeFormat, timers, variables } from "./stores"

export type ReceiverKey = keyof typeof receiver
export const receiver = {
    LAYOUTS: (data: { id: string; name: string; password: boolean }[]) => {
        _set("layouts", data)
        if (!data.length) return

        const urlParams = new URLSearchParams(window.location.search)
        const pwdQuery = urlParams.get("password") || ""
        const isNumpad = urlParams.has("numpad") || urlParams.has("singer") || urlParams.has("stanza") || urlParams.has("stanzas")

        if (data.length === 1) {
            openLayout(data[0].id, pwdQuery)
            return
        }

        const idQuery = urlParams.get("id")
        if (idQuery) {
            openLayout(idQuery, pwdQuery)
            return
        }

        const nameQuery = urlParams.get("name")
        if (nameQuery) {
            let matchingLayout = data.find((a) => a.name.replaceAll(" ", "").toLowerCase() === nameQuery.toLowerCase())
            if (matchingLayout) {
                openLayout(matchingLayout.id, pwdQuery)
                return
            }
        }

        const storedValue = localStorage.getItem("selectedLayout") || localStorage.getItem("show")
        if (storedValue) {
            openLayout(storedValue, pwdQuery)
            return
        }

        if (isNumpad && data.length) {
            const firstNonPwd = data.find((a) => !a.password) || data[0]
            openLayout(firstNonPwd.id, pwdQuery)
            return
        }
    },
    LAYOUT: (data: StageLayout & { id?: string }) => {
        if (data.disabled) {
            _set("selectedLayout", "")
            return
        }

        const id = data.id || _get("selectedLayout") || lastAttemptedLayoutId
        if (lastAttemptedPassword) {
            localStorage.setItem("password_" + id, lastAttemptedPassword)
            localStorage.setItem("password", lastAttemptedPassword)
        }

        _set("passwordRequiredLayout", null)
        _set("stageLayout", data)
    },
    SWITCH: (data: { id: string }) => openLayout(data.id),

    OUT: (data: Output) => {
        _set("output", data)

        let outputId = data?.id
        if (outputId) send("REQUEST_PROGRESS", { outputId })

        const slideId = data?.out?.slide?.id
        if (slideId && slideId !== "temp" && !_get("showsCache")?.[slideId]) {
            send("SHOW_DATA", { id: slideId })
        }
    },
    OUT_SLIDE_CACHE: (data: any) => outputSlideCache.set(data),
    BACKGROUND: (data: any) => _set("background", data),
    MEDIA: (data: any) => _update("media", data.path, data.value),

    SHOW_DATA: (data: { id: string; show: Show }) => {
        if (!data.id || !data.show) return
        _update("showsCache", data.id, data.show)
    },

    EVENTS: (data: any) => events.set(data),
    TIMERS: (data: any) => timers.set(data),
    VARIABLES: (data: any) => variables.set(data),
    ACTIVE_TIMERS: (data: any) => activeTimers.set(data),
    METRONOME: (data: any) => metronome.set(data),
    METRONOME_TIMER: (data: any) => metronomeTimer.set(data),
    REQUEST_PROGRESS: (data: any) => progressData.set(data),
    PEEK_STANZA: (data: any) => peekStanza.set(data),
    PRESS_OFF: (data: any) => pressOff.set(data),
    STAGE_CONTEXT: (data: any) => {
        stageContext.set(data)
        // the song is needed even when nothing is live
        if (data?.id && !_get("showsCache")?.[data.id]) send("SHOW_DATA", { id: data.id })
    },
    STAGE_MESSAGE: (data: any) => stageMessage.set(data),
    MENU_TOGGLE: (data: any) => showStanzaMenu.update((v) => (typeof data?.open === "boolean" ? data.open : !v)),
    DATA: (data: any) => {
        if (data.timeFormat) timeFormat.set(data.timeFormat)
    },

    // push-driven frames from the app - keyed per output id so multiple mirrored outputs don't clobber each other
    STREAM_FRAME: (data: any) => {
        if (!data?.id || !data.jpeg) return
        stream.update((a) => {
            a[data.id] = { jpeg: data.jpeg, size: data.size }
            return a
        })
    },

    ERROR: (data: any) => {
        const key = data?.key || ""
        if (key === "wrongPass") {
            setError(translate("remote.wrong_password") || "Wrong password")
            const layoutId = _get("selectedLayout") || lastAttemptedLayoutId
            const layoutsList = _get("layouts") || []
            const layoutObj = layoutsList.find((a) => a.id === layoutId)
            _set("passwordRequiredLayout", { id: layoutId, name: layoutObj?.name || "" })
            localStorage.removeItem("password")
            if (layoutId) localStorage.removeItem("password_" + layoutId)
        } else if (key === "overLimit") {
            setError(`${translate(`error.${key}`)} (${data?.max})`)
        } else {
            setError(key ? translate(`error.${key}`) : data)
        }
        _set("selectedLayout", "")
    },
    LANGUAGE: (data: any) => {
        _.dictionary.update((a) => {
            Object.keys(a).forEach((i) => {
                Object.keys(a[i] || {}).forEach((j) => {
                    if (data.strings[i]?.[j] && a[i]) a[i]![j] = data.strings[i][j]
                })
            })
            return a
        })
    }

    /////

    // "API:get_thumbnail": (data: any) => {
    //     if (!data.path || !data.thumbnail) return

    //     _update("mediaCache", data.path, data.thumbnail)
    // },
}
