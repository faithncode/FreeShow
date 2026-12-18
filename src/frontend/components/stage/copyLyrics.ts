// "Copy lyrics" in the right click menu of a song, in the library and in a project

import { get } from "svelte/store"
import { getCopyStanzas, getLyricsText, getTransliterationPrompt, type CopyStanza } from "../../../common/lyricsCopy"
import { showsCache } from "../../stores"
import { newToast } from "../../utils/common"
import { getStanzaShortcutKey } from "../actions/apiHelper"
import { loadShows } from "../helpers/setShow"
import { getSongRefs } from "./stanzaRefs"

export async function copyLyrics(showIds: string[], withPrompt: boolean) {
    // a song in the library might not be read from its file yet
    await loadShows(showIds)

    const stanzas: CopyStanza[] = showIds.flatMap((id) => {
        const refs = getSongRefs(id)
        return getCopyStanzas(refs, get(showsCache)[id]?.slides || {}, (index) => getStanzaShortcutKey(id, refs, index))
    })
    if (!stanzas.length) return newToast("empty.slides")

    const text = withPrompt ? getTransliterationPrompt(stanzas) : getLyricsText(stanzas, "original")
    navigator.clipboard.writeText(text).then(() => newToast("actions.copied"))
}
