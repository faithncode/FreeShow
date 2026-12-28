// Plays the page of a slide in a locked frame, over the background and the camera.
// A page is made ready out of sight, and replaces the one before it only when all checks are good.
import type { SermonTexts } from "../../../../common/sermonFile"
import { checkFrameReport, type FrameArea } from "../../../../common/sermonFrame"
import { SERMON_MOVE } from "../../../../common/sermonLayouts"

const ANSWER_LIMIT = 2500
const PING = 1000
const MISSED_PINGS = 4
const LEAVE_TIME = 420
const MOVEMENT = 5000

// Starting the process for locked frames takes most of a second. An empty frame keeps it running, so the first slide is as fast as the others.
let warmFrame: HTMLIFrameElement | null = null
let isWarm = false
export function keepWarm(on: boolean) {
    isWarm = on
    if (on && warmFrame) return
    warmFrame?.remove()
    warmFrame = null
    if (!on) return

    warmFrame = document.createElement("iframe")
    warmFrame.setAttribute("sandbox", "allow-scripts")
    warmFrame.setAttribute("tabindex", "-1")
    warmFrame.setAttribute("aria-hidden", "true")
    warmFrame.style.cssText = "position:fixed;left:0;top:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none;"
    warmFrame.srcdoc = "<!DOCTYPE html>"
    document.body.append(warmFrame)
}
// a page that hangs stops the process for all of them, it only ends when no frame is left
function restartProcess() {
    if (!isWarm) return
    keepWarm(false)
    isWarm = true
    setTimeout(() => isWarm && keepWarm(true), 3000)
}

export type PlayRequest<Id extends string> = { page: string; text: SermonTexts; verse?: boolean; areas: { id: Id; area: FrameArea }[]; still?: boolean }

export class SermonPlayer {
    private turn = 0
    private preparing = 0
    private current: HTMLIFrameElement | null = null
    private lastRequest = ""
    private lastArea: FrameArea | null = null
    private heartbeat: NodeJS.Timeout | null = null
    private lastLook: NodeJS.Timeout | null = null
    private asked = 0
    private waiting = new Map<number, (data: any) => void>()

    constructor(
        private host: HTMLElement,
        private onLost: () => void
    ) {
        window.addEventListener("message", this.receive)
    }

    private receive = ({ source, data }: MessageEvent) => {
        // only from the frames in this player
        if (!data || ![...this.host.children].some((a) => (a as HTMLIFrameElement).contentWindow === source)) return
        this.waiting.get(data.id)?.(data)
    }

    // when slides change very fast, only the last one is made ready
    async show<Id extends string>(request: PlayRequest<Id>): Promise<Id | null | undefined> {
        const turn = ++this.turn
        if (this.preparing) {
            await new Promise((resolve) => setTimeout(resolve, 80))
            if (turn !== this.turn) return undefined
        }
        this.preparing++
        return this.prepare(request, turn).finally(() => this.preparing--)
    }

    // the first area with room, null: none is good, undefined: something else has been asked for in the meantime
    private async prepare<Id extends string>({ page, text, verse, areas, still }: PlayRequest<Id>, turn: number): Promise<Id | null | undefined> {
        // the same slide with another shot is not played again
        const request = JSON.stringify([page.length, page.slice(-2000), text])
        const again = !!this.current && request === this.lastRequest

        const frame = document.createElement("iframe")
        frame.setAttribute("sandbox", "allow-scripts")
        frame.setAttribute("tabindex", "-1")
        frame.title = "Slide"
        frame.style.cssText = "position:absolute;left:0;top:0;width:1920px;height:1080px;border:0;background:none;opacity:0;pointer-events:none;"
        const loaded = new Promise<boolean>((resolve) => {
            let loads = 0
            frame.onload = () => {
                // a page that went to another page
                if (++loads > 1) this.lose(frame, "the animation opened another page")
                resolve(true)
            }
            setTimeout(() => resolve(false), ANSWER_LIMIT)
        })
        frame.srcdoc = page
        this.host.append(frame)
        // laid out now, so it is not measured before it has a size
        frame.getBoundingClientRect()

        let problems: string[] = ["the page did not load"]
        const hasLoaded = await loaded
        if (!hasLoaded) restartProcess()
        if (hasLoaded) {
            for (const { id, area } of areas) {
                if (turn !== this.turn) break
                const answer = await this.ask(frame, { type: "start", area, text })
                if (!answer) {
                    problems = ["the page does not answer"]
                    restartProcess()
                    break
                }
                let report = answer.report
                // not laid out yet
                if (report?.texts?.length && report.texts.every((a: any) => a.right === a.left)) {
                    await new Promise((resolve) => setTimeout(resolve, 60))
                    report = (await this.ask(frame, { type: "measure" }))?.report
                }
                problems = checkFrameReport(report, text, area, verse)
                if (problems.length || turn !== this.turn) continue

                if (again && !still && this.lastArea) this.glide(frame, this.lastArea, area)
                else this.replace(frame)
                this.lastArea = area
                this.lastRequest = request
                if (!still && !again) this.send(frame, { type: "play" })
                if (!still) this.watch(frame, text, area, verse)
                return id
            }
        }

        frame.remove()
        if (turn !== this.turn) return undefined
        console.warn("Live Sermon: the normal slide is shown,", problems.join(", "))
        this.leave()
        return null
    }

