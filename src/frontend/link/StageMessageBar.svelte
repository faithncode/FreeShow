<script lang="ts">
    import Icon from "../components/helpers/Icon.svelte"
    import T from "../components/helpers/T.svelte"
    import MaterialButton from "../components/inputs/MaterialButton.svelte"
    import { dictionary, outputs, special, stageMessage } from "../stores"
    import { translateText } from "../utils/language"
    import { getLinkedName } from "./link"
    import { linkStatus } from "./linkStore"
    import { hideStageMessage, showStageMessage } from "./stageMessage"

    // write a message on the stage monitors

    $: link = $special.link || {}
    $: isLinked = !!(link.role && link.enabled)
    $: hasStage = isLinked || Object.values($outputs).some((a) => a.stageOutput && a.enabled)
    $: missing = isLinked && $linkStatus.state !== "connected"

    let open = false
    let text = ""
    const focus = (elem: HTMLInputElement) => elem.focus()

    const times = [0, 10, 30, 60]
    $: seconds = Number($special.stageMessageSeconds) || 0
    $: recent = ($special.stageMessages || []) as string[]

    function show(message: string) {
        if (!message.trim()) return
        showStageMessage(message, seconds)
        text = ""
    }
    const forget = (message: string) => special.update((a) => ({ ...a, stageMessages: (a.stageMessages || []).filter((b: string) => b !== message) }))
</script>

{#if hasStage || $stageMessage}
    <div class="stageMessageBar">
        {#if $stageMessage}
            <div class="current" role="status">
                <span class="text">
                    <span class="label"><T id={missing ? "stage_message.only_here" : "stage_message.showing"} /></span>
                    <span class="value">{$stageMessage.text}</span>
                </span>
                <button class="hide" on:click={hideStageMessage}><T id="stage_message.hide" /></button>
            </div>
        {/if}

        <MaterialButton style="width: 100%;padding: 5px;font-size: 0.75em;" title="stage_message.tip" isActive={open} on:click={() => (open = !open)}>
            <Icon id="stage" white={open} size={0.9} />
            <T id="stage_message.title" />
        </MaterialButton>

        {#if open}
            <form on:submit|preventDefault={() => show(text)}>
                <input type="text" maxlength="300" placeholder={translateText("stage_message.placeholder", $dictionary)} aria-label={translateText("stage_message.placeholder", $dictionary)} bind:value={text} use:focus />
                <button class="send" type="submit" disabled={!text.trim()}><T id="stage_message.show" /></button>
            </form>
            <div class="times">
                {#each times as time}
                    <button class:active={seconds === time} on:click={() => special.update((a) => ({ ...a, stageMessageSeconds: time }))}>
                        {#if time}{time} s{:else}<T id="stage_message.until_hidden" />{/if}
                    </button>
                {/each}
            </div>
            {#if missing}
                <p>{translateText("stage_message.not_linked", $dictionary, [getLinkedName(link, $linkStatus) || translateText("link.title", $dictionary)])}</p>
            {/if}
            {#if recent.length}
                <div class="recent">
                    {#each recent as message (message)}
                        <div>
                            <button class="again" title={translateText("stage_message.show", $dictionary)} on:click={() => show(message)}>{message}</button>
                            <button class="forget" title={translateText("actions.delete", $dictionary)} aria-label={translateText("actions.delete", $dictionary)} on:click={() => forget(message)}>✕</button>
                        </div>
                    {/each}
                </div>
            {/if}
        {/if}
    </div>
{/if}

<style>
    .stageMessageBar {
        display: flex;
        flex-direction: column;
        gap: 4px;
        margin: 0 5px 5px;
    }
    button {
        border: none;
        font: inherit;
        color: var(--text);
        background-color: var(--primary-darker);
        cursor: pointer;
    }
    button:hover:not(:disabled) {
        background-color: var(--hover);
    }

    .current {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 5px 5px 5px 10px;
        border-radius: 8px;
        background-color: #ffd400;
        color: #000000;
    }
    .text {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
    }
    .label {
        font-size: 0.65em;
    }
    .value {
        font-size: 0.85em;
        font-weight: bold;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    .hide {
        padding: 6px 12px;
        border-radius: 6px;
        background-color: #000000;
        color: #ffffff;
        font-size: 0.8em;
    }
    .hide:hover {
        background-color: #333333 !important;
    }

    form {
        display: flex;
        gap: 4px;
    }
    input {
        flex: 1;
        min-width: 0;
        padding: 8px 10px;
        border: 1px solid var(--primary-lighter);
        border-radius: 6px;
        background-color: var(--primary-darkest);
        color: var(--text);
        font: inherit;
        font-size: 0.85em;
    }
    .send {
        padding: 0 14px;
        border-radius: 6px;
        background-color: var(--secondary) !important;
        color: var(--secondary-text);
        font-size: 0.8em;
    }
    .send:disabled {
        opacity: 0.4;
        cursor: default;
    }

    .times {
        display: flex;
        gap: 4px;
    }
    .times button {
        flex: 1;
        padding: 4px;
        border-radius: 6px;
        font-size: 0.7em;
        white-space: nowrap;
    }
    .times .active {
        background-color: var(--focus);
        outline: 1px solid var(--secondary);
    }

    p {
        font-size: 0.7em;
        white-space: normal;
        opacity: 0.8;
    }

    .recent {
        max-height: 130px;
        overflow-y: auto;
        border-radius: 6px;
    }
    .recent div {
        display: flex;
    }
    .again {
        flex: 1;
        min-width: 0;
        padding: 6px 10px;
        font-size: 0.8em;
        text-align: start;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    .forget {
        padding: 0 10px;
        font-size: 0.7em;
    }
</style>
