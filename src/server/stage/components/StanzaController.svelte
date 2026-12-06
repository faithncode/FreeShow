<script lang="ts">
    import { onDestroy } from "svelte"
    import type { LayoutRef, Line } from "../../../types/Show"
    import { getLayoutRef } from "../helpers/show"
    import { send } from "../util/socket"
    import { output, peekStanza, showsCache, showStanzaMenu, stageContext } from "../util/stores"

    // Phone-friendly stanza grid controller (?stanza=1).
    // Tap a card to request that stanza on stage (queued in "next unseen" or shown for a few seconds, set in FreeShow's StageShow popup) or, in LIVE mode, jump the live output to it.

    const SETTINGS_KEY = "freeshow_stanza_controller_settings"

    type StanzaType = "chorus" | "intro" | "bridge" | "verse"
    type Lang = "original" | "tamil" | "tanglish"
    type TapMode = "peek" | "live"
    type Columns = "auto" | 2 | 3 | 4
    type LineCount = 1 | 2 | 3 | 4 | "all"
    const LINE_OPTIONS: LineCount[] = [1, 2, 3, 4, "all"]

    interface StanzaCard {
        groupId: string
        firstSlideIndex: number
        label: string
        badge: string
        type: StanzaType
        lines: string[]
        isCurrent: boolean
        isSeen: boolean
    }

    const TYPE_COLORS: Record<StanzaType, string> = {
        chorus: "#f5b83d",
        intro: "#5aa9f8",
        bridge: "#b98cf5",
        verse: "#8b93a7"
    }

    // Same rules as the numpad controller / stage guide: slide shortcut key first, then group name.
    // Verse hotkeys 1-11 -> Q W E R T Y U I O P [ ; A = chorus, S = intro, B = bridge
    const VERSE_KEYS = ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p", "["]

    // ── Settings (persisted per phone) ───────────────────────────────────────
    let lang: Lang = "original"
    let mode: TapMode = "peek"
    let columns: Columns = "auto"
    let lineCount: LineCount = 2
    try {
        const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}")
        if (["original", "tamil", "tanglish"].includes(saved.lang)) lang = saved.lang
        if (saved.mode === "live") mode = "live"
        if ([2, 3, 4].includes(saved.columns)) columns = saved.columns
        if (LINE_OPTIONS.includes(saved.lines)) lineCount = saved.lines
    } catch (e) {}

    $: saveSettings(lang, mode, columns, lineCount)
    function saveSettings(l: Lang, m: TapMode, c: Columns, n: LineCount) {
        try {
            localStorage.setItem(SETTINGS_KEY, JSON.stringify({ lang: l, mode: m, columns: c, lines: n }))
        } catch (e) {}
    }

    let settingsOpen = false

    // ── Current show state ───────────────────────────────────────────────────
    let seenGroupIds = new Set<string>()
    let lastTrackShowId: string | null = null

    // what is on the main screen, otherwise the song that was just cleared or is open
    $: liveSlide = $output?.out?.slide
    $: currentSlide = liveSlide || ($stageContext ? { id: $stageContext.id, layout: $stageContext.layout, index: undefined } : undefined)
    $: showId = currentSlide?.id && currentSlide.id !== "temp" ? currentSlide.id : null
    $: slideIndex = showId && currentSlide?.index !== undefined ? currentSlide.index : null
    $: showRef = showId ? getLayoutRef(showId, currentSlide?.layout, $showsCache) : []
    $: show = showId ? $showsCache[showId] : null

    $: trackSeen(showId, slideIndex, showRef)

    function groupOf(ref: LayoutRef | undefined): string | undefined {
        if (!ref) return undefined
        return ref.type === "child" ? ref.parent?.id : ref.id
    }

    function trackSeen(id: string | null, idx: number | null, refs: LayoutRef[]) {
        if (!id) return
        if (id !== lastTrackShowId) {
            seenGroupIds = new Set()
            lastTrackShowId = id
        }
        const gId = idx !== null ? groupOf(refs[idx]) : undefined
        if (gId) seenGroupIds = new Set([...seenGroupIds, gId])
    }

    function getLineText(line: Line): string {
        return (line.text || []).map((t) => t.value || "").join("")
    }

    function containsTamil(text: string): boolean {
        return /[஀-௿]/.test(text)
    }

    /**
     * Bilingual songs are stored as pairs: Tamil line followed by its transliteration.
     * 'tamil' / 'tanglish' keep one side of each pair; anything that isn't clean pairs is returned as-is.
     */
    function filterLines(lines: string[], l: Lang): string[] {
        if (l === "original" || lines.length < 2 || lines.length % 2 !== 0) return lines

        const filtered: string[] = []
        for (let i = 0; i < lines.length; i += 2) {
            const first = lines[i].trim()
            const second = (lines[i + 1] || "").trim()
            if (!first || !second || !containsTamil(first) || containsTamil(second)) return lines
            filtered.push(l === "tamil" ? first : second)
        }
        return filtered.length ? filtered : lines
    }

    function classify(rawName: string, explicitKey: string, verseCounter: { n: number }): { type: StanzaType; label: string; badge: string } {
        const CHORUS = { type: "chorus" as const, label: "Chorus", badge: "C" }
        const INTRO = { type: "intro" as const, label: "Intro", badge: "I" }
        const BRIDGE = { type: "bridge" as const, label: "Bridge", badge: "B" }
        const verse = (num: number) => ({ type: "verse" as const, label: `Verse ${num}`, badge: String(num) })

        // 1. the slide shortcut key decides
        const k = explicitKey
        if (k === "a") return CHORUS
        if (k === "s") return INTRO
        if (k === "b") return BRIDGE
        const keyIndex = VERSE_KEYS.indexOf(k)
        if (keyIndex >= 0) return verse(keyIndex + 1)

        // 2. no key: fall back to the group name
        const n = rawName.toLowerCase()
        if (n.includes("anupallavi") || n.startsWith("bridge") || n === "b") return BRIDGE
        if (n.startsWith("chorus") || n === "c" || n.includes("pallavi")) return CHORUS
        if (n.startsWith("intro") || n === "i") return INTRO

        const nameNum = n.match(/(?:verse|stanza|saranam|charanam)\s*(\d+)/i)
        return verse(nameNum ? parseInt(nameNum[1]) : ++verseCounter.n)
    }

    let cards: StanzaCard[] = []
    $: cards = show && showRef.length ? computeCards(showRef, show, slideIndex, seenGroupIds) : []
    $: currentCard = cards.find((c) => c.isCurrent)

    function computeCards(refs: LayoutRef[], s: any, activeIdx: number | null, seen: Set<string>): StanzaCard[] {
        if (!s?.slides) return []
        const activeGroupId = activeIdx !== null ? groupOf(refs[activeIdx]) : undefined

        // group layout refs by parent group, preserving first occurrence order
        const order: string[] = []
        const map = new Map<string, LayoutRef[]>()
        refs.forEach((ref) => {
            const gId = groupOf(ref)
            if (!gId) return
            if (!map.has(gId)) {
                map.set(gId, [])
                order.push(gId)
            }
            map.get(gId)!.push(ref)
        })

        // groups with identical text (e.g. duplicated chorus slides) collapse into one card
        const seenContent = new Map<string, number>()
        const result: StanzaCard[] = []
        const verseCounter = { n: 0 }

        order.forEach((gId) => {
            const slide = s.slides[gId]
            if (!slide) return
            const gRefs = map.get(gId) || []

            const lines: string[] = []
            gRefs.forEach((r) => {
                s.slides[r.id]?.items?.forEach((item: any) => {
                    if ((item.type || "text") !== "text") return
                    ;(item.lines || []).forEach((line: Line) => {
                        const v = getLineText(line).trim()
                        if (v) lines.push(v)
                    })
                })
            })

            const fingerprint = lines.map((l) => l.toLowerCase()).join("\n")
            const dupIndex = fingerprint ? seenContent.get(fingerprint) : undefined
            if (dupIndex !== undefined) {
                if (gId === activeGroupId) result[dupIndex].isCurrent = true
                if (seen.has(gId)) result[dupIndex].isSeen = true
                return
            }

            let explicitKey = ""
            for (const r of gRefs) {
                const key = r.data?.actions?.slide_shortcut?.key || slide.actions?.slide_shortcut?.key
                if (key) {
                    explicitKey = String(key).toLowerCase()
                    break
                }
            }
            const { type, label, badge } = classify((slide.group || "").trim(), explicitKey, verseCounter)

            if (fingerprint) seenContent.set(fingerprint, result.length)
            result.push({
                groupId: gId,
                firstSlideIndex: gRefs[0].layoutIndex ?? 0,
                label,
                badge,
                type,
                lines,
                isCurrent: gId === activeGroupId,
                isSeen: seen.has(gId)
            })
        })

        return result
    }

    function previewLines(lines: string[], l: Lang, count: LineCount): string[] {
        const filtered = filterLines(lines, l)
        return count === "all" ? filtered : filtered.slice(0, count)
    }

    // ── Actions ──────────────────────────────────────────────────────────────
    // what FreeShow is doing with the last requested stanza: queued in "next unseen", shown on stage, or nothing
    $: requested = $peekStanza && $peekStanza.showId === showId && $peekStanza.state !== "synced" ? $peekStanza : null
    $: peekedGroupId = requested?.groupId || ""
    $: requestState = requested?.state || ""

    function vibrate() {
        try {
            navigator.vibrate?.(25)
        } catch (e) {}
    }

    function tapCard(card: StanzaCard) {
        vibrate()

        if (mode === "live") {
            send("STAGE_JUMP", { index: card.firstSlideIndex, groupId: card.groupId })
            flashToast(`${card.label} is now live`)
            return
        }

        // tapping the stanza that is waiting in "next unseen" shows it on stage
        if (peekedGroupId === card.groupId && requestState === "queued") {
            send("STAGE_NEXT")
            flashToast(`${card.label} is now on stage`)
            return
        }

        send("PEEK_STANZA", { groupId: card.groupId, layoutIndex: card.firstSlideIndex })
        flashToast(`${card.label} requested`)
    }

    // same as the numpad: Next shows the queued stanza on stage, Sync goes back to the main screen
    const syncStage = () => (vibrate(), send("STAGE_SYNC"))
    const nextStanza = () => (vibrate(), send("STAGE_NEXT"))
    const toggleGuide = () => (vibrate(), send("MENU_TOGGLE"))

    // ── Toast ────────────────────────────────────────────────────────────────
    let toastMsg = ""
    let toastVisible = false
    let toastTimer: any = null
    function flashToast(msg: string) {
        toastMsg = msg
        toastVisible = true
        clearTimeout(toastTimer)
        toastTimer = setTimeout(() => (toastVisible = false), 1600)
    }

    onDestroy(() => {
        clearTimeout(toastTimer)
    })

    const COLUMN_OPTIONS: Columns[] = ["auto", 2, 3, 4]

    const LANG_OPTIONS: { id: Lang; label: string }[] = [
        { id: "original", label: "Both" },
        { id: "tamil", label: "தமிழ்" },
        { id: "tanglish", label: "Tanglish" }
    ]
