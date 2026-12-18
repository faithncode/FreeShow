<script lang="ts">
    import { filterLines, getStanzaId, getStanzaRefs, getStanzaUses, STANZA_LANGUAGES, type StanzaLanguage } from "../../../../common/stanza"
    import type { Show } from "../../../../types/Show"
    import { uid } from "uid"
    import { activePopup, activeShow, dictionary, outLocked, outputs, selected, showsCache, showStanzaMenu, special, stageContext, stagePeekStanza } from "../../../stores"
    import { keysToID, sortByName } from "../../helpers/array"
    import { duplicate } from "../../helpers/clipboard"
    import { getLyricsText, getTransliterationPrompt } from "../../../../common/lyricsCopy"
    import { newToast } from "../../../utils/common"
    import ArrangementBar from "../ArrangementBar.svelte"
    import { getStanzaShortcutKey, peekStanzaAction, selectSlideByIndex, toggleStageMenuAction } from "../../actions/apiHelper"
    import { translateText } from "../../../utils/language"
    import { getStanzaLabel, setStanzaView } from "../../../link/link"
    import Icon from "../../helpers/Icon.svelte"
    import T from "../../helpers/T.svelte"
    import MaterialButton from "../../inputs/MaterialButton.svelte"
    import StanzaPressSettings from "../../settings/tabs/StanzaPressSettings.svelte"
    import StanzaTextSettings from "../../settings/tabs/StanzaTextSettings.svelte"
    import { getLiveSlide, stageNext, stageSync } from "../../stage/stageRequests"
    import { getPressSettings } from "../../stage/stanzaPress"
    import { getSongRefs } from "../../stage/stanzaRefs"

    // The phone stanza controller (/stanza) inside the app: for the song on the main screen, otherwise the one that is open

    // shown instead of the slides, for the one standing by at the stage computer
    export let large = false

    // "use" is the place in the song, as the same stanza can be there several times
    type Stanza = { use: string; groupId: string; ids: string[]; index: number; key: string; name: string; color: string; lines: string[]; isCurrent: boolean }

    $: live = getSlide($outputs)
    $: liveSong = live && live.id !== "temp" ? { id: live.id, layout: live.layout } : $stageContext
    // another song that is opened can be started from here
    $: opened = large && $activeShow && ($activeShow.type || "show") === "show" && $activeShow.id !== liveSong?.id ? { id: $activeShow.id, layout: undefined } : null
    $: song = opened || liveSong
    $: show = song ? $showsCache[song.id] : null
    $: layout = song?.layout && show?.layouts?.[song.layout] ? song.layout : show?.settings?.activeLayout || ""
    $: stanzas = show && song ? getStanzas(song.id, show, layout, live?.id === song.id ? live?.index : undefined, showRepeats) : []

    $: showRepeats = $special.stanzaShowRepeats !== false

    $: request = $stagePeekStanza && $stagePeekStanza.showId === song?.id ? $stagePeekStanza : null

    const getSlide = (_updater: any) => getLiveSlide()

    // the arrangement is chosen here too, as the slide view with its bar is not shown
    $: sortedLayouts = sortByName(keysToID(show?.layouts || {}))
    $: isLocked = !!show?.locked

    // the words with the hotkey of each stanza, to fix or transliterate them somewhere else
    function copyText(withPrompt: boolean) {
        const text = withPrompt ? getTransliterationPrompt(stanzas) : getLyricsText(stanzas, language)
        navigator.clipboard.writeText(text).then(() => newToast("actions.copied"))
    }

    function setLayout(layoutId: string) {
        const showId = song?.id
        if (!showId || !$showsCache[showId]) return
        showsCache.update((a) => {
            if (!a[showId]) return a
            if (!a[showId].settings) a[showId].settings = { activeLayout: "", template: null }
            a[showId].settings.activeLayout = layoutId
            return a
        })
    }

    function addLayout(e: any = null) {
        const newId = uid()
        const name = e === null ? "" : e.detail
        if (!name) {
            setTimeout(() => {
                selected.set({ id: "layout", data: [{ id: newId }] })
                activePopup.set("rename")
            })
        }
        duplicate({ id: "layout", data: [{ name, newId }] })
    }

    function getStanzas(showId: string, currentShow: Show, layoutId: string, liveIndex: number | undefined, repeats: boolean): Stanza[] {
        const refs = getSongRefs(showId, layoutId)
        const liveGroup = liveIndex === undefined ? "" : getStanzaId(refs[liveIndex])

        const list: Stanza[] = []
        const uses = repeats ? getStanzaUses(refs) : [...new Set(refs.map(getStanzaId))].map((id) => getStanzaRefs(refs, id!))
        uses.forEach((use) => {
            const groupId = getStanzaId(use[0])
            const slides = use.filter((ref) => !ref.data?.disabled)
            if (!slides.length || !currentShow.slides[groupId!]) return

            const lines = slides
                .flatMap((ref) => currentShow.slides[ref.id]?.items || [])
                .filter((item) => (item.type || "text") === "text")
                .flatMap((item) => item.lines || [])
                .flatMap((line) => (line.text || []).map((a) => a.value || "").join("").split("\n"))
                .map((line) => line.trim())
                .filter(Boolean)

            // a stanza that is there twice (like a copied chorus) has one button
            const same = !repeats && lines.length ? list.find((a) => a.lines.join("\n").toLowerCase() === lines.join("\n").toLowerCase()) : undefined
            if (same) {
                same.ids.push(groupId!)
                if (groupId === liveGroup) same.isCurrent = true
                return
            }

            const index = slides[0].layoutIndex
            // a repeated one has the same key and name as the first
            const firstIndex = refs.find((ref) => getStanzaId(ref) === groupId && !ref.data?.disabled)?.layoutIndex ?? index
            const isCurrent = repeats ? !!refs[liveIndex ?? -1] && use.includes(refs[liveIndex!]) : groupId === liveGroup
            list.push({ use: `${groupId}_${index}`, groupId: groupId!, ids: [groupId!], index, key: getStanzaShortcutKey(showId, refs, firstIndex), name: getStanzaLabel(showId, refs, firstIndex), color: currentShow.slides[groupId!].color || "", lines, isCurrent })
        })
        return list
    }

    // same as on the phones (/stanza)
    $: language = ($special.stanzaLanguage || "original") as StanzaLanguage
    // how many lines of each stanza are shown, 0 is not set
    $: maxLines = Number($special.stanzaCardLines) || 0
    function getText(stanza: Stanza, lang: StanzaLanguage, max: number) {
        const lines = filterLines(stanza.lines, lang)
        // without a number: all of it in one button, only the start in the small list
        const count = max || (large ? 0 : 2)
        return count ? lines.slice(0, count) : lines
    }

    // what is on the main screen is not always useful for the one at the stage
    $: showMain = $special.stanzaShowMain !== false

    function requestState(stanza: Stanza, current: typeof request, list: Stanza[]) {
        if (!current || current.state === "synced" || !stanza.ids.includes(current.groupId)) return ""
        // only the one that was picked, if the stanza is there several times
        const uses = list.filter((a) => a.ids.includes(current.groupId))
        const picked = uses.find((a) => a.index === current.layoutIndex) || uses[0]
        return picked === stanza ? current.state : ""
    }

    $: isOff = getPressSettings($special, "app").first === "off"
    let optionsOpen = false

    function requestStanza(stanza: Stanza) {
        if (isOff) return
        // only the song on the screen can be requested
        if (opened) return showStanza(stanza)
        peekStanzaAction({ groupId: stanza.groupId, layoutIndex: stanza.index, key: stanza.key }, "app")
    }

    // a name for this stanza in this song only, like Pre-chorus: the key stays
    function renameStanza(e: MouseEvent, stanza: Stanza) {
        e.preventDefault()
        if (!song || isLocked) return
        selected.set({ id: "stanza_label", data: [{ id: stanza.groupId, showId: song.id }] })
        activePopup.set("rename")
    }

    function showStanza(stanza: Stanza) {
        if (song && !$outLocked) selectSlideByIndex({ showId: song.id, layoutId: layout, index: stanza.index })
    }
