import App from "./App.svelte"
import Camera from "./Camera.svelte"

const isCamera = new URLSearchParams(location.search).has("camera")

const app = new (isCamera ? Camera : App)({
    target: document.body,
    props: {}
})

export default app
