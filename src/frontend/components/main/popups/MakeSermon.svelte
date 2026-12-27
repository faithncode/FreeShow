<!-- The designer looks through a Live Sermon file, changes shots, adds a corrected presentation and saves: Add, Check, Save -->
<!-- The animations of the points are made by the design skill, not here -->

<script lang="ts">
    import { onDestroy, onMount, tick } from "svelte"
    import { getSermonColors } from "../../../../common/sermonColors"
    import { getAnimationFiles, SERMON_EXTENSION, type SermonSourceFile } from "../../../../common/sermonFile"
    import { isTextLayout, SERMON_LAYOUTS, type SermonLayoutId } from "../../../../common/sermonLayouts"
    import { PLANNED_SHOTS, planShots, type DraftSlide } from "../../../../common/sermonSuggest"
    import { Main } from "../../../../types/IPC/Main"
    import { requestMain, sendMain } from "../../../IPC/main"
    import { activePopup, special } from "../../../stores"
    import MaterialFilePicker from "../../inputs/MaterialFilePicker.svelte"
    import SermonPage from "../../output/layers/SermonPage.svelte"
    import { correctDraft, getFileUrl, getSaveData, makeDraft, openDraft, sermonDraft, type SermonDraft } from "../../sermon/sermonDraft"

    const LONG = 120_000
    const getKind = ({ animation, off }: DraftSlide) => (animation ? { art: "Title", verse: "Verse" }[animation.type as string] || "Animated" : off ? "Off" : "Normal")
    const isPoint = (slide: DraftSlide) => !!slide.animation && slide.animation.type !== "art"

    let step: "add" | "check" | "save" = $sermonDraft ? "check" : "add"
    let working = ""
    let error = ""
    let note = ""
    let index = 0
    let onlyCheck = false
    let shots = false
    let saved = ""
    let warnings: string[] = []

    $: draft = $sermonDraft
    $: slides = draft?.slides || []
    $: left = slides.filter((a) => a.check).length

    // the same object while the design is the same, so the files are not loaded for every change
    let sermon: { theme: SermonDraft["theme"]; files: { [name: string]: { path: string } } } | null = null
    let designKey: any = null
    $: if (draft && (draft.theme !== designKey?.theme || draft.files !== designKey?.files)) {
        designKey = { theme: draft.theme, files: draft.files }
        sermon = { theme: draft.theme, files: Object.fromEntries(Object.keys(draft.files).map((name) => [name, { path: name }])) }
    }
    const getUrl = (name: string) => getFileUrl($sermonDraft?.files || {}, name)

    // ADD

    let source: SermonSourceFile | null = null
    // made from a presentation only, so the plain background can be changed
    let isNew = false

    async function read(path: string) {
        error = ""
        note = ""
        saved = ""
        working = "Reading the file"
        const answer = await new Promise<SermonSourceFile | null>((resolve) => requestMain(Main.OPEN_SERMON_SOURCE, { path }, (a) => resolve(a || null), LONG))
        working = ""
        if (answer && !answer.error) return answer
        error = answer?.error || "The file could not be read."
        return null
    }

    async function open(path: string) {
        const isSermon = path.toLowerCase().endsWith(`.${SERMON_EXTENSION}`)
        if (isSermon && draft) return (error = "A sermon is open. Save it and press Start over first.")

        const opened = await read(path)
        if (!opened) return
        if (isSermon) {
            const next = openDraft(opened, path)
            if (!next) return (error = "This file has no animations, so there is nothing to look at.")
            isNew = false
            if (opened.warnings?.length) note = `Shown as normal slides: ${opened.warnings.join(" ")}`
            return start(next)
        }

        const made = await make(opened, "", "")
        if (!made) return
        if (!draft) {
            source = opened
            isNew = true
            return start(made)
        }
        const corrected = correctDraft(draft, made)
        if (!corrected) return (error = "This looks like another sermon. Nothing was changed. Save this one and press Start over first.")
        if (isNew) source = opened
        const lost = draft.slides.filter((a) => a.animation?.type === "html").length - corrected.slides.filter((a) => a.animation?.type === "html").length
        const before = draft
        start(corrected)
        history = [before]
        note = `The corrected presentation is added.${lost > 0 ? ` ${lost === 1 ? "1 animation does" : `${lost} animations do`} not match any more.` : ""} Slides to look at are marked. Undo in Check brings back how it was.`
    }

    async function make(from: SermonSourceFile, plain: string, accent: string) {
        working = "Reading the slides"
        const made = await makeDraft(from, { plain, accent }).catch((err) => {
            console.error(err)
            return null
        })
        working = ""
        if (!made) error = "No slides could be read from this presentation."
        return made
    }

    // only for a file that is made here, the design skill has added it to its files
    async function changePlain(path: string) {
        if (!source || !draft) return
        error = ""
        const made = await make(source, path, draft.accent)
        if (!made || !draft) return
        // shots without a camera were the only ones possible before
        const hadCamera = !!draft.theme.subject
        const before = draft.slides
        const slides = made.slides.map((slide, i) => {
            const old = before[i]
            if (!old || JSON.stringify(old.text) !== JSON.stringify(slide.text)) return slide
            const { shot, ...rest } = old
            return { ...rest, animation: slide.animation && old.animation ? slide.animation : undefined, ...(shot && hadCamera ? { shot } : {}) } as DraftSlide
        })
        start({ ...made, title: draft.title, date: draft.date, slides })
    }

    function start(next: SermonDraft) {
        history = []
        index = Math.max(0, Math.min(index, next.slides.length - 1))
        sermonDraft.set(next)
        checkPlan(next)
    }

    function changeAccent(accent: string) {
        saved = ""
        sermonDraft.update((a) => a && { ...a, accent, theme: { ...a.theme, colors: getSermonColors(a.ink, accent) } })
    }

    function changeCamera(camera: number, path: string) {
        saved = ""
        special.update((a) => ({ ...a, sermonCameras: { ...(a.sermonCameras || {}), [camera]: path } }))
        sermonDraft.update((a) => {
            if (!a) return a
            const name = `camera${camera}_${Date.now()}${path.slice(path.lastIndexOf(".")).toLowerCase()}`
            return { ...a, files: { ...a.files, [name]: { path } }, theme: { ...a.theme, cameras: { ...a.theme.cameras, [camera]: name } } }
        })
    }

    // SHOTS of verses: measured with the page itself, so they are right on the stream as well

    let waiting = false
    let probe: { slide: DraftSlide; shot: SermonLayoutId } | null = null
    let probeShown: string | null = null
    let destroyed = false
    onDestroy(() => (destroyed = true))
    // the screen can be closed before the shots are planned
    onMount(() => $sermonDraft && checkPlan($sermonDraft))

    const needsShot = (slide: DraftSlide) => slide.animation?.type === "verse" && !slide.shot
    function checkPlan(next: SermonDraft) {
        waiting = next.slides.some(needsShot)
        if (waiting) working = "Planning the camera shots"
    }

    function planFailed() {
        if (!waiting) return
        waiting = false
        working = ""
        error = "A picture or the font could not be loaded, so the camera shots are not planned."
    }

    let planning = false
    async function plan() {
        if (!waiting || planning || !$sermonDraft) return
        planning = true
        const all = $sermonDraft.slides
        const room = new Set<string>()
        for (let i = 0; i < all.length; i++) {
            // the subject is still in the background without a plain one, and a camera would cover it
            if (!needsShot(all[i]) || !$sermonDraft?.theme.subject) continue
            for (const shot of PLANNED_SHOTS) {
                probe = { slide: all[i], shot }
                await tick()
                if (destroyed) return
                if (probeShown === shot) room.add(`${i}_${shot}`)
            }
            if (i % 6 === 0) await new Promise((r) => setTimeout(r))
        }
        probe = null
        planning = waiting = false
        working = ""

        const planned = planShots(all, (i, shot) => room.has(`${i}_${shot}`))
        sermonDraft.update((a) => a && { ...a, slides: a.slides.map((slide, i) => (needsShot(slide) && planned[i]?.shot ? { ...slide, shot: planned[i].shot } : slide)) })
    }

    // CHECK

    // whole drafts, so a presentation that was added can be undone as well
    let history: SermonDraft[] = []
    function change(changed: Partial<DraftSlide>) {
        if (draft) history = [...history.slice(-60), draft]
        saved = ""
        sermonDraft.update((a) => a && { ...a, slides: a.slides.map((slide, i) => (i === index ? { ...slide, ...changed } : slide)) })
    }
    function undo() {
        const before = history.pop()
        if (!before) return
        history = history
        saved = ""
        note = ""
        index = Math.min(index, before.slides.length - 1)
        sermonDraft.update((a) => a && { ...before, title: a.title, date: a.date })
    }

    const turnOff = () => change({ off: current.animation, animation: undefined })
    const turnOn = () => change({ animation: current.off, off: undefined })

    $: visible = slides.map((slide, i) => ({ slide, i })).filter(({ slide, i }) => !onlyCheck || slide.check || i === index)

    function select(i: number) {
        index = Math.max(0, Math.min(slides.length - 1, i))
        shots = false
        tick().then(() => document.querySelector(".make .item.active")?.scrollIntoView({ block: "nearest" }))
    }
    function move(by: number) {
        const next = visible[visible.findIndex((a) => a.i === index) + by]
        if (next) select(next.i)
    }
    function right() {
        if (slides[index].check) change({ check: false })
        const next = slides.findIndex((a, i) => i > index && (!onlyCheck || a.check))
        if (next >= 0) select(next)
    }

    function keydown(e: KeyboardEvent) {
        if (step !== "check" || !draft || working) return
        if ((e.target as HTMLElement)?.closest("input, select, textarea")) return
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") undo()
        else if (e.metaKey || e.ctrlKey || e.altKey) return
        else if (e.key === "ArrowDown" || e.key === "ArrowRight") move(1)
        else if (e.key === "ArrowUp" || e.key === "ArrowLeft") move(-1)
        else if (e.key === "Enter" && !(e.target as HTMLElement)?.closest("button:not(.item)")) right()
        else return
        e.preventDefault()
        e.stopPropagation()
    }

    // played again when the slide or its shot is changed
    $: current = slides[index]
    $: preview = current?.animation ? { text: current.text, animation: current.animation, shot: current.shot } : null
    $: hasCamera = !!draft?.theme.subject

    let shown: { [shot: string]: string | null } = {}
    $: if (index !== undefined) shown = {}
    $: shotIds = (Object.keys(SERMON_LAYOUTS) as SermonLayoutId[]).filter((id) => isTextLayout(id) && (id === "text" || hasCamera))

    function chooseShot(shot: SermonLayoutId) {
        change({ shot })
        shots = false
    }

    // SAVE

    const edit = (changed: Partial<SermonDraft>) => {
        saved = ""
        sermonDraft.update((a) => a && { ...a, ...changed })
    }

    async function save() {
        if (!draft) return
        error = ""
        saved = ""
        warnings = []
        working = "Saving"
        const result: any = await new Promise((resolve) => requestMain(Main.SAVE_SERMON, getSaveData($sermonDraft!), (a) => resolve(a), LONG))
        working = ""
        if (!result?.path) return (error = result?.error || "The file could not be saved.")
        saved = result.path
        warnings = result.warnings || []
    }

    function tryIt() {
        sendMain(Main.IMPORT_FILES, { id: "sermon", paths: [saved] })
        activePopup.set(null)
    }

    let asking = false
    function startOver() {
        if (!saved && !asking) {
            asking = true
            return
        }
        asking = false
        sermonDraft.set(null)
        sermon = designKey = source = null
        note = ""
        error = ""
        saved = ""
        index = 0
        history = []
        step = "add"
    }

    $: animated = slides.filter((a) => a.animation).length
    $: fileName = draft ? `${draft.title} ${draft.date}.${SERMON_EXTENSION}` : ""
    $: cameras = $special.sermonCameras || {}
    $: used = draft ? getAnimationFiles({ theme: draft.theme, slides }).length : 0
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
    {#if note}<p class="note">{note}</p>{/if}
    {#if working}<p class="note" role="status">{working}…</p>{/if}

    {#if step === "add"}
        <section class="add">
            <div>
                <MaterialFilePicker label={draft ? "Corrected presentation" : "Live Sermon file, or a presentation"} value={draft?.presentation || ""} filter={{ name: "Sermon", extensions: draft ? ["pptx"] : [SERMON_EXTENSION, "pptx"] }} on:change={(e) => e.detail && open(e.detail)} disabled={!!working} />
                <p class="help">{draft ? "Slides with the same words keep their animation and shot. Changed slides become normal slides, and you can see them in Check." : "Open the file from the design skill. A presentation alone has animated titles and verses, and its points are normal slides."}</p>

                {#if isNew}
                    <MaterialFilePicker label="Plain background, without the subject" value={draft?.plain || ""} filter={{ name: "Picture", extensions: ["jpg", "jpeg", "png"] }} on:change={(e) => e.detail && changePlain(e.detail)} disabled={!source || !!working} />
                    {#if draft?.message}<p class="note error">{draft.message}</p>{/if}
                {/if}
                {#if draft && isNew}
                    <label class="color">Main color <input type="color" value={draft.accent.slice(0, 7)} disabled={!!working} on:change={(e) => changeAccent(e.currentTarget.value)} /></label>
                {/if}

                <h3>Camera pictures</h3>
                <p class="help">Only for the previews. Add them once, they are kept for the next time.</p>
                <div class="cameras">
                    {#each [1, 2, 3, 4] as camera}
                        <MaterialFilePicker label="Camera {camera}" value={cameras[camera] || ""} filter={{ name: "Picture", extensions: ["jpg", "jpeg", "png", "webp"] }} on:change={(e) => e.detail && changeCamera(camera, e.detail)} disabled={!!working} />
                    {/each}
                </div>
            </div>

            <div>
                {#if draft && sermon && !working}
                    <div class="preview"><SermonPage {sermon} slide={slides.find(isPoint)} choice="auto" samples {getUrl} /></div>
                    <p class="help">{draft.title}: {slides.length} slides, {animated} animated.</p>
                    <div class="actions">
                        {#if asking}
                            <span>This sermon has not been saved. Start over?</span>
                            <button on:click={startOver}>Yes, start over</button>
                            <button on:click={() => (asking = false)}>No</button>
                        {:else}
                            <button class="main first" on:click={() => (step = "check")}>Check the slides</button>
                            <button on:click={startOver}>Start over</button>
                        {/if}
                    </div>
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
                            <span>{slide.text[0] || (getKind(slide) === "Title" ? "Title pictures" : "Picture")}</span>
                            <small class:todo={slide.check}>{slide.check ? "Check" : getKind(slide)}</small>
                        </button>
                    {/each}
                </div>
            </div>

            <div class="middle">
                {#if shots && preview}
                    <div class="shots">
                        {#each shotIds as id (id)}
                            {@const full = id in shown && shown[id] !== null && shown[id] !== id}
                            <button class="card" class:active={current.shot === id} disabled={full} on:click={() => chooseShot(id)}>
                                <div class="preview"><SermonPage {sermon} slide={preview} choice={id} still {getUrl} onShown={(layout) => (shown = { ...shown, [id]: layout })} /></div>
                                {SERMON_LAYOUTS[id].name}{#if full}<small>No room for the text</small>{/if}
                            </button>
                        {/each}
                    </div>
                {:else}
                    <div class="preview">
                        {#if preview}
                            {#key index}<SermonPage {sermon} slide={preview} choice="auto" samples {getUrl} />{/key}
                        {:else}<p>Normal slide</p>{/if}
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
                {#if isPoint(current)}
                    <h3>Camera shot</h3>
                    <button class="shot" on:click={() => (shots = !shots)}>{SERMON_LAYOUTS[current.shot || "side"]?.name || "No camera"}<span>{shots ? "Back" : "Change"}</span></button>
                {/if}
                {#if current.animation}
                    <h3>Animation</h3>
                    <button on:click={turnOff}>Turn off for this slide</button>
                {:else if current.off}
                    <h3>Animation</h3>
                    <p class="help">Turned off. The slide of the presentation is shown.</p>
                    <button on:click={turnOn}>Turn on again</button>
                {:else}
                    <p class="help">
                        The slide of the presentation is shown, without animation.{#if current.text[0]}
                            The design skill can make one for it.{/if}
                    </p>
                {/if}
                {#each current.text as text}{#if text}<p class="words">{text}</p>{/if}{/each}
            </div>
        </section>
    {:else if step === "save" && draft}
        <section class="save">
            <label>Title <input value={draft.title} on:input={(e) => edit({ title: e.currentTarget.value })} /></label>
            <label>Date of the service <input type="date" value={draft.date} on:input={(e) => edit({ date: e.currentTarget.value })} /></label>
            <p>{slides.length} slides: {animated} animated, {slides.length - animated} shown as normal slides. {used} files.</p>
            {#if left}<p class="note">{left === 1 ? "1 slide has" : `${left} slides have`} not been checked yet. You can still save.</p>{/if}
            <p class="help">Saved as <b>{fileName}</b> in {draft.folder}. If it is there already, it becomes v2.</p>
            <button class="main" disabled={!draft.title.trim() || !!working} on:click={save}>Save file</button>
            {#if saved}
                <p class="note good" role="status">Saved: {saved}</p>
                {#if warnings.length}
                    <p class="note">
                        Please look at this:<br />{#each warnings as warning}{warning}<br />{/each}
                    </p>
                {/if}
                <button on:click={tryIt}>Try it in FreeShow</button>
            {/if}
        </section>
    {/if}

    {#if sermon && waiting}
        <div class="measuring" aria-hidden="true">
            {#key sermon}
                <SermonPage {sermon} slide={probe?.slide} choice={probe?.shot} still {getUrl} onShown={(layout) => (probeShown = layout)} onReady={plan} onFailed={planFailed} />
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
    .actions .main:not(.first) {
        margin-inline-start: auto;
    }
    .shots {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
        gap: 10px;
    }
    .shot {
        display: flex;
        justify-content: space-between;
        width: 100%;
    }
    .shot span {
        opacity: 0.6;
    }
    .options h3:first-child {
        margin-top: 0;
    }
    .options h3 {
        margin-bottom: 8px;
    }
    .words {
        margin-top: 18px;
        line-height: 1.5;
        white-space: normal;
        opacity: 0.8;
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
