// Moves the camera boxes of the ATEM SuperSource to the layout that Live Sermon shows. A camera without the slide ends on the camera itself: the box fills the picture, and then program is cut from the SuperSource to that camera.
// A slide starts the other way around. Program is only changed between the SuperSource and the four cameras, anything else on program is left alone.
// One worker does everything in order and always goes to the newest layout, so two moves can never mix.
import { getWayOut, type SermonLayoutState } from "../../common/sermonLayouts"

export type AtemBox = { enabled: boolean; source: number; size: number; x: number; y: number; cropped: boolean; cropTop: number; cropBottom: number; cropLeft: number; cropRight: number }
export type AtemBoxes = { getBoxes(): AtemBox[]; setBox(index: number, props: Partial<AtemBox>): Promise<void>; getProgram(): number; setProgram(input: number): Promise<void> }
// keeps the original boxes, if this is stopped suddenly
export type AtemStore = { load(): AtemBox[] | null; save(boxes: AtemBox[]): void; clear(): void }
export type AtemMoverConfig = { cameras: { [camera: string]: number }; boxes: [number, number]; seconds: number }

type Camera = NonNullable<SermonLayoutState["camera"]>
// null: the original boxes, box null: no camera
type Place = { box: AtemBox; camera: Camera }
type Wanted = Place | { box: null } | null

// input of the SuperSource
export const SUPER_SOURCE = 6000
const FRAME = 1000 / 30
// between two steps of a move, less than a picture of 50 per second
const STEP = 18
// the ATEM has drawn the box before the cut
const SETTLE = 80
const FULL = { size: 1000, x: 0, y: 0, cropped: false, cropTop: 0, cropBottom: 0, cropLeft: 0, cropRight: 0 }

const KEYS = ["enabled", "source", "size", "x", "y", "cropped", "cropTop", "cropBottom", "cropLeft", "cropRight"] as const
const pick = (box: AtemBox) => Object.fromEntries(KEYS.map((key) => [key, box[key]])) as AtemBox
const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2)
const same = (a: any, b: any) => JSON.stringify(a) === JSON.stringify(b)

const isFull = (wanted: Wanted): wanted is Place => !!wanted?.box && wanted.box.size === FULL.size && !wanted.box.x && !wanted.box.y && !wanted.box.cropped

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
    // a slide or shot has been chosen: the SuperSource goes on program if a camera is there
    private take = false
    private worker: Promise<void> = Promise.resolve()
    private isWorking = false

    constructor(
        private atem: AtemBoxes,
        private config: AtemMoverConfig,
        private options: { wait?: (ms: number) => Promise<void>; now?: () => number; store?: AtemStore; onError?: (err: Error) => void } = {}
    ) {
        this.indexes = config.boxes.map((number) => number - 1)
    }

    private wait(ms: number) {
        return this.options.wait ? this.options.wait(ms) : new Promise<void>((resolve) => setTimeout(resolve, ms))
    }

    show(state: Pick<SermonLayoutState, "active" | "camera" | "atem">, take = true): Promise<void> {
        if (!state.active) return this.go(null)
        if (!state.camera || !state.atem) return this.go({ box: null }, take)
        const source = this.config.cameras[state.camera.camera]
        if (!source) return Promise.reject(new Error(`No ATEM input is set for camera ${state.camera.camera}`))
        return this.go({ box: { enabled: true, source, ...state.atem }, camera: state.camera }, take)
    }

    restore() {
        return this.go(null)
    }

    // after the ATEM or this program has been away: send everything again, straight to the layout of now. Program stays what it is.
    reconnected(state?: Parameters<AtemMover["show"]>[0] | null) {
        if (this.saved || this.options.store?.load()) this.resend = true
        return state ? this.show(state, false) : this.go(this.wanted)
    }

    private go(wanted: Wanted, take = false): Promise<void> {
        // a camera that stays is not cut to again with every slide
        if (!wanted) this.take = false
        else if (take && !(isFull(wanted) && same(wanted, this.wanted))) this.take = true
        this.wanted = wanted
        if (!this.isWorking) {
            this.isWorking = true
            this.worker = this.work()
        }
        return this.worker
    }

    private async work() {
        while (this.resend || this.take || !same(this.wanted, this.done)) {
            const wanted = this.wanted
            const take = this.take
            this.take = false
            try {
                if (!wanted) await this.putBack()
                else if (this.resend) {
                    await this.place(wanted)
                    if (take && !isFull(wanted) && this.getProgramCamera()) await this.cut(SUPER_SOURCE)
                } else {
                    if (take) await this.enter(wanted)
                    if (!same(wanted, this.done)) await this.move(wanted)
                }
                if (isFull(wanted)) await this.leave(wanted)
                if (same(wanted, this.wanted)) this.done = wanted
            } catch (err) {
                if (take && this.wanted) this.take = true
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

    private getProgramCamera() {
        const program = this.atem.getProgram()
        const camera = Object.keys(this.config.cameras).find((id) => this.config.cameras[id] === program)
        return camera ? { input: program, camera: Number(camera) } : null
    }

    private async cut(input: number) {
        await this.wait(SETTLE)
        await this.atem.setProgram(input)
        for (let i = 0; i < 15 && this.atem.getProgram() !== input; i++) await this.wait(FRAME)
        if (this.atem.getProgram() !== input) throw new Error("The ATEM did not change program")
    }

    // from a camera on program to the SuperSource with that same camera, so the change is not seen
    private async enter(wanted: Place | { box: null }) {
        const program = this.getProgramCamera()
        if (!program) return
        if (isFull(wanted) && wanted.box.source === program.input) {
            await this.place(wanted)
            this.done = wanted
            return
        }
        const full: Place = { box: { enabled: true, source: program.input, ...FULL }, camera: { camera: program.camera, left: 0, top: 0, width: 1920, height: 1080 } }
        await this.place(full)
        this.done = full
        await this.cut(SUPER_SOURCE)
    }

    // the box fills the picture: on to the camera itself, unless something else is wanted by now
    private async leave(wanted: Place) {
        if (this.atem.getProgram() !== SUPER_SOURCE || !same(wanted, this.wanted)) return
        await this.cut(wanted.box.source)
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
        return { ...box, x: Math.round(box.x + (getWayOut(camera) / 60) * 100) }
    }

    private async move(wanted: Place | { box: null }) {
        await this.start()
        const old = this.now
        const next = wanted.box ? wanted : null
        const glide = !!old && !!next && old.box.source === next.box.source
        const leaving = old && !glide ? { index: this.indexes[this.active], from: old.box, to: this.outside(old) } : null
        if (next && !glide) this.active = 1 - this.active
        const coming = next ? { index: this.indexes[this.active], from: glide ? old!.box : this.outside(next), to: next.box } : null

        // by the clock, so a slow answer of the ATEM makes it less fine but never later than the page
        const clock = this.options.now || (() => performance.now())
        const start = clock()
        for (let done = 0; ;) {
            const time = clock()
            done = Math.min(1, (time - start) / (this.config.seconds * 1000))
            const t = ease(done)
            const box = coming ? between(coming.from, coming.to, t) : null
            await Promise.all([leaving && this.atem.setBox(leaving.index, between(leaving.from, leaving.to, t)), coming && this.atem.setBox(coming.index, box!)])
            if (box) this.now = { box, camera: next!.camera }
            // a newer layout goes on from where the camera is now
            if (!same(this.wanted, wanted) || done === 1) break
            await this.wait(Math.max(1, STEP - (clock() - time)))
        }
        if (leaving) await this.atem.setBox(leaving.index, { enabled: false })
        if (!coming) this.now = null
    }
}
