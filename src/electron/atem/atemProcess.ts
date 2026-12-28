// Own process for the ATEM link (utilityProcess), so a problem with the switcher or its library can never stop the slides
import { Atem, AtemConnectionStatus } from "atem-connection"
import { readFileSync, rmSync, writeFileSync } from "fs"
import type { AtemLinkConfig, AtemStatus } from "../../types/AtemLink"
import { SERMON_MOVE, type SermonLayoutState } from "../../common/sermonLayouts"
import { AtemMover, type AtemBox, type AtemStore } from "./atemMover"

const port = (process as any).parentPort
const { savedPath, config } = JSON.parse(process.argv[2]) as { savedPath: string; config: AtemLinkConfig }
const KEEP_HOURS = 12
const ANSWER_LIMIT = 1500
const OFF_DELAY = 700

let last = ""
function tell(state: AtemStatus["state"], message = "") {
    const text = JSON.stringify({ state, message })
    if (text !== last) port.postMessage({ type: "status", state, message })
    last = text
}

const store: AtemStore = {
    load() {
        try {
            const { time, boxes, address } = JSON.parse(readFileSync(savedPath, "utf8"))
            return address === config.address && Date.now() - time < KEEP_HOURS * 3600e3 && boxes.length === 4 ? boxes : null
        } catch {
            return null
        }
    },
    save: (boxes) => writeFileSync(savedPath, JSON.stringify({ time: Date.now(), address: config.address, boxes })),
    clear: () => rmSync(savedPath, { force: true })
}

const atem = new Atem({ disableMultithreaded: true })
const getSuperSource = () => atem.state?.video.superSources[0]
const isReady = () => atem.status === AtemConnectionStatus.CONNECTED && !!getSuperSource()

async function send(command: () => Promise<void>) {
    if (!isReady()) throw new Error("The ATEM is not connected")
    let timer: NodeJS.Timeout
    const late = new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Error("The ATEM does not answer")), ANSWER_LIMIT)))
    await Promise.race([command(), late]).finally(() => clearTimeout(timer))
}

const setBox = (index: number, props: Partial<AtemBox>) => send(() => atem.setSuperSourceBoxSettings(props, index))
const setProgram = (input: number) => send(() => atem.changeProgramInput(input))
const getProgram = () => atem.state?.video.mixEffects[0]?.programInput ?? 0

const getBoxes = () => [0, 1, 2, 3].map((index) => getSuperSource()!.boxes[index]).filter(Boolean) as AtemBox[]
const mover = new AtemMover({ getBoxes, setBox, getProgram, setProgram }, { cameras: config.cameras, boxes: [2, 3], seconds: SERMON_MOVE }, { store, onError: (err) => isReady() && tell("connected", err.message) })

let layout: SermonLayoutState | null = null
function move() {
    if (!layout || !isReady()) return
    mover
        .show(layout)
        .then(() => isReady() && tell("connected"))
        .catch((err) => tell("connected", err.message))
}

atem.on("error", (err) => console.error("ATEM link:", err))
atem.on("disconnected", () => tell("connecting"))
atem.on("connected", () => {
    if (!getSuperSource() || getBoxes().length < 4) return tell("error", "This ATEM has no SuperSource")
    tell("connected")
    mover.reconnected(layout).catch((err) => tell("connected", err.message))
})

let offTimeout: NodeJS.Timeout | null = null
port.on("message", async ({ data }: any) => {
    if (data.type === "layout") {
        if (offTimeout) clearTimeout(offTimeout)
        // a short moment without a slide, like a change of show, is not the end
        const wasActive = !!layout?.active
        layout = data.state
        if (wasActive && !layout!.active) offTimeout = setTimeout(move, OFF_DELAY)
        else move()
    }

    // the boxes go back to how they were
    if (data.type === "stop") {
        if (isReady()) await Promise.race([mover.restore(), new Promise((resolve) => setTimeout(resolve, 3000))]).catch(() => {})
        await atem.disconnect().catch(() => {})
        process.exit(0)
    }
})

tell("connecting")
atem.connect(config.address).catch((err) => tell("error", err.message))