</script>

{#if large}
    <div class="header">
        <b class="title">{show?.name || ""}</b>
        {#if isOff}
            <span class="info"><T id="stanza_press.is_off" /></span>
        {:else if opened}
            <span class="info"><T id="link.start_song" /></span>
        {/if}

        <div class="languages">
            {#each STANZA_LANGUAGES as { id, label }}
                <button class:active={language === id} on:click={() => special.update((a) => ({ ...a, stanzaLanguage: id }))}>
                    {#if id === "original"}<T id="stage.filter_both" />{:else}{label}{/if}
                </button>
            {/each}
        </div>

        <div class="copy">
            <button on:click={() => copyText(false)}><T id="stage.copy_lyrics" /></button>
            <button on:click={() => copyText(true)}><T id="stage.copy_lyrics_prompt" /></button>
        </div>
        <MaterialButton icon="options" title="stanza_text.options" isActive={optionsOpen} on:click={() => (optionsOpen = !optionsOpen)} />
    </div>

    {#if optionsOpen}
        <div class="options">
            <StanzaTextSettings title={false} />
            <p class="optionTitle"><T id="stanza_press.source_app" /></p>
            <StanzaPressSettings only="app" />
        </div>
    {/if}
{/if}

<div class="stanzas" class:large>
    {#if stanzas.length}
        {#if !large}<p class="song">{show?.name || ""}</p>{/if}
        {#if song && show && sortedLayouts.length}
            <div class="arrangement">
                <ArrangementBar showId={song.id} layoutId={layout} layouts={sortedLayouts.map((a) => ({ id: a.id, name: a.name }))} locked={isLocked} onSelect={setLayout} onNew={addLayout} />
            </div>
        {/if}
        {#each stanzas as stanza (stanza.use)}
            {@const state = requestState(stanza, request, stanzas)}
            {@const isMain = showMain && stanza.isCurrent}
            <div class="stanza" class:current={isMain} class:requested={!!state}>
                <button class="request" class:isOff data-title={translateText(isOff ? "stanza_press.is_off" : "link.request", $dictionary)} on:click={() => requestStanza(stanza)} on:contextmenu={(e) => renameStanza(e, stanza)}>
                    <span class="key" style={stanza.color ? `border-color: ${stanza.color};` : ""}>{stanza.key.toUpperCase()}</span>
                    <span class="text">
                        <span class="name">
                            {stanza.name}
                            {#if isMain}<b class="state">· <T id="link.state_main" /></b>{/if}
                            {#if state === "queued"}<b class="state next">· <T id="link.state_queued" /></b>{/if}
                            {#if state === "live"}<b class="state next">· <T id="link.state_stage" /></b>{/if}
                        </span>
                        {#each getText(stanza, language, maxLines) as line}
                            <span class="line">{line}</span>
                        {/each}
                    </span>
                </button>
                <MaterialButton style="padding: 8px;" title="link.show_now" disabled={$outLocked} on:click={() => showStanza(stanza)}>
                    <Icon id="play" white={!isMain} />
                </MaterialButton>
            </div>
        {/each}
    {:else}
        <p class="empty"><T id="link.no_song" /></p>
    {/if}
</div>

<div class="controls">
    <MaterialButton style="flex: 1;" icon="previous" title="link.sync" on:click={() => stageSync()} />
    <MaterialButton style="flex: 1;" icon="list" title="link.guide" isActive={$showStanzaMenu} on:click={() => toggleStageMenuAction()} />
    <MaterialButton style="flex: 1;" icon="next" title="link.next" on:click={() => stageNext()} />
    {#if large}
        <!-- same corner as the button that opens this -->
        <MaterialButton style="border-inline-start: 1px solid var(--primary-lighter);" title="link.show_slides" on:click={() => setStanzaView(false)}>
            <Icon id="slide" white />
            <T id="link.slides" />
        </MaterialButton>
    {/if}
</div>

<style>
    .stanzas {
        flex: 1;
        overflow: hidden auto;
        padding: 5px;
        display: flex;
        flex-direction: column;
        gap: 4px;
    }

    .header {
        display: flex;
        align-items: center;
        gap: 10px;
        padding-inline-start: 12px;
        background-color: var(--primary-darkest);
    }
    .info {
        font-size: 0.8em;
        opacity: 0.7;
    }

    /* the bar of the slide view: the whole width, above the stanzas (not one grid cell) */
    .arrangement {
        grid-column: 1 / -1;
        margin: -5px -5px 4px;
    }
    .large .arrangement {
        margin: -10px -10px 0;
    }

    .large {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
        align-content: start;
        /* never cut off, it scrolls instead */
        grid-auto-rows: max-content;
        gap: 10px;
        padding: 10px;
    }
    .large .request {
        align-items: flex-start;
        min-height: 110px;
        padding: 12px;
    }
    .large .key {
        min-width: 44px;
        padding: 6px;
        font-size: 1.3em;
    }
    .large .name {
        font-size: 0.8em;
    }
    .large .line {
        font-size: 1.05em;
        line-height: 1.4;
        /* the whole text is always shown */
        white-space: normal;
        overflow-wrap: anywhere;
    }
    .request.isOff {
        cursor: default;
    }

    .title {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    .copy {
        display: flex;
        gap: 4px;
        grid-column: 1 / -1;
    }
    .copy button {
        flex: 1;
        padding: 6px;
        cursor: pointer;
        color: var(--text);
        background: var(--primary-darker);
        border: 1px solid var(--primary-lighter);
        border-radius: 4px;
    }
    .copy button:hover {
        background: var(--hover);
    }

    .languages {
        display: flex;
        flex-shrink: 0;
        margin-inline-start: auto;
        border: 1px solid var(--primary-lighter);
        border-radius: 6px;
        overflow: hidden;
    }
    .languages button {
        padding: 5px 12px;
        background: none;
        border: none;
        color: var(--text);
        font: inherit;
        font-size: 0.85em;
        cursor: pointer;
    }
    .languages button:hover {
        background-color: var(--hover);
    }
    .languages button.active {
        background-color: var(--secondary);
        color: var(--secondary-text);
    }

    .options {
        flex-shrink: 0;
        max-height: 50%;
        overflow-y: auto;
        padding: 10px 12px;
        background-color: var(--primary-darkest);
        border-top: 1px solid var(--primary-lighter);
    }
    .optionTitle {
        font-size: 0.8em;
        font-weight: bold;
        padding-bottom: 5px;
    }
    .state {
        color: var(--secondary);
    }
    .state.next {
        color: #ffd700;
    }

    .song,
    .empty {
        padding: 5px;
        font-size: 0.8em;
        opacity: 0.7;
        white-space: normal;
    }

    .stanza {
        display: flex;
        align-items: stretch;
        flex-shrink: 0;
        background-color: var(--primary-darker);
        border: 2px solid transparent;
        border-radius: 6px;
        overflow: hidden;
    }
    .stanza.current {
        border-color: var(--secondary);
    }
    .stanza.requested {
        border-color: #ffd700;
    }

    .request {
        flex: 1;
        min-width: 0;
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 6px 8px;
        background: none;
        border: none;
        color: var(--text);
        font: inherit;
        text-align: start;
        cursor: pointer;
    }
    .request:hover {
        background-color: var(--hover);
    }

    .key {
        flex-shrink: 0;
        min-width: 30px;
        padding: 3px 5px;
        text-align: center;
        font-weight: bold;
        border: 2px solid var(--primary-lighter);
        border-radius: 5px;
    }

    .text {
        min-width: 0;
        display: flex;
        flex-direction: column;
    }
    .name {
        font-size: 0.7em;
        opacity: 0.7;
    }
    .name,
    .line {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    .line {
        font-size: 0.85em;
    }

    .controls {
        display: flex;
        border-top: 1px solid var(--primary-lighter);
    }
</style>
