<script lang="ts">
    import { DEFAULT_IDLE_SECONDS, DEFAULT_SECONDS, FIRST_ACTIONS, getAlertSeconds, getIdleSeconds, getPressSettings, LINKED_ACTIONS, SECOND_ACTIONS, type PressSource } from "../../stage/stanzaPress"
    import { dictionary, special } from "../../../stores"
    import { translateText } from "../../../utils/language"
    import T from "../../helpers/T.svelte"
    import InputRow from "../../input/InputRow.svelte"
    import Title from "../../input/Title.svelte"
    import MaterialDropdown from "../../inputs/MaterialDropdown.svelte"
    import MaterialNumberInput from "../../inputs/MaterialNumberInput.svelte"

    // What picking a stanza does, for each way to pick one. Only used on this computer.
    export let only: PressSource | "" = ""

    $: sources = (only ? [only] : ["app", "numpad", "phone", ...($special.link?.role ? ["linked"] : [])]) as PressSource[]
    $: settings = sources.map((source) => ({ source, ...getPressSettings($special, source) }))

    const toOptions = (actions: string[], _updater: any) => actions.map((value) => ({ value, label: translateText("stanza_press." + value) }))
    $: first = toOptions(FIRST_ACTIONS, $dictionary)
    $: second = toOptions(SECOND_ACTIONS, $dictionary)
    $: linked = toOptions(LINKED_ACTIONS, $dictionary)

    function update(source: PressSource, values: any) {
        special.update((a) => ({ ...a, stanzaPress: { ...a.stanzaPress, [source]: { ...a.stanzaPress?.[source], ...values } } }))
    }
    function updateTime(key: "alertSeconds" | "idleSeconds", value: number) {
        special.update((a) => ({ ...a, stanzaPress: { ...a.stanzaPress, [key]: value } }))
    }
</script>

{#if !only}
    <Title label="stanza_press.title" icon="stage" />
{/if}

{#each settings as { source, first: firstAction, second: secondAction, seconds } (source)}
    {#if !only}
        <p class="source"><T id="stanza_press.source_{source}" /></p>
    {/if}
    <InputRow>
        {#if source === "linked"}
            <MaterialDropdown label="stanza_press.linked_press" options={linked} value={firstAction} on:change={(e) => update(source, { first: e.detail })} />
        {:else}
            <MaterialDropdown label="stanza_press.first" options={first} value={firstAction} on:change={(e) => update(source, { first: e.detail })} />
            {#if firstAction !== "off"}
                <MaterialDropdown label="stanza_press.second" options={second} value={secondAction} on:change={(e) => update(source, { second: e.detail })} />
            {/if}
        {/if}
    </InputRow>
    {#if firstAction === "peek" || (firstAction !== "off" && secondAction === "peek")}
        <MaterialNumberInput label="stanza_press.seconds" value={seconds} defaultValue={DEFAULT_SECONDS} min={1} max={60} on:change={(e) => update(source, { seconds: e.detail })} />
    {/if}
{/each}

{#if !only}
    <p class="source"><T id="stanza_press.times" /></p>
    <InputRow>
        <MaterialNumberInput label="stanza_press.alert_seconds" value={getAlertSeconds($special)} defaultValue={DEFAULT_SECONDS} min={1} max={60} on:change={(e) => updateTime("alertSeconds", e.detail)} />
        <MaterialNumberInput label="stanza_press.idle_seconds" value={getIdleSeconds($special)} defaultValue={DEFAULT_IDLE_SECONDS} min={0} max={600} on:change={(e) => updateTime("idleSeconds", e.detail)} />
    </InputRow>
{/if}
<p class="note"><T id="stanza_press.tip" /></p>

<style>
    .source {
        font-size: 0.8em;
        font-weight: bold;
        padding: 12px 0 5px;
    }
    .note {
        font-size: 0.7em;
        opacity: 0.8;
        white-space: normal;
        text-align: start;
        padding: 8px 0;
    }
</style>
