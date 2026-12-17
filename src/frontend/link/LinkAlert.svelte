<script lang="ts">
    import { onDestroy } from "svelte"
    import T from "../components/helpers/T.svelte"
    import { activePage, activePopup, dictionary, outLocked, settingsTab, special } from "../stores"
    import { translateText } from "../utils/language"
    import { getLinkStatusText, isFollowing, setFollowing, switchComputer } from "./link"
    import { linkAlert, linkStatus, linkUnpaired } from "./linkStore"

    // tells the operator of the follower that it does not follow anymore, as nobody may look at the small status

    $: alert = $linkAlert
    // it does not connect by itself after this
    $: isWrongCode = alert?.reason === "lost" && $linkStatus.error === "code"
    $: others = ($special.link?.saved || []).filter((a) => a.id !== $special.link?.active)

    let now = Date.now()
    const interval = setInterval(() => (now = Date.now()), 1000)
    onDestroy(() => clearInterval(interval))
    $: seconds = alert ? Math.max(0, Math.round((now - alert.time) / 1000)) : 0
    $: time = seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min`

    const close = () => linkAlert.set(null)

    // nobody pairs yet: closed until a computer is found, so it does not come back every few seconds
    let unpairedClosed = false
    $: if (!$linkUnpaired) unpairedClosed = false
    $: unpaired = $linkUnpaired && !alert && !unpairedClosed && $linkStatus.state !== "connected" ? $linkUnpaired : null
    $: saved = $special.link?.saved || []
    const closeUnpaired = () => (unpairedClosed = true)

    // escape would clear the screens
    function keydown(e: KeyboardEvent) {
        if ((!alert && !unpaired) || e.key !== "Escape") return
        e.preventDefault()
        e.stopImmediatePropagation()
        if (alert) close()
        else closeUnpaired()
    }

    function openSettings() {
        close()
        closeUnpaired()
        activePopup.set(null)
        settingsTab.set("connection")
        activePage.set("settings")
    }

    const focus = (elem: HTMLButtonElement) => elem.focus()
</script>

<svelte:window on:keydown|capture={keydown} />

{#if unpaired}
    <div class="backdrop">
        <div class="linkAlert" role="alertdialog" aria-modal="true" aria-labelledby="unpairedTitle" aria-describedby="unpairedText">
            <h2 id="unpairedTitle"><T id="link_alert.unpaired" /></h2>
            <p id="unpairedText">{translateText("link_alert.unpaired_tip", $dictionary, [unpaired.names.join(", ")])}</p>
            <div class="buttons">
                <button class="main" use:focus on:click={closeUnpaired}><T id="link_alert.by_hand_until" /></button>
                {#each saved as computer (computer.id)}
                    <button on:click={() => switchComputer(computer.id)}>{translateText("link.switch_to", $dictionary, [computer.name])}</button>
                {/each}
                <button on:click={openSettings}><T id="link_alert.settings" /></button>
            </div>
        </div>
    </div>
{/if}

{#if alert}
    {#key alert.reason}
        <div class="backdrop">
            <div class="linkAlert" role="alertdialog" aria-modal="true" aria-labelledby="linkAlertTitle" aria-describedby="linkAlertText">
                <h2 id="linkAlertTitle">{translateText(`link_alert.${alert.reason}`, $dictionary, [alert.name || translateText("link.title", $dictionary)])}</h2>
                <p id="linkAlertText"><T id="link_alert.{isWrongCode ? 'code' : alert.reason}_tip" /></p>

                {#if alert.reason === "lost"}
                    <p class="status"><span class="dot"></span>{getLinkStatusText($linkStatus, $dictionary)} · {time}</p>
                {/if}

                <div class="buttons">
                    {#if alert.reason === "stopped"}
                        <button class="main" use:focus on:click={() => setFollowing(true)}><T id="link_alert.follow_again" /></button>
                        <button on:click={close}><T id="link_alert.by_hand" /></button>
                    {:else if alert.reason === "locked"}
                        <button class="main" use:focus on:click={() => outLocked.set(false)}><T id="link_alert.unlock" /></button>
                        <button on:click={close}><T id="link_alert.keep_locked" /></button>
                    {:else}
                        <button class="main" use:focus on:click={close}>
                            <T id={isFollowing($special.link) ? (isWrongCode ? "link_alert.by_hand" : "link_alert.by_hand_until") : "actions.close"} />
                        </button>
                        {#each others as computer (computer.id)}
                            <button on:click={() => switchComputer(computer.id)}>{translateText("link.switch_to", $dictionary, [computer.name])}</button>
                        {/each}
                        <button on:click={openSettings}><T id="link_alert.settings" /></button>
                    {/if}
                </div>
            </div>
        </div>
    {/key}
{/if}

<style>
    .backdrop {
        position: fixed;
        inset: 0;
        z-index: 99999;
        display: flex;
        align-items: center;
        justify-content: center;
        background-color: rgb(0 0 0 / 0.6);
    }
    .linkAlert {
        width: min(480px, calc(100% - 40px));
        padding: 26px;
        border-radius: 12px;
        border: 2px solid #e74c3c;
        background-color: var(--primary);
        color: var(--text);
        box-shadow: 0 10px 40px rgb(0 0 0 / 0.5);
    }
    h2 {
        margin-bottom: 12px;
        color: var(--text);
        font-size: 1.4em;
        white-space: normal;
    }
    p {
        white-space: normal;
        line-height: 1.45;
    }
    .status {
        display: flex;
        align-items: center;
        gap: 10px;
        margin-top: 14px;
        font-size: 0.85em;
        opacity: 0.9;
    }
    .dot {
        flex-shrink: 0;
        width: 10px;
        height: 10px;
        border-radius: 50%;
        background-color: #e74c3c;
    }
    .buttons {
        display: flex;
        flex-direction: column;
        gap: 8px;
        margin-top: 22px;
    }
    button {
        padding: 12px;
        border: 1px solid var(--primary-lighter);
        border-radius: 8px;
        background-color: var(--primary-darker);
        color: var(--text);
        font: inherit;
        cursor: pointer;
    }
    button:hover {
        background-color: var(--primary-lighter);
    }
    .main {
        background-color: var(--secondary);
        color: var(--secondary-text);
        font-weight: bold;
    }
    .main:hover {
        background-color: var(--secondary);
        filter: brightness(1.1);
    }
</style>
