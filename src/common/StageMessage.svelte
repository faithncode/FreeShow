<script lang="ts">
    // a message from the operator, above the stage layout so the lyrics are never covered
    export let text: string

    $: size = text.length <= 30 ? 10 : text.length <= 90 ? 7 : 5
</script>

<div class="stageMessage" role="status">
    {#key text}
        <p style="font-size: {size}cqh;">{text}</p>
    {/key}
</div>

<style>
    .stageMessage {
        flex-shrink: 0;
        width: 100%;
        max-height: 50%;
        padding: 1.2cqh 2cqw;
        box-sizing: border-box;
        overflow: hidden;
        background-color: #ffd400;
        color: #000000;
        text-align: center;
        z-index: 20;
    }
    p {
        margin: 0;
        font-family: system-ui, sans-serif;
        font-weight: 700;
        line-height: 1.2;
        white-space: pre-wrap;
        overflow-wrap: anywhere;
        /* three times, to be noticed without reading the whole time */
        animation: notice 0.6s ease-in-out 3;
    }
    @keyframes notice {
        50% {
            opacity: 0.15;
        }
    }
</style>
