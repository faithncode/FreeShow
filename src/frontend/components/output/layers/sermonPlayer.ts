// Plays the page of a slide in a locked frame, over the background and the camera.
// A page is made ready out of sight, and replaces the one before it only when all checks are good.
import type { SermonTexts } from "../../../../common/sermonFile"
import { checkFrameReport, type FrameArea } from "../../../../common/sermonFrame"

const ANSWER_LIMIT = 2500
const PING = 1000
const MISSED_PINGS = 4
const LEAVE_TIME = 420

export type PlayRequest<Id extends string> = { page: string; text: SermonTexts; verse?: boolean; areas: { id: Id; area: FrameArea }[]; still?: boolean }

export class SermonPlayer {
    private turn = 0
    private current: HTMLIFrameElement | null = null
    private lastRequest = ""
    private heartbeat: NodeJS.Timeout | null = null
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

    // the first area with room, null: none is good, undefined: something else has been asked for in the meantime
    async show<Id extends string>({ page, text, verse, areas, still }: PlayRequest<Id>): Promise<Id | null | undefined> {
        const turn = ++this.turn
        // the same slide with another shot is not played again
        const request = JSON.stringify([page.length, page.slice(-2000), text])
        const again = !!this.current && request === this.lastRequest

        const frame = document.createElement("iframe")
        frame.setAttribute("sandbox", "allow-scripts")
        frame.setAttribute("tabindex", "-1")
        frame.title = "Slide"
        frame.style.cssText = "position:absolute;left:0;top:0;width:1920px;height:1080px;border:0;background:none;opacity:0;pointer-events:none;"
        const loaded = new Promise<boolean>((resolve) => {
            frame.onload = () => resolve(true)
            setTimeout(() => resolve(false), ANSWER_LIMIT)
        })
        frame.srcdoc = page
        this.host.append(frame)

        let problems: string[] = ["the page did not load"]
        if (await loaded) {
            for (const { id, area } of areas) {
                if (turn !== this.turn) break
                const answer = await this.ask(frame, { type: "start", area, text })
                if (!answer) {
                    problems = ["the page does not answer"]
                    break
                }
                problems = checkFrameReport(answer.report, text, area, verse)
                if (problems.length || turn !== this.turn) continue

                this.replace(frame)
                this.lastRequest = request
                if (!still && !again) this.send(frame, { type: "play" })
                if (!still) this.watch(frame)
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
    private watch(frame: HTMLIFrameElement) {
        this.stopWatching()
        let missed = 0
        this.heartbeat = setInterval(() => {
            if (missed >= MISSED_PINGS) {
                console.error("Live Sermon: the animation stopped answering, the normal slide is shown")
                this.leave(true)
                return this.onLost()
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

    private stopWatching() {
        if (this.heartbeat) clearInterval(this.heartbeat)
        this.heartbeat = null
    }
}
