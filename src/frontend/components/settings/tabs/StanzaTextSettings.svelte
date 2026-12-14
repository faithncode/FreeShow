<script lang="ts">
    import { STANZA_LANGUAGES, type StageTextSettings } from "../../../../common/stanza"
    import { dictionary, outputs, special, stageShows } from "../../../stores"
    import { translateText } from "../../../utils/language"
    import T from "../../helpers/T.svelte"
    import InputRow from "../../input/InputRow.svelte"
    import Title from "../../input/Title.svelte"
    import MaterialDropdown from "../../inputs/MaterialDropdown.svelte"
    import MaterialNumberInput from "../../inputs/MaterialNumberInput.svelte"
    import MaterialToggleSwitch from "../../inputs/MaterialToggleSwitch.svelte"

    // The text on the stanza buttons and on the stage monitor. Only used on this computer.
    export let title = true

    $: buttonLanguages = STANZA_LANGUAGES.map(({ id, label }) => ({ value: id, label: id === "original" ? translateText("stage.filter_both", $dictionary) : label }))

    // STAGE MONITOR

    // set on all the stage layouts, their boxes are not changed
    $: layouts = Object.values($stageShows)
    $: wholeStanza = !!layouts.length && layouts.every((a) => a.settings?.wholeStanza)
    $: stageLanguage = layouts.length && layouts.every((a) => a.settings?.stanzaLanguage === layouts[0].settings?.stanzaLanguage) ? layouts[0].settings?.stanzaLanguage || "layout" : "layout"

    $: stageModes = [
        { value: "slide", label: translateText("stanza_text.by_layout", $dictionary) },
        { value: "stanza", label: translateText("stanza_text.whole", $dictionary) }
    ]
    $: stageLanguages = [{ value: "layout", label: translateText("stanza_text.by_layout", $dictionary) }, ...buttonLanguages.map((a) => ({ ...a, value: a.value === "original" ? "both" : a.value }))]

    // MAIN SCREEN

    $: mainOutputs = Object.entries($outputs).filter(([_, a]) => !a.stageOutput && a.enabled)

    function updateOutput(id: string, wholeStanza: boolean) {
        outputs.update((a) => {
            if (a[id]) a[id].wholeStanza = wholeStanza
            return a
        })
    }

    function updateStage(values: StageTextSettings) {
        stageShows.update((a) => Object.fromEntries(Object.entries(a).map(([id, layout]) => [id, { ...layout, settings: { ...layout.settings, ...values } }])))
    }
</script>

{#if title}
    <Title label="stanza_text.title" icon="stage" />
{/if}

<MaterialDropdown label="stanza_text.buttons" options={buttonLanguages} value={$special.stanzaLanguage || "original"} on:change={(e) => special.update((a) => ({ ...a, stanzaLanguage: e.detail }))} />
<MaterialNumberInput label="stanza_text.card_lines" value={Number($special.stanzaCardLines) || 0} defaultValue={0} min={0} max={30} on:change={(e) => special.update((a) => ({ ...a, stanzaCardLines: e.detail }))} />
<MaterialToggleSwitch label="stanza_text.show_main" checked={$special.stanzaShowMain !== false} defaultValue={true} on:change={(e) => special.update((a) => ({ ...a, stanzaShowMain: e.detail }))} />
<MaterialToggleSwitch label="stanza_text.show_repeats" checked={$special.stanzaShowRepeats !== false} defaultValue={true} on:change={(e) => special.update((a) => ({ ...a, stanzaShowRepeats: e.detail }))} />
<InputRow>
    <MaterialDropdown label="stanza_text.stage" options={stageModes} value={wholeStanza ? "stanza" : "slide"} on:change={(e) => updateStage({ wholeStanza: e.detail === "stanza" })} />
    <MaterialDropdown label="stanza_text.stage_language" options={stageLanguages} value={stageLanguage} on:change={(e) => updateStage({ stanzaLanguage: e.detail === "layout" ? "" : e.detail })} />
</InputRow>
<p class="note"><T id="stanza_text.tip" /></p>

{#each mainOutputs as [id, output] (id)}
    <MaterialToggleSwitch label="{translateText('stanza_text.main_whole', $dictionary)}{mainOutputs.length > 1 ? ` (${output.name})` : ''}" checked={!!output.wholeStanza} defaultValue={false} on:change={(e) => updateOutput(id, e.detail)} />
{/each}
<p class="note"><T id="stanza_text.main_tip" /></p>

<style>
    .note {
        font-size: 0.7em;
        opacity: 0.8;
        white-space: normal;
        text-align: start;
        padding: 8px 0;
    }
</style>
