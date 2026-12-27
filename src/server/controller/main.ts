import Gate from "./Gate.svelte"

const app = new Gate({
    target: document.body,
    props: { camera: new URLSearchParams(location.search).has("camera") }
})

export default app
