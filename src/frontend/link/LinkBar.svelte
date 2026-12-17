<script lang="ts">
    import Icon from "../components/helpers/Icon.svelte"
    import T from "../components/helpers/T.svelte"
    import MaterialButton from "../components/inputs/MaterialButton.svelte"
    import { getLiveSlide } from "../components/stage/stageRequests"
    import { activePage, activeProject, activeShow, dictionary, outputs, projects, settingsTab, shows, special } from "../stores"
    import { translateText } from "../utils/language"
    import { getLinkedName, getLinkStatusText, isFollowing, isStanzaView, setControl, setFollowing, setStageMode, setStanzaView, showLinkedSlide, switchComputer } from "./link"
    import { getSlideKey } from "./linkMerge"
    import { linkControl, linkLive, linkNews, linkProgress, linkStatus, type LinkNews } from "./linkStore"

    // what the other computer shows, and if this one follows it

    $: link = $special.link || {}
    $: connected = $linkStatus.state === "connected"
    $: following = isFollowing(link)

    $: live = connected ? $linkLive : null
    $: text = !link.enabled ? translateText("link.role_off", $dictionary) : !connected ? getLinkStatusText($linkStatus, $dictionary) : live?.slide || live?.unsupported ? [live.stanza, live.song].filter(Boolean).join(" · ") || translateText("link.other_content", $dictionary) : translateText("link.nothing", $dictionary)

    $: isSame = !!live?.slide && getSlideKey(live.slide) === getSlideKey(getCurrent($outputs))
    const getCurrent = (_updater: any) => getLiveSlide()

    // SAVED COMPUTERS

    $: saved = link.role === "client" ? link.saved || [] : []
    $: name = getLinkedName(link, $linkStatus)
    let switchOpen = false
    function pick(id: string) {
        switchOpen = false
        switchComputer(id)
    }

    // NEWS

    let newsOpen = false
    $: newCount = $linkNews.filter((a) => a.isNew).length
    function toggleNews() {
        newsOpen = !newsOpen
        // they stay marked while the list is open
        if (!newsOpen) linkNews.update((a) => a.map((b) => ({ ...b, isNew: false })))
    }
    function openNews(item: LinkNews) {
        if (item.type === "project" && $projects[item.id]) activeProject.set(item.id)
        else if (item.type !== "project" && $shows[item.id]) activeShow.set({ id: item.id, type: "show" })
    }
    const getTime = (time: number) => new Date(time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })

    $: stanzaView = isStanzaView($special)
    $: mainStage = link.role === "client" && link.stageMode === "main"

    function openSettings() {
        settingsTab.set("connection")
        activePage.set("settings")
    }
</script>

