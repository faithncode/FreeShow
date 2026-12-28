import { get } from "svelte/store"
import type { SermonLayoutId } from "../../../../common/sermonLayouts"
import { outputs, showsCache } from "../../../stores"
import { refreshOut } from "../../helpers/output"
import { getLayoutRef } from "../../helpers/show"
import { _show } from "../../helpers/shows"

// the camera shot of slides, empty is the planned one
export function setSlideShot(showId: string, slideIds: string[], shot: SermonLayoutId | "") {
    slideIds.forEach((slideId) => {
        const sermon = get(showsCache)[showId]?.slides?.[slideId]?.sermon
        if (!sermon) return
        const data = { ...sermon }
        if (shot) data.chosen = shot
        else delete data.chosen
        _show(showId).slides([slideId]).set({ key: "sermon", value: data })
    })

    // show it at once if the slide is on an output
    const ref = getLayoutRef(showId)
    const liveIds = Object.keys(get(outputs)).filter((id) => {
        const live = get(outputs)[id].sermonMode ? get(outputs)[id].out?.slide : null
        return live?.id === showId && slideIds.includes(ref[live.index ?? -1]?.id)
    })
    if (!liveIds.length) return
    // the new shot counts, not the one from the click
    outputs.update((a) => {
        liveIds.forEach((id) => delete a[id].sermonLayout)
        return a
    })
    refreshOut(liveIds)
}
