<!-- Live Sermon: draws the animation of a slide. Also used by the camera page of the controller, so it does not use anything from the app -->
<!-- Nothing is shown until all pictures and the font are ready, or if anything fails. The normal slide is always under this. -->

<script lang="ts">
    import { onDestroy } from "svelte"
    import { cubicInOut } from "svelte/easing"
    import { fade, fly } from "svelte/transition"
    import { SERMON_BOXES, type SermonAnimation, type SermonTheme } from "../../../../common/sermonFile"
    import { getCameraBox, getLayoutOrder, getSermonLayout, getWayOut, isSermonLayout, isTextLayout, SERMON_MOVE, type SermonCamera, type SermonLayout, type SermonLayoutChoice, type SermonLayoutId } from "../../../../common/sermonLayouts"
    import type { Show, Slide } from "../../../../types/Show"
    import { fitsInPlace, getLineHtml, getSermonHtml, SERMON_FORMS } from "./sermonScene"
    import { getDataUrl, getSermonFont } from "./sermonFonts"
    import { SermonPlayer } from "./sermonPlayer"
    import { getFrameHtml } from "../../../../common/sermonFrame"

    export let sermon: NonNullable<Show["sermon"]>
    export let slide: Slide["sermon"] | undefined
    export let choice: SermonLayoutChoice | undefined = undefined
    export let getUrl: (name: string) => string | Promise<string>
    // the same time as the slide under it, so that is not seen when both are cleared
    export let fadeDuration = 0
    // for the previews of the layouts: no movement, and a sample picture of the camera
    export let still = false
    // sample pictures of the cameras, never on a real output
    export let samples = false
    export let onFailed: (() => void) | null = null
    export let onReady: (() => void) | null = null
    export let onShown: ((layout: SermonLayoutId | "art" | null) => void) | null = null

    const LOAD_LIMIT = 8000
    const RETRIES = 3

    let width = 0
    let height = 0
    let textElem: HTMLElement | undefined
    let ready = false
    let visible = false
    let destroyed = false

    $: theme = sermon.theme
    // set when a slide is drawn, so everything changes at the same time
    let layoutId: SermonLayoutId = "text"
    let art: Extract<SermonAnimation, { type: "art" }> | null = null
    let boxes = getBoxes("text", sermon.theme)
    let camera: SermonCamera | undefined
    let plain = false
    $: animation = slide?.animation
    let urls: { [name: string]: string } = {}
    $: src = (name: string) => urls[name] || ""

    // The normal slide is never seen before its animation: the background covers it until the animation is ready.
    // Not for long, as the normal slide is better than no words.
    const COVER_LIMIT = 3000
    let covering = false
    let gaveUp = false
    let coverTimeout: NodeJS.Timeout | null = null
    $: startCover(JSON.stringify([slide?.animation ? slide : null, choice]))

    function startCover(_slideKey: string) {
        gaveUp = false
        updateCover()
    }

    function updateCover() {
        const isCamera = !!choice && isSermonLayout(choice) && !!getSermonLayout(choice).plain
        const needed = (!!slide?.animation || isCamera) && !visible && !gaveUp
        if (needed === covering) return
        covering = needed
        if (coverTimeout) clearTimeout(coverTimeout)
        coverTimeout = needed ? setTimeout(showNormal, COVER_LIMIT) : null
    }

    function showNormal() {
        gaveUp = true
        updateCover()
    }

    // only load again when the sermon is different
    $: sermonKey = JSON.stringify(sermon)
    let fontName = ""
    let missing = new Set<string>()
    let retryTimeout: NodeJS.Timeout | null = null
    // the slides that are a page of their own, and the pictures they use
    let pages: { [name: string]: string } = {}
    let fontData = ""
    let player: SermonPlayer | null = null
    const isPage = (name: string) => /\.html$/i.test(name)
    $: load(sermonKey)

    // the element is made again when everything has been loaded again
    function frames(elem: HTMLElement) {
        const made = new SermonPlayer(elem, () => {
            visible = false
            showNormal()
            setShown()
        })
        player = made
        return {
            destroy() {
                made.destroy()
                if (player === made) player = null
            }
        }
    }

    async function load(key: string, attempt = 0) {
        if (retryTimeout) clearTimeout(retryTimeout)
        retryTimeout = null
        ready = false
        visible = false
        setShown()
        shownKey = ""
        art = null
        scenes = []
        files = new Map()
        loaded = new Set()
        missing = new Set()
        pages = {}

        try {
            // all slides need these, the title pictures are only needed by their own slide
            // first, as it covers the normal slide
            await loadUrl(theme.background)
            const shared = [theme.background, theme.subject, theme.title].filter((name): name is string => !!name)
            const others = Object.keys(sermon.files).filter((name) => ![theme.font, ...shared, ...Object.values(theme.cameras || {})].includes(name))
            const cameras = samples || still ? Object.values(theme.cameras || {}) : []
            const font = loadUrl(theme.font).then((url) => getSermonFont(url))
            let newFont = ""
            const pageFont = others.some(isPage) ? loadUrl(theme.font).then(async (url) => (newFont = await getDataUrl(url))) : null
            // only what the slide of now needs, the other slides come after it
            const loading = Promise.all([font, pageFont, ...cameras.map((name) => loadUrl(name).catch(() => "")), ...shared.map(loadPicture), ...getSlideFiles(slide).map(loadFile)])
            await Promise.race([loading, new Promise((_, reject) => setTimeout(() => reject(new Error("Loading took too long")), LOAD_LIMIT))])
            if (destroyed || key !== sermonKey) return

            fontName = await font
            fontData = newFont
            ready = true
            onReady?.()

            for (const name of others) {
                await loadFile(name)
                if (destroyed || key !== sermonKey) return
            }
            if (missing.size) console.error("Live Sermon files could not be loaded:", [...missing])
        } catch (err) {
            if (destroyed || key !== sermonKey) return
            console.error("Live Sermon animations are off, the normal slides are shown:", err)
            showNormal()
            if (attempt === 0) onFailed?.()
            if (attempt < RETRIES) retryTimeout = setTimeout(() => load(key, attempt + 1), 3000)
        }
    }

    // the files of the slides, each is loaded once
    let files = new Map<string, Promise<void>>()
    let loaded = new Set<string>()
    const getSlideFiles = (slide: Slide["sermon"] | undefined): string[] => {
        const animation = slide?.animation
        if (animation?.type === "html") return [animation.file, ...(animation.assets || [])]
        return animation?.type === "art" ? [animation.scene, ...animation.art.map((a) => a.file)] : []
    }
    function loadFile(name: string): Promise<void> {
        const known = files.get(name)
        if (known) return known

        // of the sermon that is loaded now
        const [isMissing, isLoaded, texts] = [missing, loaded, pages]
        const load = async () => {
            if (isPage(name)) texts[name] = await (await fetch(await loadUrl(name))).text()
            else await loadPicture(name)
        }
        const late = new Promise<never>((_, reject) => setTimeout(() => reject(new Error("Loading took too long")), LOAD_LIMIT))
        const loading = Promise.race([load(), late])
            .catch(() => void isMissing.add(name))
            .then(() => void isLoaded.add(name))
        files.set(name, loading)
        return loading
    }
    const showNow = () => !destroyed && ready && show(slide, choice)

    async function loadUrl(name: string) {
        const url = await getUrl(name)
        urls = { ...urls, [name]: url }
        return url
    }

    async function loadPicture(name: string) {
        const image = new Image()
        image.src = await loadUrl(name)
        await image.decode()
    }

    let shown: SermonLayoutId | "art" | null = null
    function setShown() {
        updateCover()
        const layout = visible ? (art ? "art" : layoutId) : null
        if (layout === shown) return
        shown = layout
        onShown?.(shown)
    }

    function getBoxes(id: SermonLayoutId, { boxes }: SermonTheme) {
        const { title, subject, text } = getSermonLayout(id) as SermonLayout
        const normal = boxes || SERMON_BOXES
        return { title: title || normal.title, subject: subject || normal.subject, text: id === "text" ? normal.text : text }
    }

    onDestroy(() => {
        destroyed = true
        visible = false
        setShown()
        if (retryTimeout) clearTimeout(retryTimeout)
        if (leaving) clearTimeout(leaving)
        if (coverTimeout) clearTimeout(coverTimeout)
    })

    // the scenes that have been shown, so they can fade
    let scenes: string[] = []

    let shownKey = ""
    let lastPoint = 0
    let sweep = 0
    let shownLayout: SermonLayoutId = "text"
    $: if (ready && textElem && player && width) show(slide, choice)

    function show(slide: Slide["sermon"] | undefined, choice: SermonLayoutChoice | undefined) {
        const key = JSON.stringify([slide || null, choice || "text"])
        if (key === shownKey) return

        const waitFor = getSlideFiles(slide).filter((name) => !loaded.has(name))
        if (waitFor.length) {
            Promise.all(waitFor.map(loadFile)).then(showNow)
            return
        }

        const previous = shownKey ? JSON.parse(shownKey)[0] : null
        shownKey = key

        if (slide?.animation?.type === "html") {
            const order = getLayoutOrder(choice, slide.chosen || slide.shot)
            // a camera without text needs no page
            if (isTextLayout(order[0])) {
                showPage(slide, order.filter(isTextLayout), key)
                return
            }
        }
        player?.leave(!visible)

        try {
            const held = choice && isSermonLayout(choice) && getSermonLayout(choice).plain ? choice : null
            if (held) showCamera(held)
            visible = !!held || (!!slide?.animation && draw(slide, previous))
            if (!visible) gaveUp = true
        } catch (err) {
            console.error("Live Sermon animation failed, the normal slide is shown:", err)
            visible = false
            gaveUp = true
        }
        setShown()
    }

    // a camera without the slide is also shown when the slide has no animation
    function showCamera(id: SermonLayoutId) {
        art = null
        lastPoint = 0
        clearText(textElem!)
        useLayout(id)
    }

    // what was shown stays until the next page is ready
    async function showPage(slide: NonNullable<Slide["sermon"]>, order: SermonLayoutId[], key: string) {
        const animation = slide.animation as Extract<SermonAnimation, { type: "html" }>
        let id: SermonLayoutId | null | undefined = null

        try {
            if (![animation.file, ...(animation.assets || [])].some((name) => missing.has(name))) {
                const assets = Object.fromEntries(await Promise.all((animation.assets || []).map(async (name) => [name, await getDataUrl(urls[name])])))
                if (key !== shownKey || !player) return
                const page = getFrameHtml({ html: pages[animation.file], font: fontData, colors: theme.colors, assets })
                const areas = order.map((id) => ({ id, area: getBoxes(id, theme).text! }))
                id = await player.show({ page, text: slide.text, verse: animation.verse, areas, still })
            }
        } catch (err) {
            console.error("Live Sermon animation failed, the normal slide is shown:", err)
        }
        if (id === undefined || key !== shownKey || destroyed) return

        if (id) {
            art = null
            lastPoint = 0
            if (textElem) clearText(textElem)
            useLayout(id)
        } else {
            player?.leave(true)
            gaveUp = true
        }
        visible = !!id
        setShown()
    }

    // the title and the subject go to the other side without being seen over the words
    const FAR = 300
    let pageElem: HTMLElement | undefined
    function hideOnTheWay(from: { title: number[]; subject: number[] }, to: { title: number[]; subject: number[] }) {
        if (still || !visible || art || plain) return
        if (Math.max(Math.abs(from.title[0] - to.title[0]), Math.abs(from.subject[0] - to.subject[0])) < FAR) return
        pageElem?.querySelectorAll(".corner").forEach((elem) => elem.animate([{ opacity: 1 }, { opacity: 0, offset: 0.25 }, { opacity: 0, offset: 0.7 }, { opacity: 1 }], SERMON_MOVE * 1000))
    }

    function useLayout(id: SermonLayoutId) {
        const layout = getSermonLayout(id)
        const newBoxes = getBoxes(id, theme)
        if (!layout.plain) hideOnTheWay(boxes, newBoxes)
        layoutId = shownLayout = id
        boxes = newBoxes
        camera = layout.camera
        plain = !!layout.plain
    }

    function draw(slide: NonNullable<Slide["sermon"]>, previous: Slide["sermon"] | null): boolean {
        const elem = textElem!
        const animation = slide.animation!

        const order = getLayoutOrder(choice, slide.chosen || slide.shot)

        if (animation.type === "art") {
            lastPoint = 0
            clearText(elem)
            // a full camera can be chosen for a title slide as well
            art = isTextLayout(order[0]) ? animation : null
            if (art && [art.scene, ...art.art.map((a) => a.file)].some((name) => missing.has(name))) return false
            if (art && !scenes.includes(art.scene)) scenes = [...scenes, art.scene]
            useLayout(art ? "text" : order[0])
            if (art) camera = undefined
            if (art?.sweep && !still) sweep++
            return true
        }

        art = null
        for (const id of order) {
            const { text } = getBoxes(id, theme)
            // only the camera, the title and the subject
            if (text) {
                if (elem.classList.contains("leaving")) elem.innerHTML = ""
                keepText(elem)
                elem.style.cssText = place(text)
                if (!drawText(id, slide, previous)) continue
            } else {
                clearText(elem)
            }

            useLayout(id)
            return true
        }

        // no room at full size: the normal slide is better than small text
        elem.innerHTML = ""
        console.warn("Live Sermon: the text does not fit, the normal slide is shown")
        return false
    }

    // the words go out first when the camera takes the screen
    let leaving: NodeJS.Timeout | null = null
    function clearText(elem: HTMLElement) {
        if (still || !elem.innerHTML) {
            elem.innerHTML = ""
            return
        }
        elem.classList.add("leaving")
        if (leaving) clearTimeout(leaving)
        leaving = setTimeout(() => (elem.innerHTML = ""), 400)
    }
    function keepText(elem: HTMLElement) {
        if (leaving) clearTimeout(leaving)
        leaving = null
        elem.classList.remove("leaving")
    }

    function drawText(id: SermonLayoutId, slide: NonNullable<Slide["sermon"]>, previous: Slide["sermon"] | null): boolean {
        const elem = textElem!
        const animation = slide.animation!

        if (id === "line") return fill(elem, getLineHtml(slide))

        // the cards stay, only the light moves
        const before = previous?.animation
        if (animation.type === "list" && before?.type === "list" && before.id === animation.id && id === shownLayout && elem.querySelector(".ls")) {
            elem.querySelectorAll(".ls > .cd").forEach((card, i) => {
                card.classList.toggle("g", i === animation.at)
                card.classList.toggle("q", i !== animation.at)
            })
            return true
        }

        for (let form = 0; form < SERMON_FORMS; form++) {
            const html = getSermonHtml(slide, form, lastPoint)
            if (html === null || !fill(elem, html)) continue

            lastPoint = animation.type === "timeline" ? animation.at : 0
            return true
        }

        return false
    }

    function fill(elem: HTMLElement, html: string): boolean {
        elem.classList.add("measure")
        elem.innerHTML = html
        const fits = fitsInPlace(elem)
        elem.classList.remove("measure")
        return fits
    }

    $: colors = Object.entries(theme.colors || {})
        .map(([key, value]) => `--${key}:${value};`)
        .join("")
    // another camera comes from the side, and the one before it leaves, just like in the switcher
    const aside = (_elem: HTMLElement, camera: SermonCamera) => ({ duration: still ? 0 : SERMON_MOVE * 1000, easing: cubicInOut, css: (_t: number, u: number) => `transform: translateX(${u * getWayOut(getCameraBox(camera))}px)` })
    const place = (box: number[]) => `left:${box[0]}px;top:${box[1]}px;width:${box[2]}px;${box[3] ? `height:${box[3]}px;` : ""}`
