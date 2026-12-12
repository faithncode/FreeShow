import crypto from "crypto"
import { app } from "electron"
import os from "os"
import type { LinkConfig, LinkMessage } from "../../types/Link"
import { ToMain } from "../../types/IPC/ToMain"
import { sendToMain } from "../IPC/main"
import { _store } from "../data/store"
import { getMachineId } from "../utils/helpers"
import { createLinkConnection } from "./linkConnection"

let connection: ReturnType<typeof createLinkConnection> | null = null
function getConnection() {
    if (!connection) {
        connection = createLinkConnection({
            self: { id: getLinkId(), name: os.hostname().replace(/\.local$/, "") },
            onStatus: (status) => sendToMain(ToMain.LINK_STATUS, status),
            onMessage: (message) => sendToMain(ToMain.LINK_MESSAGE, message)
        })
    }
    return connection
}

function getLinkId() {
    return crypto
        .createHash("sha256")
        .update(getMachineId() + app.getPath("userData") + (process.env.FS_MOCK_STORE_PATH || ""))
        .digest("hex")
        .slice(0, 16)
}

export const startLink = (config: LinkConfig) => void getConnection().start(config)
export const stopLink = () => void connection?.stop()
export const sendLink = (message: LinkMessage) => void getConnection().send(message)

// settings are only saved with everything else, but a code or saved computer should still be there if the app is not closed properly
export function saveLinkSettings({ link }: { link: any }) {
    if (!link || !_store.SETTINGS) return
    try {
        const special = (_store.SETTINGS as any).get("special") || {}
        ;(_store.SETTINGS as any).set("special", { ...special, link })
    } catch (err) {
        console.error("Link: could not save settings:", err)
    }
}
