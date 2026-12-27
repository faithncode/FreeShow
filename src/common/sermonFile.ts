// Live Sermon files (.sermon): a zip with "sermon.json" and a flat "files" folder: the presentation (.pptx), pictures and one font.
// The presentation is imported like any Sermon PPT, and stays editable. Animations are drawn over the slides: data for FreeShow (version 1), or a page for each slide that runs in a locked frame (version 2, see sermonFrame.ts).
// A problem with the presentation stops the import. A problem with an animation only turns that animation off.
// No file access here.

export const SERMON_FORMAT = "freeshow-sermon"
export const SERMON_VERSION = 2
export const SERMON_EXTENSION = "sermon"
export const SERMON_FOLDER = "Sermon"

export const SERMON_ICONS = ["heart", "shield", "check", "x", "swap", "people", "path", "list"] as const
export type SermonIcon = (typeof SERMON_ICONS)[number]

export type SermonArt = { file: string; x: number; y: number; w: number }
// texts are always [first language, second language]
export type SermonTexts = [string, string]
// html: the base style of the page is the finished look, assets are the pictures it uses
export type SermonAnimation = { type: "html"; file: string; assets?: string[]; verse?: boolean } | { type: "art"; scene: string; art: SermonArt[]; sweep?: boolean } | { type: "verse" } | { type: "thought"; icon: SermonIcon; key: SermonTexts } | { type: "compare"; icon: SermonIcon; first: SermonTexts; second: SermonTexts } | { type: "timeline"; points: string[]; at: number; key: SermonTexts } | { type: "list"; id: string; items: SermonTexts[]; at: number }

export type SermonSlide = {
    name?: string
    section?: string
    text: SermonTexts // the words of the slide, verse: [reference, verse]
    animation?: SermonAnimation
    shot?: string // planned camera shot, kept for later use
}

export const SERMON_COLORS = ["ink", "soft", "key", "mark", "mute", "card", "line", "accent", "on", "cream"] as const
// places on a 1920x1080 slide: text [x, y, width, height], title and subject [x, y, width]
export type SermonBoxes = { text: [number, number, number, number]; title: [number, number, number]; subject: [number, number, number] }
export const SERMON_BOXES: SermonBoxes = { text: [34, 59, 1347, 965], title: [1420, 600, 460], subject: [1431, 735, 483] }
export type SermonTheme = { background: string; subject?: string; title?: string; font: string; cameras?: { [camera: string]: string }; colors?: { [key in (typeof SERMON_COLORS)[number]]?: string }; boxes?: SermonBoxes }

export type SermonFile = {
    format: string
    version: number
    title: string
    preacher?: string
    date?: string
    presentation: string
    files: { [name: string]: { size: number; sha256: string } }
    // in the order of the slides in the presentation
    theme?: SermonTheme
    slides: SermonSlide[]
}

// a list shows the words of all its slides, so none of them can be edited
export function isSameSermon(show: any, slide: any): boolean {
    if (!hasSameWords(slide.sermon, slide.items)) return false
    const list = slide.sermon.animation
    if (list?.type !== "list") return true

    const others = Object.values<any>(show?.slides || {}).filter((a) => a?.sermon?.animation?.type === "list" && a.sermon.animation.id === list.id)
    const words = others.map((a) => plain(a.sermon.text.join("")))
    return others.every((a) => hasSameWords(a.sermon, a.items)) && list.items.every((a: SermonTexts) => words.includes(plain(a.join(""))))
}

// making a file
export type SermonSourceFile = { name: string; path?: string; hash?: string; warnings?: string[]; presentation?: any; sermon?: SermonFile; folder?: string; error?: string }
export type SermonSave = { folder: string; name: string; sermon: Omit<SermonFile, "format" | "version" | "files">; files: { name: string; path?: string; data?: string; optional?: boolean }[]; hash?: string }

export type SermonCheck = { errors: string[]; warnings: string[]; animated: number; sermon: SermonFile | null }

const PICTURE = /\.(jpe?g|png|webp)$/i
const PRESENTATION = /\.pptx$/i
const FONT = /\.(ttf|otf|woff2?)$/i
const PAGE = /\.html$/i

