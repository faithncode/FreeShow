// Moves the camera boxes of the ATEM SuperSource to the layout that Live Sermon shows. Only SuperSource boxes are changed, never the program output.
// One worker does everything in order and always goes to the newest layout, so two moves can never mix.
import type { SermonLayoutState } from "../../common/sermonLayouts"

export type AtemBox = { enabled: boolean; source: number; size: number; x: number; y: number; cropped: boolean; cropTop: number; cropBottom: number; cropLeft: number; cropRight: number }
export type AtemBoxes = { getBoxes(): AtemBox[]; setBox(index: number, props: Partial<AtemBox>): Promise<void> }
// keeps the original boxes, if this is stopped suddenly
export type AtemStore = { load(): AtemBox[] | null; save(boxes: AtemBox[]): void; clear(): void }
export type AtemMoverConfig = { cameras: { [camera: string]: number }; boxes: [number, number]; seconds: number }

type Camera = NonNullable<SermonLayoutState["camera"]>
// null: the original boxes, box null: no camera
type Place = { box: AtemBox; camera: Camera }
type Wanted = Place | { box: null } | null

const KEYS = ["enabled", "source", "size", "x", "y", "cropped", "cropTop", "cropBottom", "cropLeft", "cropRight"] as const
const pick = (box: AtemBox) => Object.fromEntries(KEYS.map((key) => [key, box[key]])) as AtemBox
const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2)
const same = (a: any, b: any) => JSON.stringify(a) === JSON.stringify(b)

function between(from: AtemBox, to: AtemBox, t: number): AtemBox {
    const box: any = { ...to }
    KEYS.forEach((key) => {
        if (key !== "source" && typeof to[key] === "number") box[key] = Math.round((from[key] as number) + ((to[key] as number) - (from[key] as number)) * t)
    })
    return box
}

export class AtemMover {
    private indexes: number[]
    private saved: AtemBox[] | null = null
    private active = 0
    private now: Place | null = null
    private wanted: Wanted = null
    private done: Wanted = null
    private resend = false
    private worker: Promise<void> = Promise.resolve()
    private isWorking = false

    constructor(
        private atem: AtemBoxes,
        private config: AtemMoverConfig,
        private options: { wait?: (ms: number) => Promise<void>; store?: AtemStore; onError?: (err: Error) => void } = {}
    ) {
        this.indexes = config.boxes.map((number) => number - 1)
    }

    private wait(ms: number) {
        return this.options.wait ? this.options.wait(ms) : new Promise<void>((resolve) => setTimeout(resolve, ms))
    }

    show(state: Pick<SermonLayoutState, "active" | "camera" | "atem">): Promise<void> {
        if (!state.active) return this.go(null)
        if (!state.camera || !state.atem) return this.go({ box: null })
        const source = this.config.cameras[state.camera.camera]
        if (!source) return Promise.reject(new Error(`No ATEM input is set for camera ${state.camera.camera}`))
        return this.go({ box: { enabled: true, source, ...state.atem }, camera: state.camera })
    }

    restore() {
        return this.go(null)
    }

    // after the ATEM or this program has been away: send everything again, straight to the layout of now
    reconnected(state?: Parameters<AtemMover["show"]>[0] | null) {
        if (this.saved || this.options.store?.load()) this.resend = true
        return state ? this.show(state) : this.go(this.wanted)
    }

    private go(wanted: Wanted): Promise<void> {
        this.wanted = wanted
        if (!this.isWorking) {
            this.isWorking = true
            this.worker = this.work()
        }
        return this.worker
    }

    private async work() {
        while (this.resend || !same(this.wanted, this.done)) {
            const wanted = this.wanted
            try {
                if (!wanted) await this.putBack()
                else if (this.resend) await this.place(wanted)
                else await this.move(wanted)
                if (same(wanted, this.wanted)) this.done = wanted
            } catch (err) {
                // not known what the ATEM has now, so it is all sent again
                this.resend = true
                this.options.onError?.(err as Error)
                await this.wait(1000)
            }
        }
        // at once with the last look at what is wanted, so nothing that comes now is forgotten
        this.isWorking = false
    }

    private async start() {
        if (this.saved) return
        const saved = this.options.store?.load() || this.atem.getBoxes().map(pick)
        this.options.store?.save(saved)
        this.saved = saved
        this.now = null
        for (const index of [0, 1, 2, 3]) await this.atem.setBox(index, { enabled: false })
    }

    private async putBack() {
        const saved = this.saved || this.options.store?.load()
        if (saved) for (const [index, box] of saved.entries()) await this.atem.setBox(index, box)
        this.options.store?.clear()
        this.saved = null
        this.now = null
        this.resend = false
    }

    // straight to the end, without a move
    private async place(wanted: Place | { box: null }) {
        await this.start()
        const active = this.indexes[this.active]
        for (const index of [0, 1, 2, 3]) if (index !== active || !wanted.box) await this.atem.setBox(index, { enabled: false })
        if (wanted.box) await this.atem.setBox(active, wanted.box)
        this.now = wanted.box ? wanted : null
        this.resend = false
    }

    // the box just outside the picture, on the side it is nearest to
    private outside({ box, camera }: Place): AtemBox {
        const units = (camera.width + 40) / 60
        const isLeft = camera.left + camera.width / 2 < 960
        return { ...box, x: Math.round(box.x + (isLeft ? -(camera.left / 60 + units) : (1920 - camera.left) / 60 + 1) * 100) }
    }

    private async move(wanted: Place | { box: null }) {
        await this.start()
        const old = this.now
        const next = wanted.box ? wanted : null
        const glide = !!old && !!next && old.box.source === next.box.source
        const leaving = old && !glide ? { index: this.indexes[this.active], from: old.box, to: this.outside(old) } : null
        if (next && !glide) this.active = 1 - this.active
        const coming = next ? { index: this.indexes[this.active], from: glide ? old!.box : this.outside(next), to: next.box } : null

        const steps = Math.max(1, Math.round(this.config.seconds * 30))
        for (let step = glide ? 1 : 0; step <= steps; step++) {
            const t = ease(step / steps)
            if (leaving) await this.atem.setBox(leaving.index, between(leaving.from, leaving.to, t))
            if (coming) {
                const box = between(coming.from, coming.to, t)
                await this.atem.setBox(coming.index, box)
                this.now = { box, camera: next!.camera }
            }
            // a newer layout goes on from where the camera is now
            if (!same(this.wanted, wanted)) break
            if (step < steps) await this.wait(1000 / 30)
        }
        if (leaving) await this.atem.setBox(leaving.index, { enabled: false })
        if (!coming) this.now = null
    }
}
