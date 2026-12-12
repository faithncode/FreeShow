<script lang="ts">
    import { onMount } from "svelte"
    import { Main } from "../../../../types/IPC/Main"
    import { LINK_PORT } from "../../../../types/Link"
    import { requestMain } from "../../../IPC/main"
    import { addNewComputer, createLinkCode, getLinkStatusText, isFollowing, removeSavedComputer, renameSavedComputer, saveCurrentComputer, setFollowing, setLinkConnection, setLinkRole, switchComputer, updateLinkSettings, type LinkSettings } from "../../../link/link"
    import { isSharing, type SavedComputer } from "../../../link/linkSaved"
    import { linkProgress, linkStatus } from "../../../link/linkStore"
    import { dictionary, special } from "../../../stores"
    import { translateText } from "../../../utils/language"
    import { confirmCustom, promptCustom } from "../../../utils/popup"
    import T from "../../helpers/T.svelte"
    import InputRow from "../../input/InputRow.svelte"
    import Title from "../../input/Title.svelte"
    import MaterialButton from "../../inputs/MaterialButton.svelte"
    import MaterialDropdown from "../../inputs/MaterialDropdown.svelte"
    import MaterialNumberInput from "../../inputs/MaterialNumberInput.svelte"
    import MaterialTextInput from "../../inputs/MaterialTextInput.svelte"
    import MaterialToggleSwitch from "../../inputs/MaterialToggleSwitch.svelte"

    // a computer can be on several networks (cable and Wi-Fi)
    let ips: string[] = []
    onMount(loadIPs)
    async function loadIPs() {
        const list: string[] = (await requestMain(Main.IP)) || []
        // not addresses another computer can reach: 169.254 = no network, 192.0.0 = phone hotspot
        const usable = list.filter((a) => !a.startsWith("169.254.") && !a.startsWith("192.0.0."))
        ips = usable.length ? usable : list
    }

    let link: LinkSettings
    $: link = $special.link || {}

    $: roles = ["", "host", "client"].map((value) => ({ value, label: translateText("link.role_" + (value || "off"), $dictionary) }))

    // the code only changes here, as the computers that have it saved can't connect after that
    async function newCode() {
        if (await confirmCustom(translateText("link.new_code_confirm", $dictionary))) updateLinkSettings({ code: createLinkCode() })
    }

    // SAVED COMPUTERS

    $: saved = link.saved || []
    $: isSaved = saved.some((a) => a.id === link.active)

    async function rename(computer: SavedComputer) {
        const name = await promptCustom(translateText("link.rename", $dictionary, [computer.name]))
        if (name) renameSavedComputer(computer.id, name)
    }
    async function remove(computer: SavedComputer) {
        if (await confirmCustom(translateText("link.remove_confirm", $dictionary, [computer.name]))) removeSavedComputer(computer.id)
    }

    $: canConnect = !!link.ip?.trim() && !!link.code?.trim()
    $: state = $linkStatus.state
</script>

<Title label="link.title" icon="connection" />

<MaterialDropdown label="link.role" value={link.role || ""} options={roles} on:change={(e) => setLinkRole(e.detail)} />

