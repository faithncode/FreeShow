<!-- The designer makes one Live Sermon file from a finished presentation: Add, Check, Save -->

<script lang="ts">
    import { onDestroy, tick } from "svelte"
    import { getSermonColors } from "../../../../common/sermonColors"
    import { SERMON_EXTENSION, type SermonSourceFile } from "../../../../common/sermonFile"
    import { isTextLayout, SERMON_LAYOUTS, type SermonLayoutId } from "../../../../common/sermonLayouts"
    import { keepChoices, planShots, type DraftSlide } from "../../../../common/sermonSuggest"
    import { Main } from "../../../../types/IPC/Main"
    import { requestMain, sendMain } from "../../../IPC/main"
    import { activePopup, special } from "../../../stores"
    import MaterialFilePicker from "../../inputs/MaterialFilePicker.svelte"
    import SermonPage from "../../output/layers/SermonPage.svelte"
    import SlideOptions from "../../sermon/SlideOptions.svelte"
    import { getFileUrl, getSaveData, makeDraft, openDraft, sermonDraft, type SermonDraft } from "../../sermon/sermonDraft"

    const LONG = 120_000
    const KIND: { [kind: string]: string } = { title: "Title", verse: "Verse", thought: "One thought", compare: "Two halves", timeline: "Ages", list: "List", normal: "Normal" }

    let step: "add" | "check" | "save" = $sermonDraft ? "check" : "add"
    let working = ""
    let error = ""
    let index = 0
    let onlyCheck = false
    let shots = false
    let saved = ""

    $: draft = $sermonDraft
    $: slides = draft?.slides || []
    $: left = slides.filter((a) => a.check).length

    // the same object while the design is the same, so the pictures are not loaded for every change
    let sermon: { theme: SermonDraft["theme"]; files: { [name: string]: { path: string } } } | null = null
    let designKey: any = null
    $: if (draft && (draft.theme !== designKey?.theme || draft.files !== designKey?.files)) {
        designKey = { theme: draft.theme, files: draft.files }
        const used = new Set(draft.slides.flatMap(({ animation }) => (animation?.type === "art" ? [animation.scene, ...animation.art.map((a) => a.file)] : [])))
        const design = [draft.theme.background, draft.theme.font, draft.theme.subject, draft.theme.title, ...Object.values(draft.theme.cameras || {})]
        sermon = {
            theme: draft.theme,
            files: Object.fromEntries(
                Object.keys(draft.files)
                    .filter((name) => used.has(name) || design.includes(name))
                    .map((name) => [name, { path: name }])
            )
        }
    }
    const getUrl = (name: string) => getFileUrl($sermonDraft?.files || {}, name)

    // ADD

    let source: SermonSourceFile | null = null
    let sourcePath = ""

    async function open(path: string) {
        error = saved = ""
        working = "Reading the presentation"
        sourcePath = path
        source = await new Promise<SermonSourceFile | null>((resolve) => requestMain(Main.OPEN_SERMON_SOURCE, { path }, (a) => resolve(a || null), LONG))
        if (!source || source.error) {
            working = ""
            error = source?.error || "The file could not be read."
            source = null
            return
        }

        if (path.toLowerCase().endsWith(`.${SERMON_EXTENSION}`)) {
            const opened = openDraft(source, path)
            working = ""
            if (opened) await start(opened)
            else error = "This file has no animations, so there is nothing to change."
            return
        }
        await make(draft && draft.slides.length ? draft : null)
    }

    async function make(before: SermonDraft | null, options: { plain?: string; accent?: string } = {}) {
        if (!source) return
        working = "Suggesting the animations"
        const made = await makeDraft(source, { plain: options.plain ?? before?.plain ?? "", accent: options.accent ?? "" }).catch((err) => {
            console.error(err)
            return null
        })
        working = ""
        if (!made) {
            error = "No slides could be read from this presentation."
            return
        }

        if (before) {
            made.slides = keepChoices(before.slides, made.slides)
            // other shots are possible now
            if (!before.theme.subject !== !made.theme.subject) made.slides = made.slides.map(({ shot: _shot, ...slide }) => slide)
            made.title = before.title
            made.date = before.date
        }
        await start(made)
    }

    async function start(made: SermonDraft) {
        history = []
        index = Math.min(index, made.slides.length - 1)
        waiting = made.slides.some((a) => a.animation && a.kind !== "title" && !a.shot)
        if (waiting) working = "Planning the camera shots"
        sermonDraft.set(made)
    }

    async function changePlain(path: string) {
        if (!source) return
        error = ""
        await make(draft, { plain: path })
    }

    function changeAccent(accent: string) {
        sermonDraft.update((a) => a && { ...a, accent, theme: { ...a.theme, colors: getSermonColors(a.ink, accent) } })
    }

    function changeCamera(camera: number, path: string) {
        special.update((a) => ({ ...a, sermonCameras: { ...(a.sermonCameras || {}), [camera]: path } }))
        sermonDraft.update((a) => {
            if (!a) return a
            const name = `camera${camera}_${Date.now()}${path.slice(path.lastIndexOf(".")).toLowerCase()}`
            return { ...a, files: { ...a.files, [name]: { path } }, theme: { ...a.theme, cameras: { ...a.theme.cameras, [camera]: name } } }
        })
    }

    // SHOTS: measured with the page itself, so they are right on the stream as well

    let waiting = false
    let probe: { slide: DraftSlide; shot: SermonLayoutId } | null = null
    let probeShown: string | null = null
    let destroyed = false
    onDestroy(() => (destroyed = true))

    const PLANNED: SermonLayoutId[] = ["side", "sideL", "stand", "halfL", "half", "line"]
    async function plan() {
        if (!waiting || !$sermonDraft) return
        waiting = false

        const all = $sermonDraft.slides
        const room = new Set<string>()
        for (let i = 0; i < all.length; i++) {
            if (!all[i].animation || all[i].kind === "title") continue
            // the subject is still in the background, and text would cover it
            for (const shot of $sermonDraft?.theme.subject ? PLANNED : []) {
                probe = { slide: all[i], shot }
                await tick()
                if (destroyed) return
                if (probeShown === shot) room.add(`${i}_${shot}`)
            }
            if (i % 6 === 0) await new Promise((r) => setTimeout(r))
        }
        probe = null
        working = ""

        const planned = planShots(all, (slide, shot) => room.has(`${all.findIndex((a) => a.text === slide.text)}_${shot}`))
        sermonDraft.update((a) => a && { ...a, slides: a.slides.map((slide, i) => (slide.shot || !planned[i].shot ? slide : { ...slide, shot: planned[i].shot })) })
    }

    // CHECK

    let history: DraftSlide[][] = []
    function change(next: DraftSlide[]) {
        history = [...history.slice(-60), slides]
        saved = ""
        sermonDraft.update((a) => a && { ...a, slides: next })
    }
    function undo() {
        const before = history.pop()
        if (!before) return
        history = history
        sermonDraft.update((a) => a && { ...a, slides: before })
    }

    $: visible = slides.map((slide, i) => ({ slide, i })).filter(({ slide, i }) => !onlyCheck || slide.check || i === index)

    function select(i: number) {
        index = Math.max(0, Math.min(slides.length - 1, i))
        shots = false
        tick().then(() => document.querySelector(".make .item.active")?.scrollIntoView({ block: "nearest" }))
    }
    function move(by: number) {
        const at = visible.findIndex((a) => a.i === index)
        const next = visible[at + by]
        if (next) select(next.i)
    }
    function right() {
        if (slides[index].check) change(slides.map((a, i) => (i === index ? { ...a, check: false } : a)))
        const next = slides.findIndex((a, i) => i > index && (!onlyCheck || a.check))
        if (next >= 0) select(next)
    }

    function keydown(e: KeyboardEvent) {
        if (step !== "check" || !draft) return
        if ((e.target as HTMLElement)?.closest("input, select, textarea")) return
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") undo()
        else if (e.key === "ArrowDown" || e.key === "ArrowRight") move(1)
        else if (e.key === "ArrowUp" || e.key === "ArrowLeft") move(-1)
        else if (e.key === "Enter" && !(e.target as HTMLElement)?.closest("button:not(.item)")) right()
        else return
        e.preventDefault()
        e.stopPropagation()
    }

    // played again when something is changed
    $: current = slides[index]
    $: preview = current?.animation ? { text: current.text, animation: current.animation, shot: current.shot } : null

    let shown: { [shot: string]: string | null } = {}
    $: if (index !== undefined) shown = {}
    const shotIds = (Object.keys(SERMON_LAYOUTS) as SermonLayoutId[]).filter((id) => isTextLayout(id))
    $: possibleShots = shotIds.filter((id) => id === "text" || draft?.theme.subject)

    function chooseShot(shot: SermonLayoutId) {
        change(slides.map((a, i) => (i === index ? { ...a, shot } : a)))
        shots = false
    }

    // SAVE

    async function save() {
        if (!draft) return
        error = saved = ""
        working = "Saving"
        const result: any = await new Promise((resolve) => requestMain(Main.SAVE_SERMON, getSaveData($sermonDraft!), (a) => resolve(a), LONG))
        working = ""
        if (result?.path) saved = result.path
        else error = result?.error || "The file could not be saved."
    }

    function tryIt() {
        sendMain(Main.IMPORT_FILES, { id: "sermon", paths: [saved] })
        activePopup.set(null)
    }

    function startOver() {
        sermonDraft.set(null)
        source = null
        sourcePath = error = saved = ""
        index = 0
        history = []
        step = "add"
    }

    $: animated = slides.filter((a) => a.animation).length
    $: fileName = draft ? `${draft.title} ${draft.date}.${SERMON_EXTENSION}` : ""
    $: cameras = $special.sermonCameras || {}
