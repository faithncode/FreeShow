import type { LayoutRef } from "../../../types/Show"
import { joinStanzas } from "../../../common/stanza"
import { _show } from "../helpers/shows"

// the slides of a song, where those of the same stanza belong together
export function getSongRefs(showId: string, layoutId = ""): LayoutRef[] {
    if (!showId || showId === "temp") return []

    const layouts = _show(showId).get("layouts") || {}
    const refs =
        _show(showId)
            .layouts(layouts[layoutId] ? [layoutId] : "active")
            .ref()?.[0] || []
    return joinStanzas(refs, _show(showId).get("slides"))
}