{#if link.role}
    {#if link.role === "host"}
        <div class="address">
            <div>
                <span><T id="link.ip" /></span>
                {#each ips as ip}
                    <b>{ip}</b>
                {/each}
            </div>
            <div>
                <span><T id="link.code" /></span>
                <b>{link.code || ""}</b>
            </div>
            <MaterialButton icon="refresh" title="link.new_code" on:click={newCode} />
        </div>
        <p class="note"><T id="link.host_tip" /></p>
    {:else}
        {#if saved.length}
            <div class="saved">
                {#each saved as computer (computer.id)}
                    <div class="computer" class:current={link.enabled && link.active === computer.id}>
                        <span class="name">
                            <b>{computer.name}</b>
                            <span>{computer.ip} · <T id={isSharing(computer) ? "link.shares" : "link.shares_not"} /></span>
                        </span>
                        {#if !link.enabled || link.active !== computer.id}
                            <MaterialButton variant="outlined" title="link.switch_tip" on:click={() => switchComputer(computer.id)}><T id="link.connect" /></MaterialButton>
                        {/if}
                        <MaterialButton icon="edit" title="actions.rename" on:click={() => rename(computer)} />
                        <MaterialButton icon="delete" title="actions.delete" on:click={() => remove(computer)} />
                    </div>
                {/each}
            </div>
        {/if}

        <InputRow>
            <MaterialTextInput label="link.ip" value={link.ip || ""} placeholder="192.168.1.20" disabled={link.enabled} on:change={(e) => setLinkConnection({ ip: e.detail.trim() })} />
            <MaterialTextInput label="link.code" value={link.code || ""} placeholder="123456" disabled={link.enabled} on:change={(e) => setLinkConnection({ code: e.detail.trim() })} />
        </InputRow>
    {/if}

    <MaterialNumberInput label="link.port" value={link.port || LINK_PORT} defaultValue={LINK_PORT} min={1025} max={65535} disabled={link.enabled} hideWhenZero on:change={(e) => setLinkConnection({ port: e.detail })} />
    {#if link.role === "client"}
        <MaterialToggleSwitch label="link.share" checked={isSharing(link)} defaultValue={true} disabled={link.enabled} on:change={(e) => setLinkConnection({ share: e.detail })} />
    {/if}
    <MaterialToggleSwitch label="link.enable" checked={!!link.enabled} disabled={!link.enabled && link.role === "client" && !canConnect} on:change={(e) => updateLinkSettings({ enabled: e.detail })} />

    {#if link.enabled}
        <p class="status" class:connected={state === "connected"} class:error={!!$linkStatus.error}>
            <span class="dot"></span>
            {getLinkStatusText($linkStatus, $dictionary)}
            {#if $linkProgress}
                · <T id="link.syncing" /> {$linkProgress.done}/{$linkProgress.total}
            {/if}
        </p>
    {/if}

    {#if link.role === "client"}
        <div class="actions">
            {#if canConnect && !isSaved}
                <MaterialButton variant="outlined" icon="save" on:click={saveCurrentComputer}><T id="link.save" /></MaterialButton>
            {/if}
            {#if isSaved}
                <MaterialButton variant="outlined" icon="add" title="link.add_tip" on:click={addNewComputer}><T id="link.add" /></MaterialButton>
            {/if}
        </div>
    {/if}

    <MaterialToggleSwitch label="link.follow" checked={isFollowing(link)} defaultValue={link.role === "client"} on:change={(e) => setFollowing(e.detail)} />
    <p class="note"><T id={link.role === "host" ? "link.follow_host_tip" : "link.follow_client_tip"} /></p>
    <p class="note"><T id={link.role === "client" && !isSharing(link) ? "link.no_sync_tip" : "link.sync_tip"} /></p>
{/if}

<style>
    .address {
        display: flex;
        align-items: center;
        gap: 30px;
        padding: 12px 18px;
        background-color: var(--primary-darker);
        border-bottom: 1px solid var(--primary-lighter);
    }
    .address div {
        display: flex;
        flex-direction: column;
        flex: 1;
    }
    .address span {
        font-size: 0.7em;
        opacity: 0.7;
    }
    .address b {
        font-size: 1.4em;
        font-variant-numeric: tabular-nums;
        letter-spacing: 1px;
        user-select: text;
    }

    .saved {
        display: flex;
        flex-direction: column;
        gap: 2px;
        margin: 8px 0;
    }
    .computer {
        display: flex;
        align-items: center;
        gap: 4px;
        padding: 8px 8px 8px 15px;
        background-color: var(--primary-darker);
        border-inline-start: 3px solid transparent;
    }
    .computer.current {
        border-color: #2ecc71;
    }
    .computer .name {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
    }
    .computer .name span {
        font-size: 0.7em;
        opacity: 0.7;
    }
    .actions {
        display: flex;
        gap: 8px;
        margin: 8px 0;
    }

    .note {
        font-size: 0.7em;
        opacity: 0.8;
        white-space: normal;
        padding: 8px 0;
    }

    .status {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 10px 0;
        font-size: 0.9em;
        white-space: normal;
    }
    .dot {
        flex-shrink: 0;
        width: 10px;
        height: 10px;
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
