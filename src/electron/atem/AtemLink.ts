import { app, utilityProcess, type UtilityProcess } from "electron"
import { join } from "path"
import type { SermonLayoutState } from "../../common/sermonLayouts"
import type { AtemLinkConfig, AtemStatus } from "../../types/AtemLink"
import { ToMain } from "../../types/IPC/ToMain"
import { sendToMain } from "../IPC/main"

const STOP_LIMIT = 4000
const RESTART = 3000

// Starts and stops the process that moves the cameras of the ATEM (./atemProcess)
export class AtemLink {
    private static child: UtilityProcess | null = null
    private static config: AtemLinkConfig | null = null
    private static layout: SermonLayoutState | null = null
    private static restartTimeout: NodeJS.Timeout | null = null
    private static changing: Promise<void> = Promise.resolve()

    static set(config: AtemLinkConfig) {
        const wanted = config.enabled && config.address.trim() ? { ...config, address: config.address.trim() } : null
        if (JSON.stringify(wanted) === JSON.stringify(this.config)) return
        this.config = wanted
        // one at a time, so two processes never move the same boxes
        this.changing = this.changing.then(async () => {
            await this.end()
            if (this.config) this.start()
            else this.tell({ state: "off", message: "" })
        })
    }

    static setLayout(state: SermonLayoutState) {
        this.layout = state
        this.child?.postMessage({ type: "layout", state })
    }

    static async stop() {
        this.config = null
        await this.changing
        await this.end()
    }

    private static start() {
        if (this.child || !this.config) return
        const data = JSON.stringify({ savedPath: join(app.getPath("userData"), "atem-original-boxes.json"), config: this.config })
        const child = utilityProcess.fork(join(__dirname, "atemProcess.js"), [data], { serviceName: "FreeShow ATEM link" })
        this.child = child
        child.on("message", (message: any) => child === this.child && message?.type === "status" && this.tell({ state: message.state, message: message.message }))
        child.on("exit", () => {
            if (child !== this.child) return
            // it stopped by itself
            this.child = null
            if (!this.config) return
            this.tell({ state: "connecting", message: "" })
            this.restartTimeout = setTimeout(() => this.start(), RESTART)
        })
        if (this.layout) child.postMessage({ type: "layout", state: this.layout })
    }

    private static end(): Promise<void> {
        if (this.restartTimeout) clearTimeout(this.restartTimeout)
        this.restartTimeout = null
        const child = this.child
        this.child = null
        if (!child) return Promise.resolve()

        return new Promise((resolve) => {
            const timeout = setTimeout(() => child.kill(), STOP_LIMIT)
            child.once("exit", () => {
                clearTimeout(timeout)
                resolve()
            })
            child.postMessage({ type: "stop" })
        })
    }

    private static tell(status: AtemStatus) {
        sendToMain(ToMain.ATEM_STATUS, status)
    }
}