</script>

<div class="app">
    <header class="top">
        <div class="title-block">
            {#if show}
                <h1>{show.name || "Untitled"}</h1>
                <p class="meta">
                    {#if requestState === "queued"}
                        <span class="pill amber">Next unseen · tap › to show</span>
                    {:else if requestState === "live"}
                        <span class="pill amber">On stage</span>
                    {:else if currentCard}
                        <span class="pill green"><span class="dot"></span>{currentCard.label}</span>
                    {/if}
                    <span>{cards.length} stanzas</span>
                    {#if mode === "live"}<span class="pill red">Live taps</span>{/if}
                </p>
            {:else}
                <h1 class="idle">No song live</h1>
                <p class="meta"><span>Waiting for FreeShow…</span></p>
            {/if}
        </div>

        <button class="icon-btn" on:click={() => (settingsOpen = true)} aria-label="Settings">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <line x1="4" y1="6" x2="20" y2="6" /><line x1="4" y1="12" x2="20" y2="12" /><line x1="4" y1="18" x2="20" y2="18" />
                <circle cx="9" cy="6" r="2" fill="var(--bg)" /><circle cx="15" cy="12" r="2" fill="var(--bg)" /><circle cx="7" cy="18" r="2" fill="var(--bg)" />
            </svg>
        </button>
    </header>

    <main class="scroll">
        {#if !cards.length}
            <div class="empty">
                <svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="18" cy="16" r="3" /></svg>
                <p>Play a song in FreeShow and its stanzas will show up here.</p>
            </div>
        {:else}
            <div class="grid" class:auto={columns === "auto"} style={columns === "auto" ? "" : `--cols: ${columns}`}>
                {#each cards as card (card.groupId)}
                    {@const lines = previewLines(card.lines, lang, lineCount)}
                    <button class="card" class:current={card.isCurrent} class:seen={card.isSeen && !card.isCurrent} class:peeked={peekedGroupId === card.groupId} style="--c: {TYPE_COLORS[card.type]}" on:click={() => tapCard(card)}>
                        <div class="card-head">
                            <span class="num">{card.badge}</span>
                            <span class="label">{card.label}</span>
                            {#if card.isCurrent}
                                <span class="state now">NOW</span>
                            {:else if card.isSeen}
                                <span class="state done" aria-label="Sung">✓</span>
                            {/if}
                        </div>
                        <div class="lyrics">
                            {#if lines.length}
                                {#each lines as line}<span>{line}</span>{/each}
                            {:else}
                                <span class="muted">No lyrics</span>
                            {/if}
                        </div>
                        {#if peekedGroupId === card.groupId}
                            <span class="progress" class:static={requestState === "queued"}></span>
                        {/if}
                    </button>
                {/each}
            </div>
        {/if}
    </main>

    <nav class="bottom">
        <button class="nav" on:click={syncStage} aria-label="Sync stage with main screen">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6" /></svg>
        </button>
        <button class="nav guide" class:open={$showStanzaMenu} on:click={toggleGuide}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2" /><line x1="15" y1="4" x2="15" y2="20" /></svg>
            Guide
        </button>
        <button class="nav" on:click={nextStanza} aria-label="Show next stanza on stage">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6" /></svg>
        </button>
    </nav>

    {#if settingsOpen}
        <!-- svelte-ignore a11y-click-events-have-key-events a11y-no-static-element-interactions -->
        <div class="backdrop" on:click={() => (settingsOpen = false)}></div>
        <section class="sheet" role="dialog" aria-label="Settings">
            <div class="grabber"></div>
            <div class="sheet-head">
                <h2>Settings</h2>
                <button class="done" on:click={() => (settingsOpen = false)}>Done</button>
            </div>

            <div class="setting">
                <span class="setting-label">Lyrics language</span>
                <div class="segmented">
                    {#each LANG_OPTIONS as opt}
                        <button class:active={lang === opt.id} on:click={() => (lang = opt.id)}>{opt.label}</button>
                    {/each}
                </div>
                <span class="hint">Songs without Tamil/transliteration pairs always show as written.</span>
            </div>

            <div class="setting">
                <span class="setting-label">When I tap a stanza</span>
                <div class="segmented">
                    <button class:active={mode === "peek"} on:click={() => (mode = "peek")}>Peek on stage</button>
                    <button class:active={mode === "live"} class:danger={mode === "live"} on:click={() => (mode = "live")}>Go live</button>
                </div>
                <span class="hint">
                    {mode === "peek" ? "Sends it to the stage display (queued or shown for a few seconds, as set in FreeShow). The audience screen doesn't change." : "Moves the main output to that stanza."}
                </span>
            </div>

            <div class="setting">
                <span class="setting-label">Columns</span>
                <div class="segmented">
                    {#each COLUMN_OPTIONS as opt}
                        <button class:active={columns === opt} on:click={() => (columns = opt)}>{opt === "auto" ? "Auto" : opt}</button>
                    {/each}
                </div>
                <span class="hint">Auto fits the screen: 2 on a phone, more on a tablet or in landscape.</span>
            </div>

            <div class="setting">
                <span class="setting-label">Lines per card</span>
                <div class="segmented">
                    {#each LINE_OPTIONS as opt}
                        <button class:active={lineCount === opt} on:click={() => (lineCount = opt)}>{opt === "all" ? "All" : opt}</button>
                    {/each}
                </div>
                <span class="hint">Counts lines in the language you picked above.</span>
            </div>
        </section>
    {/if}
</div>

<div class="toast" class:show={toastVisible}>{toastMsg}</div>

<style>
    .app {
        --bg: #0b0d12;
        --surface: #151821;
        --surface-2: #1c202b;
        --line: rgba(255, 255, 255, 0.07);
        --text: #f4f5f8;
        --dim: #8a90a0;
        --green: #3ddc97;
        --amber: #f5b83d;
        --red: #ff6b6b;
        --accent: #8b7cf6;

        position: fixed;
        inset: 0;
        display: flex;
        flex-direction: column;
        height: 100dvh;
        background: var(--bg);
        color: var(--text);
        font-family:
            "Inter",
            -apple-system,
            BlinkMacSystemFont,
            "Segoe UI",
            system-ui,
            "Noto Sans Tamil",
            sans-serif;
        -webkit-font-smoothing: antialiased;
        touch-action: manipulation;
        user-select: none;
        -webkit-user-select: none;
    }

    button {
        font: inherit;
        color: inherit;
        border: none;
        background: none;
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
    }

    /* ── Header ── */
    .top {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 14px 16px 12px;
        padding-top: max(14px, env(safe-area-inset-top));
        border-bottom: 1px solid var(--line);
        flex-shrink: 0;
    }
    .title-block {
        flex: 1;
        min-width: 0;
    }
    h1 {
        margin: 0;
        font-size: 18px;
        font-weight: 700;
        letter-spacing: -0.01em;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }
    h1.idle {
        color: var(--dim);
    }
    .meta {
        margin: 6px 0 0;
        display: flex;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
        font-size: 12px;
        color: var(--dim);
    }
    .pill {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 3px 8px;
        border-radius: 999px;
        font-size: 11px;
        font-weight: 600;
    }
    .pill.green {
        background: rgba(61, 220, 151, 0.12);
        color: var(--green);
    }
    .pill.amber {
        background: rgba(245, 184, 61, 0.14);
        color: var(--amber);
    }
    .pill.red {
        background: rgba(255, 107, 107, 0.14);
        color: var(--red);
    }
    .pill .dot {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: currentColor;
        animation: pulse 1.6s ease-in-out infinite;
    }
    @keyframes pulse {
        50% {
            opacity: 0.35;
        }
    }

    .icon-btn {
        flex-shrink: 0;
        width: 42px;
        height: 42px;
        display: grid;
        place-items: center;
        border-radius: 12px;
        background: var(--surface);
        border: 1px solid var(--line);
        color: var(--text);
    }
    .icon-btn:active {
        background: var(--surface-2);
    }

    /* ── Grid ── */
    .scroll {
        flex: 1;
        overflow-y: auto;
        -webkit-overflow-scrolling: touch;
        padding: 12px;
    }
    .grid {
        --cols: 2;
        display: grid;
        grid-template-columns: repeat(var(--cols), minmax(0, 1fr));
        gap: 10px;
        max-width: 1400px;
        margin: 0 auto;
    }
    /* Auto: phone portrait 2, small landscape / tablet portrait 3, tablet landscape 4, large 5 */
    @media (min-width: 600px) {
        .grid.auto {
            --cols: 3;
        }
    }
    @media (min-width: 960px) {
        .grid.auto {
            --cols: 4;
        }
    }
    @media (min-width: 1280px) {
        .grid.auto {
            --cols: 5;
        }
    }
    @media (min-width: 768px) {
        .grid {
            gap: 14px;
        }
        .card {
            padding: 16px 16px 18px;
        }
        .lyrics {
            font-size: 17px;
        }
    }

    .card {
        position: relative;
        display: flex;
        flex-direction: column;
        gap: 10px;
        padding: 12px 12px 14px;
        border-radius: 16px;
        background: var(--surface);
        border: 1px solid var(--line);
        text-align: left;
        overflow: hidden;
        transition:
            transform 0.12s ease,
            background 0.2s ease,
            border-color 0.2s ease,
            opacity 0.2s ease;
    }
    .card:active {
        transform: scale(0.97);
        background: var(--surface-2);
    }
    .card.seen {
        opacity: 0.55;
    }
    .card.current {
        border-color: rgba(61, 220, 151, 0.55);
        background: linear-gradient(180deg, rgba(61, 220, 151, 0.1), rgba(61, 220, 151, 0.03));
        opacity: 1;
    }
    .card.peeked {
        border-color: rgba(245, 184, 61, 0.7);
        opacity: 1;
    }

    .card-head {
        display: flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
    }
    .num {
        flex-shrink: 0;
        width: 26px;
        height: 26px;
        display: grid;
        place-items: center;
        border-radius: 8px;
        font-size: 13px;
        font-weight: 800;
        color: var(--c);
        background: color-mix(in srgb, var(--c) 16%, transparent);
    }
    .card.current .num {
        color: #06140e;
        background: var(--green);
    }
    .label {
        flex: 1;
        min-width: 0;
        font-size: 11px;
        font-weight: 700;
        letter-spacing: 0.06em;
        text-transform: uppercase;
        color: var(--dim);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }
    .state {
        flex-shrink: 0;
        font-size: 10px;
        font-weight: 800;
        letter-spacing: 0.06em;
    }
    .state.now {
        color: var(--green);
    }
    .state.done {
        color: var(--dim);
        font-size: 12px;
    }

    .lyrics {
        display: flex;
        flex-direction: column;
        gap: 4px;
        font-size: 15px;
        font-weight: 600;
        line-height: 1.35;
        color: var(--text);
    }
    .lyrics span {
        display: -webkit-box;
        -webkit-line-clamp: 2;
        line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
        word-break: break-word;
    }
    .lyrics .muted {
        color: var(--dim);
        font-weight: 500;
    }

    .progress {
        position: absolute;
        left: 0;
        bottom: 0;
        height: 3px;
        width: 100%;
        background: var(--amber);
        transform-origin: left;
        opacity: 0.9;
    }
    .progress.static {
        opacity: 0.45;
    }
    @keyframes drain {
        from {
            transform: scaleX(1);
        }
        to {
            transform: scaleX(0);
        }
    }

    /* ── Empty ── */
    .empty {
        height: 100%;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 14px;
        padding: 40px;
        color: var(--dim);
        text-align: center;
    }
    .empty svg {
        opacity: 0.5;
    }
    .empty p {
        margin: 0;
        max-width: 240px;
        font-size: 14px;
        line-height: 1.5;
    }

    /* ── Bottom bar ── */
    .bottom {
        display: grid;
        grid-template-columns: 1fr 1.3fr 1fr;
        gap: 10px;
        padding: 10px 12px;
        padding-bottom: max(10px, env(safe-area-inset-bottom));
        border-top: 1px solid var(--line);
        background: var(--bg);
        flex-shrink: 0;
    }
    .nav {
        height: 54px;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        border-radius: 14px;
        background: var(--surface);
        border: 1px solid var(--line);
        font-size: 14px;
        font-weight: 600;
    }
    .nav:active {
        transform: scale(0.97);
        background: var(--surface-2);
    }
    .nav.guide.open {
        background: rgba(245, 184, 61, 0.14);
        border-color: rgba(245, 184, 61, 0.45);
        color: var(--amber);
    }

    /* Landscape phones: give the cards the height */
    @media (max-height: 500px) {
        .top {
            padding-top: max(8px, env(safe-area-inset-top));
            padding-bottom: 8px;
        }
        .meta {
            margin-top: 2px;
        }
        h1 {
            font-size: 16px;
        }
        .icon-btn {
            width: 36px;
            height: 36px;
        }
        .scroll {
            padding: 8px max(12px, env(safe-area-inset-left)) 8px max(12px, env(safe-area-inset-right));
        }
        .bottom {
            padding-top: 6px;
            padding-bottom: max(6px, env(safe-area-inset-bottom));
        }
        .nav {
            height: 42px;
        }
        .sheet {
            max-height: 92dvh;
            overflow-y: auto;
        }
    }
    @media (min-width: 768px) {
        .bottom {
            grid-template-columns: 1fr 1fr 1fr;
            max-width: 720px;
            width: 100%;
            margin: 0 auto;
            border-top: none;
        }
    }

    /* ── Settings sheet ── */
    .backdrop {
        position: fixed;
        inset: 0;
        background: rgba(0, 0, 0, 0.55);
        animation: fade 0.2s ease;
        z-index: 50;
    }
    .sheet {
        position: fixed;
        left: 0;
        right: 0;
        bottom: 0;
        z-index: 51;
        max-width: 560px;
        margin: 0 auto;
        padding: 8px 16px max(20px, env(safe-area-inset-bottom));
        background: var(--surface);
        border-radius: 20px 20px 0 0;
        border-top: 1px solid var(--line);
        max-height: 90dvh;
        overflow-y: auto;
        overscroll-behavior: contain;
        animation: rise 0.25s cubic-bezier(0.2, 0.8, 0.2, 1);
    }
    @keyframes fade {
        from {
            opacity: 0;
        }
    }
    @keyframes rise {
        from {
            transform: translateY(100%);
        }
    }
    .grabber {
        width: 36px;
        height: 4px;
        border-radius: 2px;
        background: rgba(255, 255, 255, 0.18);
        margin: 0 auto 10px;
    }
    .sheet-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        margin-bottom: 8px;
    }
    h2 {
        margin: 0;
        font-size: 17px;
        font-weight: 700;
    }
    .done {
        padding: 8px 12px;
        font-size: 15px;
        font-weight: 600;
        color: var(--accent);
    }
    .setting {
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding: 14px 0;
        border-top: 1px solid var(--line);
    }
    .setting-label {
        font-size: 13px;
        font-weight: 600;
        color: var(--dim);
    }
    .hint {
        font-size: 12px;
        line-height: 1.4;
        color: var(--dim);
    }
    .segmented {
        display: flex;
        gap: 4px;
        padding: 4px;
        border-radius: 12px;
        background: var(--bg);
    }
    .segmented button {
        flex: 1;
        min-height: 40px;
        padding: 0 8px;
        border-radius: 9px;
        font-size: 14px;
        font-weight: 600;
        color: var(--dim);
    }
    .segmented button.active {
        background: var(--surface-2);
        color: var(--text);
        box-shadow: 0 1px 2px rgba(0, 0, 0, 0.4);
    }
    .segmented button.active.danger {
        color: var(--red);
    }

    /* ── Toast ── */
    .toast {
        position: fixed;
        left: 50%;
        bottom: calc(88px + env(safe-area-inset-bottom));
        transform: translate(-50%, 12px);
        padding: 9px 16px;
        border-radius: 999px;
        background: #262a36;
        color: #fff;
        font-family:
            "Inter",
            -apple-system,
            system-ui,
            sans-serif;
        font-size: 13px;
        font-weight: 600;
        white-space: nowrap;
        box-shadow: 0 6px 20px rgba(0, 0, 0, 0.4);
        opacity: 0;
        pointer-events: none;
        transition:
            opacity 0.2s ease,
            transform 0.2s ease;
        z-index: 60;
    }
    .toast.show {
        opacity: 1;
        transform: translate(-50%, 0);
    }
</style>
