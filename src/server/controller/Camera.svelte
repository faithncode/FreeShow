<!-- For the person at the switcher: the slide on the stream, and all camera shots -->

<script lang="ts">
    import { onDestroy } from "svelte"
    import type { Socket } from "socket.io-client"
    import { isTextLayout, SERMON_LAYOUTS, type SermonLayout, type SermonLayoutId } from "../../common/sermonLayouts"
    import SermonPage from "../../frontend/components/output/layers/SermonPage.svelte"
    import type { SermonControl } from "../../types/SermonControl"

    document.title = "Cameras"
    // the other controller page uses the same style file
    document.documentElement.classList.add("camera")

    const layouts = SERMON_LAYOUTS as { [id: string]: SermonLayout }
    const ids = Object.keys(layouts) as SermonLayoutId[]
    const plain = ids.filter((id) => layouts[id].plain)
    const full = ids.filter((id) => !layouts[id].plain && !isTextLayout(id))
    const withText = ids.filter((id) => isTextLayout(id))

    let state: SermonControl | null = null
    let connected = true
    let keep = false

    export let socket: Socket
    const send = (channel: string, data: any = null) => socket.emit("CONTROLLER", { channel, data })
    const lost = () => {
        connected = false
        // these answers do not come any more
        Object.values(waiting).forEach((done) => done(""))
    }
    socket.on("disconnect", lost)
    send("SERMON")

    // FILES

    const files = new Map<string, Promise<string>>()
    const waiting: { [key: string]: (url: string) => void } = {}
    function getUrl(name: string): Promise<string> {
        const showId = state?.showId || ""
        const key = `${showId}/${name}`
        let file = files.get(key)
        if (!file) {
            file = new Promise((resolve, reject) => {
                waiting[key] = (url) => {
                    if (url) return resolve(url)
                    files.delete(key)
                    reject(new Error(`No file: ${name}`))
                }
            })
            files.set(key, file)
            send("SERMON_FILE", { showId, name })
        }
        return file
    }

    let sermonKey = ""
    let sermon: SermonControl["sermon"] = null
    let shown: { [id: string]: string | null } = {}
    let slideKey = ""

    socket.on("CONTROLLER", receive)
    onDestroy(() => {
        socket.off("disconnect", lost)
        socket.off("CONTROLLER", receive)
    })

    function receive(msg: any) {
        // connected again, and the password has been given
        if (msg.channel === "ACCESS" && msg.data === "ok") {
            connected = true
            return send("SERMON")
        }
        if (msg.channel === "SERMON_FILE") return waiting[`${msg.data.showId}/${msg.data.name}`]?.(msg.data.url)
        if (msg.channel !== "SERMON") return

        state = msg.data
        // the same object while the sermon is the same, so nothing is loaded again
        const newKey = JSON.stringify([state?.showId, state?.sermon])
        if (newKey !== sermonKey) {
            sermonKey = newKey
            sermon = state?.sermon || null
        }
        const newSlide = JSON.stringify(state?.slide?.text)
        if (newSlide !== slideKey) {
            slideKey = newSlide
            shown = {}
        }
    }

    $: isCamera = state?.mode === "camera"
    $: slide = state?.slide || null
    $: isTitle = slide?.animation?.type === "art"
    $: ready = connected && isCamera && !!slide && !!sermon
    $: planned = slide?.chosen || (isTitle ? "" : slide?.shot || "side")
    // a camera alone also works over a normal slide
    $: cameraReady = connected && isCamera && !!sermon && !!state?.number
    $: slideShots = [...full, ...(isTitle ? [] : withText)]
    $: current = state?.choice || "auto"
    $: title = getTitle(state)

    function getTitle(state: SermonControl | null) {
        if (!state) return ""
        if (state.shown === "art") return "Title slide"
        return state.shown ? layouts[state.shown]?.name || "" : ""
    }

    function choose(layout: SermonLayoutId | "auto") {
        if (layout === "auto" || layouts[layout].plain ? !cameraReady : !ready) return
        if (layout !== "auto" && noRoom(layout, shown)) return
        send("SERMON_LAYOUT", { layout, hold: layout === "auto" ? undefined : keep || !!layouts[layout].plain })
    }

    const noRoom = (id: string, shown: { [id: string]: string | null }) => id in shown && shown[id] !== null && shown[id] !== id

    function keydown(e: KeyboardEvent) {
        if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return
        if (e.key === "0" || e.key === "Escape") choose("auto")
        else if (plain[Number(e.key) - 1]) choose(plain[Number(e.key) - 1])
    }
