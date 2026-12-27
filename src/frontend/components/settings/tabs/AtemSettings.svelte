<!-- The cameras of an ATEM switcher follow the Live Sermon slides -->

<script lang="ts">
    import { atemStatus, dictionary, special } from "../../../stores"
    import { getAtemConfig, updateAtemConfig } from "../../../utils/atemLink"
    import { translateText } from "../../../utils/language"
    import T from "../../helpers/T.svelte"
    import InputRow from "../../input/InputRow.svelte"
    import Title from "../../input/Title.svelte"
    import MaterialNumberInput from "../../inputs/MaterialNumberInput.svelte"
    import MaterialTextInput from "../../inputs/MaterialTextInput.svelte"
    import MaterialToggleSwitch from "../../inputs/MaterialToggleSwitch.svelte"

    $: config = getConfig($special)
    const getConfig = (_updater: any) => getAtemConfig()

    const cameras = ["1", "2", "3", "4"]
    const setCamera = (camera: string, input: number) => updateAtemConfig({ cameras: { ...config.cameras, [camera]: input } })

    $: isConnected = $atemStatus.state === "connected"
    $: isWrong = $atemStatus.state === "error" || !!$atemStatus.message
</script>

<Title label="atem.title" icon="camera" />

<InputRow>
    <MaterialTextInput style="flex: 1;" label="atem.address" value={config.address} placeholder="192.168.0.100" on:change={(e) => updateAtemConfig({ address: (e.detail || "").trim() })} />
    <MaterialToggleSwitch label="" checked={!!config.enabled} disabled={!config.address && !config.enabled} on:change={(e) => updateAtemConfig({ enabled: e.detail })} />
</InputRow>

{#if config.address}
    <InputRow>
        {#each cameras as camera}
            <MaterialNumberInput label={translateText(`atem.camera_${camera}`, $dictionary)} value={config.cameras[camera]} min={1} max={40} on:change={(e) => setCamera(camera, e.detail)} />
        {/each}
    </InputRow>
{/if}

{#if config.enabled}
    <p class="status" role="status">
        <span class="dot" class:isConnected class:isWrong />
        <T id="atem.{$atemStatus.state}" />
        {#if $atemStatus.message}<span>{$atemStatus.message}</span>{/if}
    </p>
{/if}
<p class="tip"><T id="atem.tip" /></p>

<style>
    .status {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 10px 12px;
        white-space: normal;
    }
    .dot {
        flex: none;
        width: 11px;
        height: 11px;
        border-radius: 50%;
        background: #ffc046;
    }
    .dot.isConnected {
        background: #3fc77a;
    }
    .dot.isWrong {
        background: #ff5454;
    }
    .tip {
        padding: 0 12px 10px;
        font-size: 0.85em;
        opacity: 0.65;
        white-space: normal;
    }
</style>