export function isSafeSermonName(name: unknown): name is string {
    return typeof name === "string" && name.length < 200 && !name.startsWith(".") && !/[/\\\0:*?"<>|]/.test(name) && (PICTURE.test(name) || FONT.test(name) || PRESENTATION.test(name) || PAGE.test(name))
}

const isPair = (value: unknown): value is SermonTexts => Array.isArray(value) && value.length === 2 && value.every((a) => typeof a === "string")
const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value)
// the text of a slide is stored as HTML
export function decodeText(html: string): string {
    const named: { [name: string]: string } = { lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", amp: "&" }
    return html.replace(/<br\s*\/?>/gi, " ").replace(/&(?:#(\d+)|#x([0-9a-f]+)|(lt|gt|quot|apos|nbsp|amp));/gi, (_all, number, hex, name) => (name ? named[name.toLowerCase()] : String.fromCodePoint(number ? Number(number) : parseInt(hex, 16))))
}

const oneLine = (text: string) => text.normalize("NFC").replace(/\s+/g, " ").trim()
const plain = (text: string) => text.normalize("NFC").replace(/[\s\u200b-\u200d\ufeff]+/g, "")

// false when the slide has been edited, so old words are never animated
export function hasSameWords(slide: { text: SermonTexts; animation?: SermonAnimation }, items: any[] | undefined): boolean {
    const words = plain((items || []).flatMap((item) => (item?.lines || []).flatMap((line: any) => (line?.text || []).map((a: any) => decodeText(a?.value || "")))).join(""))
    return slide.text.every((text) => words.includes(plain(text))) && words.length === plain(slide.text.join("")).length
}

// good: the files that are there and complete
export function checkSermon(data: any, good: Set<string>): SermonCheck {
    const warnings: string[] = []
    const fail = (message: string): SermonCheck => ({ errors: [message], warnings: [], animated: 0, sermon: null })

    if (!data || typeof data !== "object" || data.format !== SERMON_FORMAT) return fail("This is not a Live Sermon file.")
    if (!Number.isInteger(data.version) || data.version < 1) return fail("The Live Sermon file has no version.")
    if (data.version > SERMON_VERSION) return fail("This file was made for a newer FreeShow. Update FreeShow and import it again.")
    if (typeof data.title !== "string" || !data.title.trim()) return fail("The Live Sermon file has no title.")
    if (!Array.isArray(data.slides) || !data.slides.length) return fail("The Live Sermon file has no slides.")

    const sermon: SermonFile = JSON.parse(JSON.stringify(data))
    const hasPicture = (name: unknown) => isSafeSermonName(name) && PICTURE.test(name) && good.has(name)

    if (!isSafeSermonName(data.presentation) || !PRESENTATION.test(data.presentation) || !good.has(data.presentation)) return fail("The presentation in the file is missing or damaged.")
    sermon.slides = sermon.slides.map((slide) => (slide && typeof slide === "object" ? { ...slide, text: isPair(slide.text) ? slide.text : ["", ""] } : { text: ["", ""] }))

    const themeProblem = getThemeProblem(sermon.theme, hasPicture, good)
    if (themeProblem) {
        warnings.push(`${themeProblem} All slides are shown without animation.`)
        delete sermon.theme
    } else {
        sermon.theme!.colors = safeColors(sermon.theme!.colors)
        sermon.theme!.boxes = safeBoxes(sermon.theme!.boxes)
        // only used in the previews of the layouts
        sermon.theme!.cameras = Object.fromEntries(Object.entries(sermon.theme!.cameras || {}).filter(([, name]) => hasPicture(name)))
    }

    let animated = 0
    sermon.slides.forEach((slide, i) => {
        if (!slide.animation) return
        const problem = themeProblem || getAnimationProblem(slide, hasPicture, good)
        if (!problem) {
            animated++
            return
        }
        delete slide.animation
        if (!themeProblem) warnings.push(`Slide ${i + 1}: ${problem}`)
    })

    return { errors: [], warnings, animated, sermon }
}

function getThemeProblem(theme: any, hasPicture: (name: unknown) => boolean, good: Set<string>) {
    if (!theme || typeof theme !== "object") return "The animation design is missing."
    if (!hasPicture(theme.background) || [theme.subject, theme.title].some((name) => name && !hasPicture(name))) return "A picture used by the animations is missing or damaged."
    if (!isSafeSermonName(theme.font) || !FONT.test(theme.font) || !good.has(theme.font)) return "The font is missing or damaged."
    return ""
}

// only plain hex colors, as they are written into a style
function safeColors(colors: any) {
    const safe: { [key: string]: string } = {}
    SERMON_COLORS.forEach((key) => {
        if (typeof colors?.[key] === "string" && /^#[0-9a-f]{3,8}$/i.test(colors[key])) safe[key] = colors[key]
    })
    return safe
}

function safeBoxes(boxes: any): SermonBoxes {
    const get = <T extends keyof SermonBoxes>(key: T): SermonBoxes[T] => {
        const box = boxes?.[key]
        const size = SERMON_BOXES[key].length
        return Array.isArray(box) && box.length === size && box.every((a) => isNumber(a) && a >= 0 && a <= 1920) ? (box as SermonBoxes[T]) : SERMON_BOXES[key]
    }
    return { text: get("text"), title: get("title"), subject: get("subject") }
}

function getAnimationProblem(slide: SermonSlide, hasPicture: (name: unknown) => boolean, good: Set<string>): string {
    const animation = slide.animation as any
    const [first, second] = slide.text
    const wrongWords = "the animation does not have the same words as the slide."

    if (animation.type === "art") {
        const art = Array.isArray(animation.art) && animation.art.length && animation.art.every((a: any) => hasPicture(a?.file) && isNumber(a.x) && isNumber(a.y) && isNumber(a.w))
        return art && hasPicture(animation.scene) ? "" : "a title picture is missing or damaged."
    }

    // a page can be for a slide in one language
    if (animation.type === "html") {
        if (!slide.text.some((a) => a.trim())) return "the text is missing."
        if (!isSafeSermonName(animation.file) || !PAGE.test(animation.file) || !good.has(animation.file)) return "the animation is missing or damaged."
        return animation.assets === undefined || (Array.isArray(animation.assets) && animation.assets.every(hasPicture)) ? "" : "a picture is missing or damaged."
    }

    if (!first.trim()) return "the text is missing."
    if (animation.type === "verse") return second.trim() ? "" : "the text is missing."

    if (animation.type === "thought" || animation.type === "timeline") {
        if (!isPair(animation.key) || !animation.key.every((key: string, i: number) => slide.text[i].includes(key))) return wrongWords
        if (animation.type === "thought") return SERMON_ICONS.includes(animation.icon) ? "" : "the icon is unknown."
        const points = Array.isArray(animation.points) && animation.points.length > 1 && animation.points.length < 7 && animation.points.every((a: any) => typeof a === "string" && a)
        return points && Number.isInteger(animation.at) && animation.points[animation.at] ? "" : "the timeline is not complete."
    }

    if (animation.type === "compare") {
        if (!isPair(animation.first) || !isPair(animation.second)) return wrongWords
        if (!slide.text.every((text, i) => (!text.trim() && !animation.first[i] && !animation.second[i]) || (animation.first[i].trim() && animation.second[i].trim() && oneLine(`${animation.first[i].trim()} ${animation.second[i].trim()}`) === oneLine(text)))) return wrongWords
        return SERMON_ICONS.includes(animation.icon) ? "" : "the icon is unknown."
    }

    if (animation.type === "list") {
        if (typeof animation.id !== "string" || !Array.isArray(animation.items) || animation.items.length > 6 || !animation.items.every(isPair)) return "the list is not complete."
        if (!Number.isInteger(animation.at)) return "the list is not complete."
        const item = animation.items[animation.at]
        return item && plain(item[0]) === plain(first) && plain(item[1]) === plain(second) ? "" : wrongWords
    }

    return "the animation is unknown."
}

// the files used by the animations, by the name in the sermon file
export function getAnimationFiles(sermon: Pick<SermonFile, "theme" | "slides">): string[] {
    if (!sermon.theme) return []
    const { background, subject, title, font } = sermon.theme
    const art = sermon.slides.flatMap(({ animation }) => (animation?.type === "art" ? [animation.scene, ...animation.art.map((a) => a.file)] : animation?.type === "html" ? [animation.file, ...(animation.assets || [])] : []))
    return [...new Set([background, subject, title, font, ...art, ...Object.values(sermon.theme.cameras || {})])].filter((name): name is string => !!name)
}

export function getSermonReport(title: string, slides: number, animated: number, warnings: string[]): string {
    const lines = [`<b>${escapeHtml(title)}</b>`, `Slides ready: ${slides} (editable)`, `Animated: ${animated}`]
    if (warnings.length) lines.push("", "<b>Shown as normal slides:</b>", ...warnings.slice(0, 8).map(escapeHtml))
    if (warnings.length > 8) lines.push(`and ${warnings.length - 8} more`)
    if (animated) lines.push("", "To show the animations, set <b>Live Sermon</b> for the output in Settings, Outputs.")
    return lines.join("<br>")
}

export const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