</script>

<div class="sermon" class:visible class:covering class:still bind:clientWidth={width} bind:clientHeight={height} out:fade={{ duration: fadeDuration }} data-sermon={visible ? animation?.type : "off"}>
    {#if covering && !ready && src(theme.background)}<img class="cover" src={src(theme.background)} alt="" />{/if}
    {#if ready}
        <div class="page" bind:this={pageElem} style="{colors}--move: {SERMON_MOVE}s;transform: translate(-50%, -50%) scale({Math.min(width / 1920, height / 1080)});font-family: '{fontName}';">
            <img class="full" src={src(theme.background)} alt="" />

            {#if sweep}
                {#key sweep}
                    <div class="sweep"><i /><i /><i /></div>
                {/key}
            {/if}

            {#each scenes as name (name)}
                <img class="full scene" class:on={art?.scene === name} src={src(name)} alt="" />
            {/each}

            {#if theme.subject}<img class="corner" class:off={!!art || plain} style={place(boxes.subject)} src={src(theme.subject)} alt="" />{/if}
            {#if theme.title}<img class="corner" class:off={!!art || plain} style={place(boxes.title)} src={src(theme.title)} alt="" />{/if}

            <!-- a key for each slide and picture, so the old pictures go out when another slide comes -->
            {#each (art?.art || []).map((picture, i) => ({ ...picture, i, key: `${shownKey}_${i}` })) as { file, x, y, w, i, key } (key)}
                <!-- its own element, as going out would stop the animation that shows the picture -->
                <div class="place" out:fly|local={{ x: -120, duration: still ? 0 : 400 }} style={place([x, y, w])}><img class="art" style="--i:{450 + i * 380};" src={src(file)} alt="" /></div>
            {/each}

            <div class="text" bind:this={textElem} />
            <div class="frames" use:frames />
            {#each camera ? [camera] : [] as camera (camera.camera)}
                {@const box = getCameraBox(camera)}
                <!-- the switcher puts the camera here -->
                <div class="camera" transition:aside|local={camera} style={place([box.left, box.top, box.width, box.height])}>
                    {#if (still || samples) && theme.cameras?.[camera.camera]}
                        <img src={src(theme.cameras[camera.camera])} style="width: {1920 * camera.scale}px;left: {-camera.from[0] * camera.scale}px;top: {-camera.from[1] * camera.scale}px;" alt="" />
                    {:else if still || samples}
                        <span>Camera {camera.camera}</span>
                    {/if}
                </div>
            {/each}
        </div>
    {/if}
</div>

<style>
    .sermon {
        position: absolute;
        inset: 0;
        overflow: hidden;
        background: black;
        opacity: 0;
        transition: opacity 0.2s;
        pointer-events: none;
    }
    .sermon.visible {
        opacity: 1;
    }

    .sermon.covering {
        opacity: 1;
        transition: none;
    }
    .cover {
        position: absolute;
        width: 100%;
        height: 100%;
        object-fit: contain;
    }

    .page {
        --ink: #261c16;
        --soft: #5a4738;
        --key: #a35c0c;
        --mark: #e9b8668c;
        --mute: #7a6655;
        --card: #fffaf1d9;
        --line: #e9c998;
        --accent: #b06a16;
        --on: #ffffff;
        --cream: #fffaf1;

        position: absolute;
        left: 50%;
        top: 50%;
        width: 1920px;
        height: 1080px;
        overflow: hidden;
        color: var(--ink);
        text-align: start;
        text-shadow: none;
    }

    .page img {
        position: absolute;
    }
    .full {
        inset: 0;
        width: 1920px;
        height: 1080px;
        object-fit: cover;
    }
    .scene {
        opacity: 0;
        transform: scale(1.07);
        transform-origin: 86% 70%;
        transition:
            opacity 0.45s,
            transform 0s 0.45s;
    }
    .scene.on {
        opacity: 1;
        transform: none;
        transition:
            opacity 0.8s 0.25s,
            transform 7s cubic-bezier(0.16, 1, 0.3, 1) 0.1s;
    }
    .corner {
        transition:
            opacity 0.4s,
            left var(--move) cubic-bezier(0.65, 0, 0.35, 1),
            top var(--move) cubic-bezier(0.65, 0, 0.35, 1),
            width var(--move) cubic-bezier(0.65, 0, 0.35, 1);
    }
    .camera {
        position: absolute;
        overflow: hidden;
        outline: 5px solid var(--accent);
        transition-property: left, top, width, height;
        transition-duration: var(--move);
        transition-timing-function: cubic-bezier(0.65, 0, 0.35, 1);
    }
    .camera span {
        position: absolute;
        inset: 0;
        display: grid;
        place-items: center;
        font-size: 44px;
        color: #ffffff;
        background: #20303f;
    }
    .corner.off {
        opacity: 0;
    }
    .place {
        position: absolute;
    }
    .place .art {
        position: static;
        display: block;
        width: 100%;
        clip-path: inset(-5% 100% -5% 0);
        animation: sermon-wipe 1.3s cubic-bezier(0.65, 0, 0.2, 1) calc(var(--i) * 1ms) forwards;
    }

    .sweep {
        position: absolute;
        inset: 0;
    }
    .sweep i {
        position: absolute;
        left: -10%;
        width: 120%;
        height: 36%;
        transform: translateX(-110%) skewX(-14deg);
        animation: sweep 1.25s cubic-bezier(0.7, 0, 0.25, 1);
    }
    .sweep i:nth-child(1) {
        top: -2%;
        background: var(--line);
    }
    .sweep i:nth-child(2) {
        top: 32%;
        background: var(--key);
        animation-delay: 0.09s;
    }
    .sweep i:nth-child(3) {
        top: 66%;
        background: var(--accent);
        animation-delay: 0.18s;
    }

    .frames {
        position: absolute;
        inset: 0;
    }

    .text {
        position: absolute;
        display: flex;
        flex-direction: column;
        justify-content: center;
    }
    .text:global(.leaving) {
        opacity: 0;
        transform: translateX(-120px);
        transition:
            opacity 0.35s ease-in,
            transform 0.4s ease-in;
    }
    .text :global(p) {
        margin: 0;
        overflow: visible;
        white-space: normal;
        font-size: 64px;
        line-height: 1.27;
    }
    .text :global(.e2) {
        color: var(--soft);
        margin-top: 16px;
    }
    .text :global(.big) {
        font-size: 78px;
        line-height: 1.25;
    }
    .text :global(.verse) {
        font-size: 70px;
        line-height: 1.3;
    }
    .text :global(.ref) {
        align-self: flex-start;
        font-size: 48px;
        line-height: 1.2;
        padding: 12px 38px 12px 30px;
        margin-bottom: 26px;
        border-radius: 0 34px 34px 0;
        background: var(--accent);
        color: var(--on);
        clip-path: inset(0 100% 0 0);
        animation: sermon-wipe 0.8s 0.2s forwards;
    }
    .text :global(.key) {
        color: var(--key);
    }
    .text :global(.dim) {
        color: var(--mute);
    }

    .text :global(.w) {
        display: inline-block;
        opacity: 0;
        animation: sermon-up 0.7s cubic-bezier(0.16, 1, 0.3, 1) calc(var(--i) * 1ms) forwards;
    }
    .text :global(.k) {
        color: var(--key);
        background: linear-gradient(var(--mark), var(--mark)) 0 90% / 0 0.24em no-repeat;
        animation: sermon-mark 0.9s cubic-bezier(0.65, 0, 0.2, 1) calc(var(--i) * 1ms) forwards;
    }
    .text :global(.pop) {
        animation: sermon-pop 0.7s cubic-bezier(0.16, 1, 0.3, 1) calc(var(--i) * 1ms) both;
    }
    .text :global(.rise) {
        animation: sermon-rise 0.8s cubic-bezier(0.16, 1, 0.3, 1) calc(var(--i) * 1ms) both;
    }
    .text :global(.op) {
        animation: sermon-open 0.9s cubic-bezier(0.16, 1, 0.3, 1) calc(var(--i) * 1ms) both;
    }

    /* cards */
    .text :global(.cd) {
        position: relative;
        flex: none;
        border-radius: 28px;
        border: 3px solid var(--line);
        background: var(--card);
        padding: 26px 34px 30px;
    }
    .text :global(.cd.q p) {
        color: var(--mute);
    }
    .text :global(.cd.g) {
        background: var(--accent);
        border-color: var(--accent);
        color: var(--on);
    }
    .text :global(.cd.g .e2) {
        color: var(--on);
    }
    .text :global(.cd.ro) {
        display: grid;
        grid-template-columns: 116px minmax(0, 1fr);
        gap: 30px;
        align-items: center;
    }
    .text :global(.cd.co) {
        padding-top: 58px;
    }
    .text :global(.cd.one) {
        padding: 18px 28px 22px;
    }
    .text :global(.cd.one.ti) {
        padding-top: 46px;
    }
    .text :global(.ic) {
        position: relative;
        width: 116px;
        height: 116px;
        border-radius: 50%;
        background: var(--accent);
        color: var(--on);
        display: grid;
        place-items: center;
        font-size: 58px;
    }
    .text :global(.ic svg) {
        width: 68px;
    }
    .text :global(.cd.q .ic) {
        background: var(--line);
        color: var(--mute);
    }
    .text :global(.cd.g .ic) {
        background: var(--on);
        color: var(--accent);
    }
    .text :global(.cd.co > .ic),
    .text :global(.cd.one > .ic) {
        position: absolute;
        left: 30px;
        top: -44px;
        width: 88px;
        height: 88px;
        border: 5px solid var(--cream);
    }
    .text :global(.cd.co > .ic svg),
    .text :global(.cd.one > .ic svg) {
        width: 48px;
    }
    .text :global(svg) {
        stroke: currentColor;
        stroke-width: 3.6;
        fill: none;
        stroke-linecap: round;
        stroke-linejoin: round;
    }
    .text :global(svg path) {
        stroke-dasharray: 1;
        stroke-dashoffset: 1;
        animation: sermon-line 0.8s ease-out calc(var(--i) * 1ms) forwards;
    }
    .text :global(.ch) {
        position: relative;
        z-index: 2;
        height: 34px;
    }
    .text :global(.co2 .ch) {
        height: 66px;
    }
    .text :global(.ch span) {
        position: absolute;
        left: 50%;
        top: -20px;
        margin-left: -37px;
        width: 74px;
        height: 74px;
        border-radius: 50%;
        border: 4px solid var(--accent);
        background: var(--on);
        color: var(--accent);
        display: grid;
        place-items: center;
    }
    .text :global(.co2 .ch span) {
        top: -14px;
    }
    .text :global(.ch svg) {
        width: 40px;
    }

    /* list */
    .text :global(.ls .cd) {
        margin-bottom: 20px;
        transform-origin: 0 50%;
        transition:
            background 0.8s,
            border-color 0.8s,
            color 0.8s;
    }
    .text :global(.ls .cd:last-child) {
        margin: 0;
    }
    .text :global(.ls .e2) {
        margin-top: 2px;
    }

    /* timeline */
    .text :global(.tl) {
        position: relative;
        flex: none;
        height: 136px;
        margin: 0 90px 26px 78px;
    }
    .text :global(.tl::before),
    .text :global(.tl i) {
        content: "";
        position: absolute;
        left: 0;
        top: 64px;
        width: 100%;
        height: 8px;
        background: var(--line);
    }
    .text :global(.tl i) {
        background: var(--accent);
        transform: scaleX(var(--b));
        transform-origin: 0 50%;
        animation: sermon-travel 1.2s cubic-bezier(0.65, 0, 0.2, 1) 0.35s both;
    }
    .text :global(.tl b) {
        position: absolute;
        top: 18px;
        width: 120px;
        height: 100px;
        margin-left: -60px;
        border-radius: 50px;
        border: 5px solid var(--accent);
        background: var(--cream);
        color: var(--accent);
        display: grid;
        place-items: center;
        font-size: 48px;
        font-weight: normal;
    }
    .text :global(.tl b.on) {
        top: 0;
        width: 176px;
        height: 136px;
        margin-left: -88px;
        border-radius: 68px;
        font-size: 70px;
        background: var(--accent);
        color: var(--on);
        animation: sermon-arrive 0.8s cubic-bezier(0.16, 1, 0.3, 1) 1.05s both;
    }

    .still,
    .still :global(*) {
        animation-duration: 0s !important;
        animation-delay: 0s !important;
        transition: none !important;
    }

    .text:global(.measure) :global(*) {
        animation: none !important;
        transition: none !important;
        transform: none !important;
    }

    /* used by the elements made in sermonScene.ts as well */
    @keyframes -global-sermon-wipe {
        to {
            clip-path: inset(-5% -2% -5% 0);
        }
    }
    @keyframes -global-sermon-up {
        from {
            opacity: 0;
            transform: translateY(0.5em);
        }
        to {
            opacity: 1;
            transform: none;
        }
    }
    @keyframes -global-sermon-mark {
        to {
            background-size: 100% 0.24em;
        }
    }
    @keyframes -global-sermon-pop {
        from {
            opacity: 0;
            transform: scale(0.4);
        }
    }
    @keyframes -global-sermon-rise {
        from {
            opacity: 0;
            transform: translateY(50px);
        }
    }
    @keyframes -global-sermon-open {
        from {
            clip-path: inset(0 100% 0 0 round 28px);
        }
        to {
            clip-path: inset(0 0 0 0 round 28px);
        }
    }
    @keyframes -global-sermon-line {
        to {
            stroke-dashoffset: 0;
        }
    }
    @keyframes -global-sermon-travel {
        from {
            transform: scaleX(var(--f));
        }
    }
    @keyframes -global-sermon-arrive {
        from {
            transform: scale(0.72);
            background: var(--cream);
            color: var(--accent);
        }
    }
    @keyframes sweep {
        45%,
        55% {
            transform: translateX(0) skewX(-14deg);
        }
        to {
            transform: translateX(115%) skewX(-14deg);
        }
    }
</style>
