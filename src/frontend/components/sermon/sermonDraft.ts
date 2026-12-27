import { get, writable } from "svelte/store"
import { getSermonColors } from "../../../common/sermonColors"
import { decodeText, getAnimationFiles, SERMON_BOXES, type SermonArt, type SermonSourceFile, type SermonTheme } from "../../../common/sermonFile"
import { getSameShare, keepChoices, suggestSlides, type DraftSlide, type SourceSlide } from "../../../common/sermonSuggest"
import type { Show } from "../../../types/Show"
import { convertPowerpoint } from "../../converters/powerpoint/powerpointImporter"
import { compositeBackgroundOnly, parseItemPosition } from "../../converters/powerpoint/powerpointCompositor"
import { special } from "../../stores"
import { encodeFilePath } from "../helpers/media"
import { cutSubject, findAccent, getBackground } from "./sermonPictures"

export type DraftFile = { path?: string; data?: string }
export type SermonDraft = {
    title: string
    date: string
    preacher?: string
    presentation: string // path
    hash: string // of the presentation when it was read
    folder: string // to save in
    plain: string // path
    ink: string
    accent: string
    message: string
    theme: SermonTheme
    files: { [name: string]: DraftFile }
    slides: DraftSlide[]
}

// stays when the screen is closed
export const sermonDraft = writable<SermonDraft | null>(readKept())

// and when FreeShow is closed before it is saved
const KEPT = "sermonDraft"
function readKept(): SermonDraft | null {
    try {
        return JSON.parse(localStorage.getItem("sermonDraft") || "null")
    } catch {
        return null
    }
}

let keepTimeout: NodeJS.Timeout | null = null
let kept = get(sermonDraft)
sermonDraft.subscribe((draft) => {
    if (draft === kept) return
    kept = draft
    if (keepTimeout) clearTimeout(keepTimeout)
    keepTimeout = setTimeout(() => {
        try {
            if (draft) localStorage.setItem(KEPT, JSON.stringify(draft))
            else localStorage.removeItem(KEPT)
        } catch {
            // the pictures of a presentation alone can be too large
            localStorage.removeItem(KEPT)
            console.warn("Live Sermon: the draft is too large to keep, save it before closing")
        }
    }, 400)
})

const FONT = "MuktaMalar-ExtraBold.ttf"
const PICTURE = /\.(jpe?g|png|webp)$/i
const clean = (text: string) => decodeText(text).replace(/\s+/g, " ").trim()

export function getFileUrl(files: SermonDraft["files"], name: string): string {
    const file = files[name]
    if (file?.path) return encodeFilePath(file.path)
    const type = name.endsWith(".jpg") ? "image/jpeg" : name.endsWith(".png") ? "image/png" : name.endsWith(".html") ? "text/html" : "font/ttf"
    return file?.data ? `data:${type};base64,${file.data}` : ""
}

type Read = { show: Show; ids: (string | undefined)[]; slides: any[] }
function readPresentation({ name, presentation }: SermonSourceFile): Promise<Read | null> {
    return new Promise((resolve) => {
        let read: Read | null = null
        let slides: any[] = []
        convertPowerpoint([{ name, content: presentation }], {
            readOnly: true,
            mergeNoTextSlides: true,
            onSource: (_file, source) => (slides = source.map((a) => a && { ...a, items: [...(a.items || [])] })),
            onShow: (_file, show, ids) => (read = { show, ids, slides }),
            onDone: () => resolve(read)
        })
    })
}

const isPicture = (item: any) => item?.type === "media" && typeof item.src === "string" && PICTURE.test(item.src)
const isFull = ({ width, height }: { width: number; height: number }) => width >= 1900 && height >= 1060