    leave(now = false) {
        this.turn++
        this.stopWatching()
        this.lastRequest = ""
        const frame = this.current
        this.current = null
        if (!frame) return
        if (now) return frame.remove()
        this.send(frame, { type: "leave" })
        setTimeout(() => frame.remove(), LEAVE_TIME)
    }

    destroy() {
        this.leave(true)
        window.removeEventListener("message", this.receive)
        this.waiting.clear()
        this.host.replaceChildren()
    }

    // The same words go to another place: the old and the new page move together. The old words are gone before the new ones come, so they are never over each other
    private glide(frame: HTMLIFrameElement, from: FrameArea, to: FrameArea) {
        const old = this.current!
        this.stopWatching()
        this.current = frame
        frame.style.opacity = "1"

        const x = to[0] - from[0]
        const y = to[1] + to[3] / 2 - (from[1] + from[3] / 2)
        const options: KeyframeAnimationOptions = { duration: SERMON_MOVE * 1000, easing: "cubic-bezier(0.65, 0, 0.35, 1)" }
        frame.animate(
            [
                { transform: `translate(${-x}px, ${-y}px)`, opacity: 0 },
                { opacity: 0, offset: 0.48 },
                { opacity: 1, offset: 0.88 },
                { transform: "none", opacity: 1 }
            ],
            options
        )
        old.animate(
            [
                { transform: "none", opacity: 1 },
                { opacity: 1, offset: 0.12 },
                { opacity: 0, offset: 0.48 },
                { transform: `translate(${x}px, ${y}px)`, opacity: 0 }
            ],
            { ...options, fill: "forwards" }
        )
        setTimeout(() => old.remove(), SERMON_MOVE * 1000)
    }

    private replace(frame: HTMLIFrameElement) {
        const turn = this.turn
        this.leave()
        this.turn = turn
        this.current = frame
        frame.style.opacity = "1"
    }

    private send(frame: HTMLIFrameElement, data: any) {
        // the page has no origin of its own
        frame.contentWindow?.postMessage(data, "*")
    }

    private ask(frame: HTMLIFrameElement, data: any): Promise<any> {
        const id = ++this.asked
        return new Promise((resolve) => {
            const done = (answer: any) => {
                clearTimeout(timeout)
                this.waiting.delete(id)
                resolve(answer)
            }
            const timeout = setTimeout(() => done(null), ANSWER_LIMIT)
            this.waiting.set(id, done)
            this.send(frame, { ...data, id })
        })
    }

    // a page that hangs is taken away
    private watch(frame: HTMLIFrameElement, text: SermonTexts, area: FrameArea, verse?: boolean) {
        this.stopWatching()
        // the words have to be there when all movement has ended
        this.lastLook = setTimeout(async () => {
            const answer = await this.ask(frame, { type: "measure" })
            if (frame !== this.current || !answer) return
            const problems = checkFrameReport(answer.report, text, area, verse)
            if (problems.length) this.lose(frame, problems.join(", "))
        }, MOVEMENT)
        let missed = 0
        this.heartbeat = setInterval(() => {
            if (missed >= MISSED_PINGS) {
                this.lose(frame, "the animation stopped answering")
                return
            }
            missed++
            const id = ++this.asked
            this.waiting.set(id, () => {
                this.waiting.delete(id)
                missed = 0
            })
            this.send(frame, { type: "ping", id })
        }, PING)
    }

    private lose(frame: HTMLIFrameElement, why: string) {
        if (frame !== this.current) return
        console.error(`Live Sermon: the normal slide is shown, ${why}`)
        restartProcess()
        this.leave(true)
        this.onLost()
    }

    private stopWatching() {
        if (this.lastLook) clearTimeout(this.lastLook)
        this.lastLook = null
        if (this.heartbeat) clearInterval(this.heartbeat)
        this.heartbeat = null
    }
}
