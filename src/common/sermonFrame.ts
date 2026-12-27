// The animation of one slide is a page in a locked frame: no network, no files, nothing of the app.
// It gets the words, colors and font from here, and is measured before it is shown.
import type { SermonTexts, SermonTheme } from "./sermonFile"

export type FrameArea = [number, number, number, number]
type Rect = { left: number; top: number; right: number; bottom: number }
export type FrameText = Rect & { index: number; words: string; size: number; visible: boolean }
// others: text that is not from the slide
export type FrameReport = { texts: FrameText[]; others: (Rect & { text: string; size: number })[] }

const MIN_POINT = 64
const MIN_VERSE = 70
const MIN_OTHER = 48
const EDGE = 3

const POLICY = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:"
const DEFAULT_COLORS = { ink: "#261c16", soft: "#5a4738", key: "#a35c0c", mark: "#e9b8668c", mute: "#7a6655", card: "#fffaf1d9", line: "#e9c998", accent: "#b06a16", on: "#ffffff", cream: "#fffaf1" }

const STYLE = `*{margin:0;box-sizing:border-box}
:root{--calm:cubic-bezier(.16,1,.3,1);--even:cubic-bezier(.65,0,.2,1)}
html,body{width:1920px;height:1080px;overflow:hidden;background:none}
body{position:absolute;left:var(--x);top:var(--y);width:var(--w);height:var(--h);overflow:visible;display:flex;flex-direction:column;justify-content:center;font-family:Sermon;color:var(--ink);transition:opacity .35s,transform .4s}
p{font-size:64px;line-height:1.25;text-wrap:balance}
html.hold *,html.hold *::before,html.hold *::after{animation:none!important;transition:none!important}
html.leave body{opacity:0;transform:translateX(-80px)}`

// runs in the frame, before the page
const SCRIPT = `(() => {
    const root = document.documentElement
    root.classList.add("hold")
    const words = (text) => text.trim().split(/\\s+/).filter(Boolean)
    const visible = (elem) => {
        let opacity = 1
        for (let e = elem; e; e = e.parentElement) {
            const style = getComputedStyle(e)
            if (style.display === "none" || style.visibility !== "visible") return false
            opacity *= Number(style.opacity)
        }
        const color = getComputedStyle(elem).color.match(/rgba\\([^)]*,\\s*([\\d.]+)\\)/)
        return opacity * (color ? Number(color[1]) : 1) >= 0.5
    }
    // a scaled element looks smaller than its font size
    const size = (elem) => {
        const box = elem.getBoundingClientRect()
        const scale = elem.offsetHeight && elem.offsetWidth ? Math.min(1, box.height / elem.offsetHeight, box.width / elem.offsetWidth) : 1
        return Math.round(parseFloat(getComputedStyle(elem).fontSize) * (scale > 0.99 ? 1 : scale) * 10) / 10
    }
    // a parent that hides what is outside of it
    const cut = (elem, box) => {
        for (let e = elem; e && e !== document.body; e = e.parentElement) {
            const style = getComputedStyle(e)
            if (e !== elem && style.overflow !== "visible") {
                const parent = e.getBoundingClientRect()
                if (box.left < parent.left - 3 || box.right > parent.right + 3 || box.top < parent.top - 3 || box.bottom > parent.bottom + 3) return true
            }
            const inset = style.clipPath.match(/^inset\\(([^)]*?)(?: round.*)?\\)$/)
            if (inset ? inset[1].split(" ").some((a) => parseFloat(a) > 0) : style.clipPath !== "none") return true
        }
        return false
    }
    function fill(text) {
        document.querySelectorAll("[data-text]").forEach((elem) => {
            const [from, to] = (elem.dataset.w || "").split("-")
            elem.textContent = words(text[Number(elem.dataset.text)] || "").slice(Number(from) || 0, to ? Number(to) : undefined).join(" ")
            if (!elem.textContent) elem.style.display = "none"
        })
    }
    function measure() {
        const texts = [...document.querySelectorAll("[data-text]")].filter((a) => a.textContent).map((elem) => {
            const box = elem.getBoundingClientRect()
            // letters reach a little out of their line, that is not a line too many
            const range = document.createRange()
            range.selectNodeContents(elem)
            const line = range.getBoundingClientRect()
            return { index: Number(elem.dataset.text), words: elem.textContent, size: size(elem), visible: visible(elem) && !cut(elem, line), left: Math.min(box.left, line.left), right: Math.max(box.right, line.right), top: box.top, bottom: elem.scrollHeight - elem.clientHeight > parseFloat(getComputedStyle(elem).fontSize) * 0.6 ? box.top + elem.scrollHeight : box.bottom }
        })
        const others = []
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
        while (walker.nextNode()) {
            const elem = walker.currentNode.parentElement
            const text = walker.currentNode.textContent.trim()
            if (text && !elem.closest("[data-text],script,style,title,desc")) {
                const range = document.createRange()
                range.selectNodeContents(walker.currentNode)
                const { left, top, right, bottom } = range.getBoundingClientRect()
                // the lines of a font are higher than its numbers
                const space = (bottom - top) * 0.25
                others.push({ text, size: size(elem), left, right, top: top + space, bottom: bottom - space })
            }
        }
        // words made by the style
        document.querySelectorAll("body *").forEach((elem) => {
            for (const part of ["::before", "::after"]) {
                const text = (getComputedStyle(elem, part).content.match(/"[^"]*"/g) || []).join("").replace(/"/g, "")
                if (/\\p{L}/u.test(text)) others.push({ text, size: 99, left: 0, right: 0, top: 0, bottom: 0 })
            }
        })
        return { texts, others }
    }
    addEventListener("message", async ({ source, data }) => {
        if (source !== parent || !data) return
        const answer = (value) => parent.postMessage({ ...value, id: data.id }, "*")
        if (data.type === "ping") answer({ type: "pong" })
        if (data.type === "measure") answer({ type: "report", report: measure() })
        if (data.type === "play") {
            root.classList.remove("hold")
            dispatchEvent(new Event("play"))
        }
        if (data.type === "leave") {
            root.classList.add("leave")
            dispatchEvent(new Event("leave"))
        }
        if (data.type === "start") {
            "xywh".split("").forEach((key, i) => root.style.setProperty("--" + key, data.area[i] + "px"))
            fill(data.text)
            await document.fonts.load("64px Sermon", "அA").catch(() => {})
            await Promise.all([...document.images].map((a) => a.decode().catch(() => {})))
            dispatchEvent(new Event("area"))
            answer({ type: "report", report: measure() })
        }
    })
})()`