export async function makeDraft(source: SermonSourceFile, options: { plain: string; accent?: string }): Promise<SermonDraft | null> {
    const read = await readPresentation(source)
    if (!read || !source.path) return null
    const { show, ids, slides } = read
    const layout = Object.values(show.layouts)[0]?.slides?.[0]

    const files: SermonDraft["files"] = {}
    const names = new Map<string, string>()
    const add = (path: string, start: string) => {
        const known = names.get(path)
        if (known) return known
        const name = `${start}${names.size + 1}${path.slice(path.lastIndexOf(".")).toLowerCase()}`
        names.set(path, name)
        files[name] = { path }
        return name
    }
    const contentFolder = source.presentation.contentFolder || ""
    const getBackgroundPath = async (slide: any, key: string) => (typeof slide.bgImage === "string" && PICTURE.test(slide.bgImage) ? slide.bgImage : await compositeBackgroundOnly(slide, contentFolder, key).catch(() => ""))

    const inks: string[] = []
    const boxes: number[][] = []
    let content: any = null

    const sources: SourceSlide[] = []
    for (let i = 0; i < slides.length; i++) {
        const id = ids[i] || ""
        const slide = show.slides[id]
        const from = slides[i]
        const hidden = !slide || !!(layout?.id === id ? layout : layout?.children?.[id])?.disabled
        const blocks = (slide?.items || [])
            .filter((item: any) => !item.type || item.type === "text")
            .map((item: any) => ({ item, place: parseItemPosition(item), text: clean((item.lines || []).map((line: any) => (line.text || []).map((a: any) => a.value || "").join("")).join(" ")) }))
            .filter((a) => a.text)
            .sort((a, b) => a.place.top - b.place.top)

        const reference = clean(String(slide?.customDynamicValues?.scripture_reference || ""))
        const texts = reference
            ? [
                  reference,
                  blocks
                      .filter((a) => a.text !== reference)
                      .map((a) => a.text)
                      .join(" ")
              ].filter(Boolean)
            : blocks.map((a) => a.text)

        if (blocks.length && !hidden) {
            if (!reference) {
                blocks.forEach(({ place }) => boxes.push([place.left, place.top, place.left + place.width, place.top + place.height]))
                if (!content) content = from
            }
            const color = blocks[0].item.lines?.[0]?.text?.[0]?.style?.match(/(?:^|;)\s*color:\s*([^;]+)/i)?.[1]
            if (color) inks.push(color.trim())
        }

        const art: SermonArt[] = []
        let scene = ""
        if (from && !blocks.length && !hidden) {
            const pictures = from.items.filter((item: any) => isPicture(item) && !item.decoration && item.src !== from.bgImage)
            // one full picture is not a title
            if (pictures.some((item: any) => !isFull(parseItemPosition(item)))) {
                pictures.forEach((item: any) => {
                    const { left, top, width } = parseItemPosition(item)
                    art.push({ file: add(item.src, "title"), x: Math.round(left), y: Math.round(top), w: Math.round(width) })
                })
                const path = await getBackgroundPath(from, `sermon${i + 1}`)
                if (path) scene = add(path, "scene")
            }
        }
        sources.push({ texts, reference, hidden, art, scene })
    }

    content ||= slides.find((slide, i) => slide && sources[i].texts.length && !sources[i].hidden)
    if (!content) return null

    // DESIGN

    const theme: SermonTheme = { background: "background.jpg", font: FONT }
    let message = ""
    const small = content.items.find((item: any) => {
        const { width, height } = parseItemPosition(item)
        return isPicture(item) && item.decoration && item.src !== content.bgImage && width > 200 && width < 900 && width / height > 1.8
    })
    // the small title is a picture of its own, so it is not cut out with the subject
    const contentPath = await getBackgroundPath({ ...content, items: content.items.filter((item: any) => item !== small) }, "sermon")
    let subjectBox: [number, number, number] = SERMON_BOXES.subject
    let titleBox: [number, number, number] = SERMON_BOXES.title

    const cut = options.plain && contentPath ? await cutSubject(encodeFilePath(contentPath), encodeFilePath(options.plain)).catch(() => null) : null
    if (cut) {
        files[theme.background] = { data: await getBackground(encodeFilePath(options.plain)) }
        files["subject.png"] = { data: cut.data }
        theme.subject = "subject.png"
        subjectBox = cut.box

        if (small) {
            const { left, top, width } = parseItemPosition(small)
            theme.title = add(small.src, "small")
            titleBox = [Math.max(0, Math.round(left)), Math.max(0, Math.round(top)), Math.round(width)]
        }
    } else {
        // everything stays where it is in the presentation
        const composite = await compositeBackgroundOnly(content, contentFolder, "sermon_all").catch(() => contentPath)
        files[theme.background] = { data: await getBackground(encodeFilePath(composite || contentPath)) }
        message = options.plain ? "The plain background does not match this presentation, so the subject could not be cut out." : "Without the plain background, the slides have no camera beside the text."
    }

    const font = await (await fetch(`./fonts/${FONT}`)).arrayBuffer()
    files[FONT] = { data: toBase64(font) }

    const cameras = get(special).sermonCameras || {}
    theme.cameras = {}
    for (const [camera, path] of Object.entries<string>(cameras)) if (path && PICTURE.test(path)) theme.cameras[camera] = add(path, "camera")

    const text = getUnion(boxes)
    theme.boxes = { text, title: titleBox, subject: subjectBox }

    const ink = mostCommon(inks) || "#1c1c1c"
    const titles = sources.flatMap((a) => a.art.map((b) => getFileUrl(files, b.file)))
    const accent = options.accent || (await findAccent([...new Set(titles)].slice(0, 6))) || "#b06a16"
    theme.colors = getSermonColors(ink, accent)

    const folder = getFolder(source.path)
    return { title: source.name, date: nextSunday(), presentation: source.path, hash: source.hash || "", folder, plain: options.plain, ink, accent, message, theme, files, slides: suggestSlides(sources) }
}

