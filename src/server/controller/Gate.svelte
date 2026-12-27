<!-- Asks for the password before the controller pages are shown -->

<script lang="ts">
    import { io } from "socket.io-client"
    import App from "./App.svelte"
    import Camera from "./Camera.svelte"

    export let camera = false

    const KEY = "freeshow_controller_password"
    const socket = io()

    let entered = false
    let asking = false
    let message = ""
    let password = ""

    const enter = (value: string) => socket.emit("CONTROLLER", { channel: "ACCESS", data: value })

    // each new connection has to give it again
    socket.on("connect", () => {
        const saved = localStorage.getItem(KEY)
        // also makes a password if there is none
        socket.emit("CONTROLLER", { channel: "PASSWORD" })
        if (saved) enter(saved)
        else asking = true
    })

    socket.on("CONTROLLER", (msg) => {
        if (msg.channel !== "ACCESS") return

        if (msg.data === "ok") {
            if (password) localStorage.setItem(KEY, password.trim())
            password = ""
            message = ""
            asking = false
            entered = true
            return
        }

        // the password can be the same as before
        if (msg.data === "again") {
            entered = false
            const known = localStorage.getItem(KEY)
            if (known) enter(known)
            else asking = true
            return
        }

        entered = false
        asking = true
        message = msg.data === "wait" ? "Too many wrong tries. Wait half a minute." : password || localStorage.getItem(KEY) ? "Wrong password." : ""
        // the saved password is tried again after the wait
        const saved = localStorage.getItem(KEY)
        if (msg.data === "wait" && saved && !password) setTimeout(() => !entered && !password && enter(saved), 31_000)
        if (msg.data === "wrong") localStorage.removeItem(KEY)
        password = ""
    })

    const focus = (elem: HTMLInputElement) => elem.focus()
</script>

{#if entered}
    <svelte:component this={camera ? Camera : App} {socket} />
{:else if asking}
    <form class="gate" on:submit|preventDefault={() => password.trim() && enter(password)}>
        <label for="password">Password</label>
        <input id="password" type="password" autocomplete="current-password" bind:value={password} use:focus aria-describedby="message" />
        <p id="message" aria-live="polite">{message}</p>
        <button type="submit">Open</button>
        <small>In FreeShow: Settings, Connection, ControlShow</small>
    </form>
{/if}

<style>
    .gate {
        position: fixed;
        inset: 0;
        margin: auto;
        width: min(320px, 90vw);
        height: fit-content;
        display: grid;
        gap: 10px;
        color: #f0f0ff;
        font:
            18px/1.4 system-ui,
            sans-serif;
    }
    .gate input,
    .gate button {
        font: inherit;
        padding: 14px 16px;
        border: 0;
        border-radius: 8px;
        color: inherit;
        background: #2c303d;
    }
    .gate button {
        background: #f0008c;
        font-weight: 600;
        cursor: pointer;
    }
    .gate p {
        min-height: 25px;
        color: #ff9db1;
    }
    .gate small {
        color: #a9adc0;
        font-size: 14px;
    }
    .gate input:focus-visible,
    .gate button:focus-visible {
        outline: 3px solid white;
        outline-offset: 2px;
    }
</style>