export type FrameData = { html: string; font: string; colors?: SermonTheme["colors"]; assets?: { [name: string]: string } }

// font and assets as data URLs, a page uses "asset:name.png"
export function getFrameHtml({ html, font, colors, assets = {} }: FrameData): string {
    const values = Object.entries({ ...DEFAULT_COLORS, ...(colors || {}) })
        .map(([key, value]) => `--${key}:${value};`)
        .join("")
    // the longest name first, as a name can be the end of another
    const page = Object.keys(assets)
        .sort((a, b) => b.length - a.length)
        .reduce((text, name) => text.split(`asset:${name}`).join(assets[name]), html)

    // the policy is first, so nothing in the page is read before it
    return `<!DOCTYPE html><html><head><meta http-equiv="Content-Security-Policy" content="${POLICY}"><meta charset="utf-8"><style>@font-face{font-family:Sermon;src:url("${font}")}:root{${values}}${STYLE}</style><script>${SCRIPT}</script></head><body>${page}</body></html>`
}

const plain = (text: string) => text.normalize("NFC").replace(/\s+/g, "")

// what is wrong, empty when it can be shown
export function checkFrameReport(report: FrameReport, text: SermonTexts, area: FrameArea, verse = false): string[] {
    const problems = new Set<string>()
    if (!Array.isArray(report?.texts) || !Array.isArray(report?.others)) return ["no report"]

    text.forEach((words, i) => {
        const shown = report.texts.filter((a) => a.index === i).map((a) => a.words)
        if (plain(shown.join(" ")) !== plain(words)) problems.add("not all words are shown in order")
    })

    const [x, y, width, height] = area
    report.texts.forEach((a, i) => {
        // the reference of a verse can be smaller
        const min = !verse ? MIN_POINT : a.index === 0 ? MIN_OTHER : MIN_VERSE
        if (!(a.size >= min)) problems.add(`text is ${a.size}px, at least ${min}px`)
        if (!a.visible) problems.add("text is hidden")
        if (!(a.left >= x - EDGE && a.top >= y - EDGE && a.right <= x + width + EDGE && a.bottom <= y + height + EDGE)) problems.add("text is outside its area")
        if (report.texts.slice(i + 1).some((b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > EDGE && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > EDGE)) problems.add("text is over other text")
    })

    report.others.forEach((a) => {
        if (report.texts.some((b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > EDGE && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > EDGE)) problems.add("a number is over the text")
        if (/\p{L}/u.test(a.text)) problems.add(`words that are not on the slide: ${a.text.slice(0, 30)}`)
        else if (!(a.size >= MIN_OTHER)) problems.add(`number is ${a.size}px, at least ${MIN_OTHER}px`)
    })

    return [...problems]
}