// a file that was made before: everything that was chosen is in it
export function openDraft({ sermon, folder, path, hash }: SermonSourceFile, savedPath: string): SermonDraft | null {
    if (!sermon?.theme || !folder || !path) return null

    const names = getAnimationFiles(sermon)
    const files = Object.fromEntries(names.map((name) => [name, { path: `${folder.replace(/\\/g, "/")}/${name}` }]))
    const slides = sermon.slides.map((slide): DraftSlide => ({ ...slide, check: false }))

    return {
        title: sermon.title,
        preacher: sermon.preacher,
        date: sermon.date || nextSunday(),
        presentation: path,
        hash: hash || "",
        folder: getFolder(savedPath),
        plain: "",
        ink: sermon.theme.colors?.ink || "",
        accent: sermon.theme.colors?.accent || "",
        message: "",
        theme: sermon.theme,
        files,
        slides
    }
}

const getFolder = (path: string) => {
    const folder = path.slice(0, Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")))
    // the root of a drive
    return /^[a-z]:$/i.test(folder) ? `${folder}\\` : folder || "/"
}

// a corrected presentation keeps the design and all choices, null: this is another sermon
export function correctDraft(before: SermonDraft, made: SermonDraft): SermonDraft | null {
    if (getSameShare(before.slides, made.slides) < 0.5) return null
    // the title pictures of the new presentation, with names that are not used yet
    const files = { ...before.files }
    const start = `t${Date.now().toString(36)}_`
    const rename = (name: string) => {
        files[start + name] = made.files[name]
        return start + name
    }
    const after = made.slides.map((slide): DraftSlide => {
        if (slide.animation?.type !== "art") return slide
        return { ...slide, animation: { ...slide.animation, scene: rename(slide.animation.scene), art: slide.animation.art.map((a) => ({ ...a, file: rename(a.file) })) } }
    })
    return { ...before, presentation: made.presentation, hash: made.hash, files, slides: keepChoices(before.slides, after) }
}

function getUnion(boxes: number[][]): [number, number, number, number] {
    if (!boxes.length) return SERMON_BOXES.text
    const left = Math.max(20, Math.min(...boxes.map((a) => a[0])))
    const top = Math.max(20, Math.min(...boxes.map((a) => a[1])))
    const width = Math.min(1900, Math.max(...boxes.map((a) => a[2]))) - left
    const height = Math.min(1060, Math.max(...boxes.map((a) => a[3]))) - top
    // too small for text at full size
    return width < 900 || height < 600 ? SERMON_BOXES.text : [Math.round(left), Math.round(top), Math.round(width), Math.round(height)]
}

function mostCommon(values: string[]) {
    const count: { [value: string]: number } = {}
    values.forEach((a) => (count[a] = (count[a] || 0) + 1))
    return Object.keys(count).sort((a, b) => count[b] - count[a])[0]
}

function toBase64(buffer: ArrayBuffer) {
    const bytes = new Uint8Array(buffer)
    let text = ""
    for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    return btoa(text)
}

export function nextSunday(from = new Date()) {
    const date = new Date(from.getFullYear(), from.getMonth(), from.getDate() + ((7 - from.getDay()) % 7))
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`
}

// only what the slides use
export function getSaveData(draft: SermonDraft) {
    const slides = draft.slides.map(({ check: _check, off: _off, chosen: _chosen, ...slide }: any) => slide)
    const cameras = Object.values(draft.theme.cameras || {})

    return {
        folder: draft.folder,
        name: `${draft.title} ${draft.date}`.trim(),
        hash: draft.hash,
        sermon: { title: draft.title, ...(draft.preacher ? { preacher: draft.preacher } : {}), date: draft.date, presentation: "slides.pptx", theme: draft.theme, slides },
        files: [{ name: "slides.pptx", path: draft.presentation }, ...getAnimationFiles({ theme: draft.theme, slides }).map((name) => ({ name, ...draft.files[name], ...(cameras.includes(name) ? { optional: true } : {}) }))]
    }
}