{#if link.role && (link.enabled || saved.length)}
    <div class="link" class:connected class:error={!connected && !!$linkStatus.error}>
        <button class="info" data-title={getLinkStatusText($linkStatus, $dictionary)} on:click={openSettings}>
            <span class="dot"></span>
            <span class="text">
                <span class="name">{name || translateText("link.title", $dictionary)}{#if connected && link.role === "host" && live?.following === false}&nbsp;· <T id="link.not_following_short" />{/if}</span>
                {#if $linkProgress}
                    <span class="live"><T id="link.syncing" /> {$linkProgress.done}/{$linkProgress.total}</span>
                {:else}
                    <!-- highlighted every time it changes -->
                    {#key text}
                        <span class="live" class:changed={connected}>{text}</span>
                    {/key}
                {/if}
            </span>
        </button>

        {#if connected && !following && live?.slide && !isSame}
            <MaterialButton style="padding: 6px;" title="link.show_once" on:click={() => showLinkedSlide()}>
                <Icon id="play" white />
            </MaterialButton>
        {/if}
        {#if link.enabled}
        <MaterialButton style="padding: 6px 10px;font-size: 0.8em;" title="link.follow" variant="outlined" isActive={following} on:click={() => setFollowing(!following)}>
            <T id={following ? "link.follow_on" : "link.follow_off"} />
        </MaterialButton>
        {/if}
    </div>

    {#if connected && link.role === "host" && $linkControl === "client"}
        <div class="control">
            <span>{translateText("link.control_banner", $dictionary, [name])}</span>
            <MaterialButton style="padding: 4px 10px;font-size: 0.8em;" variant="outlined" on:click={() => setControl("host")}><T id="link.control_take_back" /></MaterialButton>
        </div>
    {/if}

    <div class="buttons">
        {#if connected && link.role === "client"}
            <MaterialButton style="flex: 1;padding: 5px;font-size: 0.75em;" title={$linkControl === "client" ? "link.give_control_tip" : "link.take_control_tip"} isActive={$linkControl === "client"} on:click={() => setControl($linkControl === "client" ? "host" : "client")}>
                <T id={$linkControl === "client" ? "link.give_control" : "link.take_control"} />
            </MaterialButton>
        {/if}
        <MaterialButton style="flex: 1;padding: 5px;font-size: 0.75em;" title="link.stanza_view_tip" isActive={stanzaView} on:click={() => setStanzaView(!stanzaView)}>
            <Icon id="stage" white={stanzaView} size={0.9} />
            <T id="link.stanza_view" />
        </MaterialButton>
        {#if link.role === "client" && link.enabled}
            <MaterialButton style="flex: 1;padding: 5px;font-size: 0.75em;" title="link.stage_main_tip" isActive={mainStage} on:click={() => setStageMode(mainStage ? "own" : "main")}>
                <T id="link.stage_main" />
            </MaterialButton>
        {/if}
        {#if saved.length > 1 || (saved.length && !link.enabled)}
            <MaterialButton style="flex: 1;padding: 5px;font-size: 0.75em;" title="link.switch_tip" isActive={switchOpen} on:click={() => (switchOpen = !switchOpen)}>
                <Icon id="connection" white={switchOpen} size={0.9} />
                <T id="link.switch" />
            </MaterialButton>
        {/if}
        {#if $linkNews.length}
            <MaterialButton style="flex: 1;padding: 5px;font-size: 0.75em;" title="link.news_tip" isActive={newsOpen} on:click={toggleNews}>
                <T id="link.news" />
                {#if newCount}<span class="count">{newCount}</span>{/if}
            </MaterialButton>
        {/if}
    </div>

    <!-- the same page as on the stage monitor: choose its layout here once -->
    {#if mainStage && link.stageUrl}
        <iframe class="stagePreview" title="Main computer stage" src={link.stageUrl}></iframe>
    {/if}

    {#if switchOpen}
        <div class="news">
            {#each saved as computer (computer.id)}
                <button class="item" class:isNew={link.enabled && link.active === computer.id} on:click={() => pick(computer.id)}>
                    <span class="itemName">{computer.name}</span>
                    <span class="itemInfo">{computer.ip}</span>
                </button>
            {/each}
        </div>
    {/if}

    {#if newsOpen}
        <div class="news">
            {#each $linkNews as item (item.id)}
                <button class="item" class:isNew={item.isNew} disabled={item.type === "removed"} on:click={() => openNews(item)}>
                    <span class="itemName">{item.name}</span>
                    <span class="itemInfo"><T id="link.news_type_{item.type}" /> · {getTime(item.time)}</span>
                </button>
            {/each}
        </div>
    {/if}
{/if}

<style>
    .control {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin: 0 5px 5px;
        padding: 5px 8px;
        border-radius: 4px;
        border: 1px solid #e74c3c;
        font-size: 0.8em;
    }
    .stagePreview {
        display: block;
        width: calc(100% - 10px);
        margin: 0 5px 5px;
        aspect-ratio: 16 / 9;
        border: 1px solid var(--primary-lighter);
        border-radius: 4px;
        background-color: black;
    }
    .buttons {
        display: flex;
        gap: 4px;
        margin: 0 5px 5px;
    }
    .count {
        min-width: 18px;
        padding: 1px 5px;
        border-radius: 10px;
        background-color: var(--secondary);
        color: var(--secondary-text);
        font-size: 0.9em;
        text-align: center;
    }

    .news {
        max-height: 180px;
        overflow-y: auto;
        margin: 0 5px 5px;
        background-color: var(--primary-darker);
        border: 1px solid var(--primary-lighter);
        border-radius: 8px;
    }
    .item {
        width: 100%;
        display: flex;
        flex-direction: column;
        padding: 5px 10px;
        background: none;
        border: none;
        border-inline-start: 3px solid transparent;
        color: var(--text);
        font: inherit;
        text-align: start;
        cursor: pointer;
    }
    .item:hover:not(:disabled) {
        background-color: var(--hover);
    }
    .item.isNew {
        border-color: var(--secondary);
    }
    .itemName {
        font-size: 0.85em;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    .itemInfo {
        font-size: 0.65em;
        opacity: 0.7;
    }

    .link {
        display: flex;
        align-items: center;
        gap: 4px;
        margin: 0 5px 5px;
        padding: 4px 6px 4px 0;
        background-color: var(--primary-darker);
        border: 1px solid var(--primary-lighter);
        border-radius: 8px;
    }

    .info {
        flex: 1;
        min-width: 0;
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 2px 10px;
        background: none;
        border: none;
        color: var(--text);
        font: inherit;
        text-align: start;
        cursor: pointer;
    }
    .text {
        min-width: 0;
        display: flex;
        flex-direction: column;
    }
    .name {
        font-size: 0.65em;
        opacity: 0.7;
    }
    .live {
        font-size: 0.85em;
        border-radius: 4px;
    }
    .name,
    .live {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    .changed {
        animation: changed 1.5s ease-out;
    }
    @keyframes changed {
        from {
            background-color: var(--secondary);
        }
        to {
            background-color: transparent;
        }
    }

    .dot {
        flex-shrink: 0;
        width: 9px;
        height: 9px;
        border-radius: 50%;
        background-color: #f39c12;
    }
    .connected .dot {
        background-color: #2ecc71;
    }
    .error .dot {
        background-color: #e74c3c;
    }
</style>
