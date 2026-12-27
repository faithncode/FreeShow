<!-- Live Sermon on an output: the animation is drawn over the normal slide -->

<script lang="ts">
    import type { SermonLayoutChoice, SermonLayoutId } from "../../../../common/sermonLayouts"
    import { OUTPUT } from "../../../../types/Channels"
    import type { Show, Slide } from "../../../../types/Show"
    import { currentWindow } from "../../../stores"
    import { newToast } from "../../../utils/common"
    import { send } from "../../../utils/request"
    import { encodeFilePath } from "../../helpers/media"
    import SermonPage from "./SermonPage.svelte"

    export let sermon: NonNullable<Show["sermon"]>
    export let slide: Slide["sermon"] | undefined
    export let choice: SermonLayoutChoice | undefined = undefined
    export let outputId = ""
    // only the real output tells the main window what it shows, a preview can be hidden or closed at any time
    export let report = false
    export let fadeDuration = 0
    export let still = false
    export let onShown: ((layout: SermonLayoutId | "art" | null) => void) | null = null

    let shown: SermonLayoutId | "art" | null = null
    $: if (report) send(OUTPUT, ["SERMON_SHOWN_MAIN"], { id: outputId, layout: shown })

    function changed(layout: SermonLayoutId | "art" | null) {
        // not reactive while this is being removed
        if (report && layout === null) send(OUTPUT, ["SERMON_SHOWN_MAIN"], { id: outputId, layout })
        shown = layout
        onShown?.(layout)
    }

    const failed = () => outputId && $currentWindow === null && newToast("settings.sermon_failed")
</script>

<SermonPage {sermon} {slide} {choice} {fadeDuration} {still} samples={$currentWindow === null} getUrl={(name) => encodeFilePath(sermon.files[name]?.path || "")} onShown={changed} onFailed={failed} />