</script>

<svelte:window on:keydown={keydown} />

<main>
    <header>
        <h1>{state?.name || "Cameras"}</h1>
        {#if state?.number}<p>Slide {state.number} of {state.count}</p>{/if}
        <button class="mode" class:on={isCamera} disabled={!connected || !state} on:click={() => send("SERMON_MODE", { mode: isCamera ? "normal" : "camera" })}>{isCamera ? "Back to normal" : "Turn camera shots on"}</button>
    </header>

    {#if !connected}
        <p class="note warn" role="status">Not connected to FreeShow. Trying again.</p>
    {:else if state && !isCamera}
        <p class="note" role="status">The stream shows the normal slides and overlay.</p>
    {:else if state && !slide}
        <p class="note" role="status">{state.number ? `This slide has no animation. ${state.hold ? "Your camera stays on." : "The normal slide is shown."}` : "No slide is shown."}</p>
    {/if}

    <section class="top">
        <div class="preview big">
            {#if sermon && isCamera}
                <SermonPage {sermon} slide={slide || undefined} choice={current} samples {getUrl} />
            {/if}
        </div>

        <div class="side">
            <p class="shot" aria-live="polite">{title || "No shot"}</p>
            <p class="info">{!cameraReady ? "" : current === "auto" ? "Planned for this slide" : state?.hold ? "Stays until you change it" : "Only for this slide"}</p>

            <button class="planned" class:active={cameraReady && current === "auto"} disabled={!cameraReady} on:click={() => choose("auto")}>
                Planned shot
                <small>{planned ? layouts[planned]?.name || "" : "Title slide"}</small>
            </button>

            <h2>Camera only</h2>
            <div class="cameras">
                {#each plain as id, i}
                    <button class="card" class:active={cameraReady && current === id} disabled={!cameraReady} on:click={() => choose(id)}>
                        <span class="preview">
                            {#if sermon?.theme.cameras?.[i + 1]}
                                {#await getUrl(sermon.theme.cameras[i + 1]) then url}<img src={url} alt="" />{:catch}<i />{/await}
                            {/if}
                        </span>
                        <span>Camera {i + 1}</span>
                    </button>
                {/each}
            </div>
        </div>
    </section>

    <section>
        <div class="heading">
            <h2>With the slide</h2>
            <label><input type="checkbox" bind:checked={keep} /> Keep my shot for the next slides</label>
        </div>
        <div class="shots">
            {#if sermon && slide}
                {#each slideShots as id (id)}
                    {@const full = noRoom(id, shown)}
                    <button class="card" class:active={ready && current === id} disabled={!ready || full} on:click={() => choose(id)}>
                        <span class="preview"><SermonPage {sermon} {slide} choice={id} still {getUrl} onShown={(layout) => (shown = { ...shown, [id]: layout })} /></span>
                        <span>{layouts[id].name}</span>
                        {#if full}<small>No room for the text</small>{/if}
                    </button>
                {/each}
            {/if}
        </div>
    </section>
</main>

<style>
    :global(html.camera *) {
        box-sizing: border-box;
        margin: 0;
        padding: 0;
    }
    :global(html.camera) {
        height: 100%;
        overflow: auto;
    }
    :global(html.camera body) {
        display: block;
        height: auto;
        min-height: 100%;
        user-select: none;
        background: #191923;
        color: #f0f0ff;
        font:
            16px/1.4 system-ui,
            sans-serif;
        overflow-y: auto;
        -webkit-tap-highlight-color: transparent;
    }

    main {
        max-width: 1500px;
        margin: auto;
        padding: 14px 18px 40px;
    }
    header {
        display: flex;
        align-items: center;
        gap: 16px;
        margin-bottom: 12px;
    }
    h1 {
        font-size: 20px;
        font-weight: 600;
    }
    h2 {
        font-size: 16px;
        font-weight: 600;
    }
    header p,
    .info,
    small {
        color: #a9adc0;
    }

    button {
        font: inherit;
        color: inherit;
        background: #2c303d;
        border: 0;
        border-radius: 8px;
        cursor: pointer;
        touch-action: manipulation;
    }
    button:hover:not(:disabled) {
        background: #3b4051;
    }
    button:focus-visible {
        outline: 3px solid white;
        outline-offset: 2px;
    }
    button:disabled {
        cursor: not-allowed;
        opacity: 0.4;
    }
    button.active {
        box-shadow: 0 0 0 4px #f0008c;
    }

    .mode {
        margin-inline-start: auto;
        min-height: 48px;
        padding: 10px 20px;
        font-weight: 600;
        background: #f0008c;
    }
    .mode.on {
        background: #2c303d;
    }

    .note {
        padding: 12px 16px;
        margin-bottom: 12px;
        border-radius: 8px;
        background: #2c303d;
    }
    .note.warn {
        background: #7a1531;
    }

    .top {
        display: grid;
        grid-template-columns: minmax(0, 1.7fr) minmax(300px, 1fr);
        gap: 20px;
        margin-bottom: 22px;
    }
    .preview {
        position: relative;
        display: block;
        aspect-ratio: 16 / 9;
        overflow: hidden;
        border-radius: 5px;
        background: #0e0e15;
    }
    .preview img {
        display: block;
        width: 100%;
        height: 100%;
        object-fit: cover;
    }
    .big {
        align-self: start;
    }

    .side {
        display: flex;
        flex-direction: column;
    }
    .shot {
        font-size: 30px;
        font-weight: 600;
        line-height: 1.2;
    }
    .info {
        min-height: 24px;
        margin-bottom: 12px;
    }
    .planned {
        padding: 14px 16px;
        margin-bottom: 18px;
        text-align: start;
        font-size: 18px;
        font-weight: 600;
    }
    .planned small {
        display: block;
        font-size: 15px;
        font-weight: 400;
    }
    .cameras {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 12px;
        margin-top: 10px;
    }

    .heading {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        margin-bottom: 10px;
    }
    label {
        display: flex;
        align-items: center;
        gap: 10px;
        min-height: 44px;
        cursor: pointer;
    }
    input {
        width: 22px;
        height: 22px;
        accent-color: #f0008c;
    }
    .shots {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
        gap: 14px;
    }
    .card {
        padding: 7px 7px 9px;
        text-align: start;
    }
    .card > span:not(.preview),
    .card small {
        display: block;
        padding: 7px 4px 0;
    }
    .card small {
        padding-top: 0;
    }

    @media (max-width: 820px) {
        main {
            padding: 10px 12px 30px;
        }
        header {
            flex-wrap: wrap;
            gap: 4px 12px;
        }
        .mode {
            margin: 6px 0 0;
            width: 100%;
        }
        .top {
            grid-template-columns: minmax(0, 1fr);
        }
        .shot {
            font-size: 24px;
        }
        .cameras {
            grid-template-columns: repeat(4, minmax(0, 1fr));
            gap: 8px;
        }
        .cameras .card {
            padding: 4px 4px 7px;
            font-size: 14px;
        }
        .shots {
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 10px;
        }
    }
</style>
