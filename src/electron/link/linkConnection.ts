import { timingSafeEqual } from "crypto"
import http from "http"
import { Server, type Socket } from "socket.io"
import { io as connect, type Socket as ClientSocket } from "socket.io-client"
import type { LinkConfig, LinkError, LinkMessage, LinkStatus } from "../../types/Link"

// Connection between two FreeShow computers (no app imports, so it can be tested)
// Everything is blocked until the code from the host has been entered, and only one computer can be connected at a time.

const EVENT = "LINK"
// a batch of songs is larger than the socket.io default of 1 MB
const MAX_MESSAGE_SIZE = 100 * 1024 * 1024
const MAX_WRONG_CODES = 5
const LOCK_TIME = 60 * 1000
const RETRY_TIME = 5000

type Peer = { id: string; name: string }
type Options = {
    self: Peer
    onStatus: (status: LinkStatus) => void
    onMessage: (message: LinkMessage) => void
}

export function createLinkConnection({ self, onStatus, onMessage }: Options) {
    let server: http.Server | null = null
    let ioServer: Server | null = null
    let hostSocket: Socket | null = null
    let clientSocket: ClientSocket | null = null
    let retryTimeout: NodeJS.Timeout | null = null
    let wrongCodes: Map<string, { count: number; time: number }> = new Map()

    function isMessage(message: unknown): message is LinkMessage {
        return !!message && typeof message === "object" && typeof (message as any).type === "string"
    }

    function host(config: LinkConfig) {
        server = http.createServer((_req, res) => res.writeHead(404).end())
        ioServer = new Server(server, { maxHttpBufferSize: MAX_MESSAGE_SIZE, pingInterval: 4000, pingTimeout: 6000, serveClient: false })

        const deny = (error: LinkError) => new Error(error)
        ioServer.use((socket, next) => {
            const address = socket.handshake.address
            const wrong = wrongCodes.get(address)
            if (wrong && Date.now() - wrong.time > LOCK_TIME) wrongCodes.delete(address)
            else if (wrong && wrong.count >= MAX_WRONG_CODES) return next(deny("locked"))

            const { code, id, name } = socket.handshake.auth || {}
            if (!isSameCode(code, config.code)) {
                wrongCodes.set(address, { count: (wrongCodes.get(address)?.count || 0) + 1, time: Date.now() })
                return next(deny("code"))
            }
            wrongCodes.delete(address)

            if (typeof id !== "string" || id === self.id) return next(deny("same"))
            // the same computer connecting again replaces its old connection
            if (hostSocket?.connected && hostSocket.data.id !== id) return next(deny("busy"))

            socket.data = { id, name: String(name || "FreeShow").slice(0, 60) }
            next()
        })

        ioServer.on("connection", (socket) => {
            const previous = hostSocket
            // another computer could have connected in the meantime
            if (previous?.connected && previous.data.id !== socket.data.id) {
                socket.disconnect(true)
                return
            }
            hostSocket = socket
            previous?.disconnect(true)

            socket.on(EVENT, (message: unknown) => {
                if (hostSocket === socket && isMessage(message)) onMessage(message)
            })
            socket.on("disconnect", () => {
                if (hostSocket !== socket) return
                hostSocket = null
                onStatus({ state: "waiting" })
            })

            socket.emit("WELCOME", self)
            onStatus({ state: "connected", peer: { id: socket.data.id, name: socket.data.name } })
        })

        server.once("error", (err: NodeJS.ErrnoException) => {
            console.error("Link: could not start:", err.message)
            stop()
            onStatus({ state: "error", error: "port" })
        })
        server.listen(config.port, () => onStatus({ state: "waiting" }))
    }

    function join(config: LinkConfig) {
        onStatus({ state: "connecting" })

        const socket = connect(`http://${config.ip}:${config.port}`, {
            auth: { code: config.code, id: self.id, name: self.name },
            transports: ["websocket"],
            reconnectionDelay: 1000,
            reconnectionDelayMax: 3000,
            timeout: 5000,
            forceNew: true
        })
        clientSocket = socket

        socket.on("WELCOME", (peer: Peer) => onStatus({ state: "connected", peer: { id: String(peer?.id), name: String(peer?.name || "FreeShow").slice(0, 60) } }))
        socket.on(EVENT, (message: unknown) => {
            if (clientSocket === socket && isMessage(message)) onMessage(message)
        })
        socket.on("disconnect", (reason) => {
            if (clientSocket !== socket) return
            onStatus({ state: "connecting", error: "unreachable" })
            // socket.io does not reconnect by itself when the host closed the connection
            if (reason === "io server disconnect") retry()
        })
        socket.on("connect_error", (err) => {
            if (clientSocket !== socket) return

            const denied = ["code", "locked", "busy", "same"].includes(err.message)
            if (!denied) return onStatus({ state: "connecting", error: "unreachable" })

            onStatus({ state: "error", error: err.message as LinkError })
            // a wrong code has to be corrected first
            if (err.message === "busy" || err.message === "locked") retry()
        })

        function retry() {
            if (retryTimeout) clearTimeout(retryTimeout)
            retryTimeout = setTimeout(() => {
                if (clientSocket === socket) socket.connect()
            }, RETRY_TIME)
        }
    }

    function stop() {
        if (retryTimeout) clearTimeout(retryTimeout)
        retryTimeout = null

        const client = clientSocket
        clientSocket = null
        client?.disconnect()

        hostSocket = null
        const closing = ioServer
        const closingServer = server
        ioServer = null
        server = null
        wrongCodes = new Map()

        return new Promise<void>((resolve) => {
            if (!closing || !closingServer?.listening) return resolve()
            closing.close(() => resolve())
        })
    }

    return {
        async start(config: LinkConfig) {
            await stop()
            if (config.role === "host") host(config)
            else join(config)
        },
        async stop() {
            await stop()
            onStatus({ state: "off" })
        },
        send(message: LinkMessage) {
            const socket = hostSocket || clientSocket
            // messages are not queued while disconnected: everything is compared again when connecting
            if (!socket?.connected) return false
            socket.emit(EVENT, message)
            return true
        }
    }
}

function isSameCode(entered: unknown, code: string) {
    if (typeof entered !== "string" || !code) return false
    const a = Buffer.from(entered.trim())
    const b = Buffer.from(code)
    return a.length === b.length && timingSafeEqual(a, b)
}