</script>

<svelte:window on:keydown|capture={keydown} />

<div class="make">
    <header>
        <h2>Make Live Sermon file</h2>
        <nav>
            <button class:active={step === "add"} on:click={() => (step = "add")}>1. Add</button>
            <button class:active={step === "check"} disabled={!draft || !!working} on:click={() => (step = "check")}>2. Check{left ? ` (${left})` : ""}</button>
            <button class:active={step === "save"} disabled={!draft || !!working} on:click={() => (step = "save")}>3. Save</button>
        </nav>
        <button class="close" on:click={() => activePopup.set(null)}>Close</button>
    </header>

    {#if error}<p class="note error" role="alert">{error}</p>{/if}
    {#if working}<p class="note" role="status">{working}…</p>{/if}

    {#if step === "add"}
        <section class="add">
            <div>
                <MaterialFilePicker label="Presentation, or a file made before" value={sourcePath || draft?.presentation || ""} filter={{ name: "Presentation", extensions: ["pptx", SERMON_EXTENSION] }} on:change={(e) => e.detail && open(e.detail)} disabled={!!working} />
                <MaterialFilePicker label="Plain background, without the subject" value={draft?.plain || ""} filter={{ name: "Picture", extensions: ["jpg", "jpeg", "png"] }} on:change={(e) => e.detail && changePlain(e.detail)} disabled={!source || !!working} />
                <p class="help">With the plain background the subject is cut out, so it can stand beside the camera. Without it the slides are animated as well, but without a camera beside the text.</p>
                {#if draft?.message}<p class="note error">{draft.message}</p>{/if}

                {#if draft}
                    <label class="color">Main color <input type="color" value={draft.accent.slice(0, 7)} on:change={(e) => changeAccent(e.currentTarget.value)} /></label>
                {/if}

                <h3>Camera pictures</h3>
                <p class="help">Only for the previews. Add them once, they are kept for the next time.</p>
                <div class="cameras">
                    {#each [1, 2, 3, 4] as camera}
                        <MaterialFilePicker label="Camera {camera}" value={cameras[camera] || ""} filter={{ name: "Picture", extensions: ["jpg", "jpeg", "png", "webp"] }} on:change={(e) => e.detail && changeCamera(camera, e.detail)} />
                    {/each}
                </div>
            </div>

            <div>
                {#if draft && sermon && !working}
                    <div class="preview"><SermonPage {sermon} slide={slides.find((a) => a.kind !== "title" && a.animation)} choice="auto" samples {getUrl} /></div>
                    <p class="help">{slides.length} slides, {animated} animated.</p>
                    <button class="main" on:click={() => (step = "check")}>Check the slides</button>
                    <button on:click={startOver}>Start over</button>
                {/if}
            </div>
        </section>
    {:else if step === "check" && draft && sermon && current}
        <section class="check">
            <div class="list">
                <label><input type="checkbox" bind:checked={onlyCheck} /> Only slides to check</label>
                <div class="items">
                    {#each visible as { slide, i } (i)}
                        <button class="item" class:active={i === index} on:click={() => select(i)}>
                            <b>{i + 1}</b>
                            <span>{slide.text[0] || (slide.kind === "title" ? "Title pictures" : "Picture")}</span>
                            <small class:todo={slide.check}>{slide.check ? "Check" : KIND[slide.kind]}</small>
                        </button>
                    {/each}
                </div>
            </div>

            <div class="middle">
                {#if shots}
                    <div class="shots">
                        {#each possibleShots as id (id)}
                            {@const full = id in shown && shown[id] !== null && shown[id] !== id}
                            <button class="card" class:active={current.shot === id} disabled={full} on:click={() => chooseShot(id)}>
                                <div class="preview"><SermonPage {sermon} slide={preview || undefined} choice={id} still {getUrl} onShown={(layout) => (shown = { ...shown, [id]: layout })} /></div>
                                {SERMON_LAYOUTS[id].name}{#if full}<small>No room for the text</small>{/if}
                            </button>
                        {/each}
                    </div>
                {:else}
                    <div class="preview">
                        {#if preview}<SermonPage {sermon} slide={preview} choice="auto" samples {getUrl} />{:else}<p>Normal slide</p>{/if}
                    </div>
                {/if}
                <div class="actions">
                    <button on:click={() => move(-1)}>Previous</button>
                    <button on:click={() => move(1)}>Next</button>
                    <button disabled={!history.length} on:click={undo}>Undo</button>
                    <button class="main" on:click={right}>{current.check ? "This is right" : "Next slide"}</button>
                </div>
            </div>

            <div class="options">
                {#key index}
                    <SlideOptions {slides} {index} {change} chooseShot={() => (shots = !shots)} />
                {/key}
            </div>
        </section>
    {:else if step === "save" && draft}
        <section class="save">
            <label>Title <input value={draft.title} on:input={(e) => sermonDraft.update((a) => a && { ...a, title: e.currentTarget.value })} /></label>
            <label>Date of the service <input type="date" value={draft.date} on:input={(e) => sermonDraft.update((a) => a && { ...a, date: e.currentTarget.value })} /></label>
            <p>{slides.length} slides: {animated} animated, {slides.length - animated} shown as normal slides.</p>
            {#if left}<p class="note">{left === 1 ? "1 slide has" : `${left} slides have`} not been checked yet. You can still save.</p>{/if}
            <p class="help">Saved as <b>{fileName}</b> in the folder of the presentation. If it is there already, it becomes v2.</p>
            <button class="main" disabled={!draft.title.trim() || !!working} on:click={save}>Save file</button>
            {#if saved}
                <p class="note good" role="status">Saved: {saved}</p>
                <button on:click={tryIt}>Try it in FreeShow</button>
            {/if}
        </section>
    {/if}

    {#if sermon}
        <div class="measuring" aria-hidden="true">
            {#key sermon}
                <SermonPage {sermon} slide={probe?.slide} choice={probe?.shot} still {getUrl} onShown={(layout) => (probeShown = layout)} onReady={plan} />
            {/key}
        </div>
    {/if}
</div>

<style>
    .make {
        position: fixed;
        inset: 14px;
        z-index: 10;
        display: flex;
        flex-direction: column;
        gap: 12px;
        padding: 16px 20px;
        font-size: 15px;
        color: var(--text);
        background: var(--primary);
        border: 2px solid var(--primary-lighter);
        border-radius: 10px;
        overflow: hidden;
    }
    header,
    nav,
    .actions {
        display: flex;
        align-items: center;
        gap: 8px;
    }
    header h2 {
        font-size: 20px;
        margin-inline-end: 16px;
    }
    h3 {
        margin-top: 22px;
        font-size: 16px;
        color: var(--text);
    }
    .close {
        margin-inline-start: auto;
    }

    button {
        font: inherit;
        color: var(--text);
        background: var(--primary-lighter);
        border: 0;
        border-radius: 6px;
        padding: 9px 16px;
        cursor: pointer;
    }
    button:focus-visible {
        outline: 2px solid var(--text);
        outline-offset: 1px;
    }
    button:disabled {
        opacity: 0.35;
        cursor: not-allowed;
    }
    nav button.active,
    button.main {
        background: var(--secondary);
        color: var(--secondary-text);
        font-weight: 600;
    }

    .note {
        padding: 10px 14px;
        border-radius: 6px;
        background: var(--primary-darkest);
        white-space: normal;
    }
    .note.error {
        background: #6d1a33;
    }
    .note.good {
        background: #1d5b3a;
        user-select: text;
    }
    .help {
        margin: 6px 0 12px;
        opacity: 0.7;
        white-space: normal;
        line-height: 1.45;
    }

    section {
        flex: 1;
        min-height: 0;
    }
    .add {
        display: grid;
        grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
        gap: 26px;
        overflow: auto;
    }
    .cameras {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 6px;
    }
    .color {
        display: flex;
        align-items: center;
        gap: 12px;
    }
    .color input {
        width: 64px;
        height: 36px;
        padding: 0;
        border: 0;
        background: none;
        cursor: pointer;
    }

    .preview {
        position: relative;
        aspect-ratio: 16 / 9;
        overflow: hidden;
        border-radius: 5px;
        background: var(--primary-darkest);
    }
    .preview p {
        position: absolute;
        inset: 0;
        display: grid;
        place-items: center;
        opacity: 0.6;
    }

    .check {
        display: grid;
        grid-template-columns: 250px minmax(0, 1fr) 320px;
        gap: 18px;
    }
    .list {
        display: flex;
        flex-direction: column;
        min-height: 0;
    }
    .list label {
        display: flex;
        gap: 8px;
        align-items: center;
        padding-bottom: 10px;
        cursor: pointer;
    }
    .items {
        flex: 1;
        overflow-y: auto;
    }
    .item {
        display: grid;
        grid-template-columns: 26px minmax(0, 1fr) auto;
        gap: 6px;
        width: 100%;
        padding: 8px;
        text-align: start;
        background: none;
        border-radius: 4px;
    }
    .item:hover {
        background: var(--hover);
    }
    .item.active {
        background: var(--primary-lighter);
        box-shadow: inset 3px 0 0 var(--secondary);
    }
    .item span {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    .item b,
    .item small {
        opacity: 0.65;
        font-weight: normal;
    }
    .item small.todo {
        opacity: 1;
        color: #ffd166;
    }
    .middle,
    .options {
        min-height: 0;
        overflow-y: auto;
    }
    .options {
        padding-inline-end: 6px;
    }
    .actions {
        margin-top: 14px;
    }
    .actions .main {
        margin-inline-start: auto;
    }
    .shots {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
        gap: 10px;
    }
    .card {
        padding: 6px 6px 9px;
        text-align: start;
    }
    .card .preview {
        margin-bottom: 6px;
    }
    .card small {
        display: block;
        opacity: 0.8;
    }
    .card.active {
        outline: 3px solid var(--secondary);
    }

    .save {
        max-width: 560px;
    }
    .save label {
        display: block;
        margin-bottom: 14px;
    }
    .save input {
        display: block;
        width: 100%;
        margin-top: 6px;
        padding: 10px 12px;
        font: inherit;
        color: var(--text);
        background: var(--primary-darkest);
        border: 1px solid var(--primary-lighter);
        border-radius: 6px;
    }
    .save input[type="date"] {
        color-scheme: dark;
    }
    .save .note {
        margin: 12px 0;
    }

    .measuring {
        position: absolute;
        left: -3000px;
        top: 0;
        width: 960px;
        height: 540px;
        visibility: hidden;
    }
</style>
