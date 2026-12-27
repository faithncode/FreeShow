// Suggests how each slide of a presentation is animated, and which camera shot it gets. The designer checks it afterwards.
// Simple rules on purpose: always the same answer, also without internet. The words are never changed.
import type { SermonAnimation, SermonArt, SermonIcon, SermonSlide, SermonTexts } from "./sermonFile"
import type { SermonLayoutId } from "./sermonLayouts"

export type SourceSlide = {
    texts: string[] // the top text box first
    reference: string // of a verse
    hidden: boolean
    art: SermonArt[] // title pictures
    scene: string // the background of a title
}
export const SERMON_KINDS = ["title", "verse", "thought", "compare", "timeline", "list", "normal"] as const
export type SermonKind = (typeof SERMON_KINDS)[number]
// check: not certain, the designer has not looked at it yet
export type DraftSlide = SermonSlide & { kind: SermonKind; check: boolean }

const NONE: SermonTexts = ["", ""]
const each = (texts: SermonTexts, change: (text: string, i: number) => string) => texts.map((text, i) => (text ? change(text, i) : "")) as SermonTexts
const present = (texts: SermonTexts) => texts.filter(Boolean)
const countWords = (text: string) => text.split(/\s+/).filter(Boolean).length
const shortest = (texts: SermonTexts) => Math.min(...present(texts).map(countWords))

// TWO HALVES: "not this; but that"

const DENIES = /\b(not|no|never|rather|cannot)\b|n[’']t\b|வில்லை|இல்லை|அல்ல|மல்ல|போதாது|கூடாது/i

// where the second half starts, 0 when it is not certain
export function findSplit(text: string): number {
    const semicolons = [...text.matchAll(/;\s+/g)]
    if (semicolons.length === 1) return semicolons[0].index! + semicolons[0][0].length

    const even = text.match(/^Even (?:as|though|if|when)\b[^,]*,\s+/) || text.match(/^.{4,}?(?:னாலும்|ட்டாலும்)\s+/)
    return even && even[0].length < text.length ? even[0].length : 0
}

export function splitTexts(text: SermonTexts, starts: number[]): { first: SermonTexts; second: SermonTexts } {
    return { first: each(text, (a, i) => a.slice(0, starts[i]).trim()), second: each(text, (a, i) => a.slice(starts[i]).trim()) }
}

function getCompare(text: SermonTexts): SermonAnimation | null {
    const starts = text.map(findSplit)
    if (text.some((a, i) => a && !starts[i])) return null
    const isEven = present(text).some((a) => /^Even /.test(a) || !a.includes(";"))
    if (!isEven && !present(text).some((a) => DENIES.test(a))) return null
    return { type: "compare", icon: isEven ? "swap" : "x", ...splitTexts(text, starts) }
}

// AGES AND YEARS

function findNumber(text: string): string {
    const match = text.match(/^(\d{1,4})\s*(?:வயதி|ஆண்டு|வருட|நாட்)/) || text.match(/^(?:at the age of|at age|aged?|in)\s+(\d{1,4})\b/i) || text.match(/^(\d{1,4})\s+(?:years?|days?|weeks?|months?)\b/i)
    return match?.[1] || ""
}

// the first of more sentences is most often the point
function firstSentence(text: SermonTexts): SermonTexts {
    const firsts = each(text, (a) => a.match(/^.+?[.!?…](?=\s)/)?.[0] || "")
    // almost everything highlighted is nothing highlighted
    return text.every((a, i) => !a || (firsts[i] && firsts[i].length < a.length * 0.6)) ? firsts : NONE
}

const ICON_WORDS: [SermonIcon, RegExp][] = [
    ["heart", /thank|grat|heart|love|worship|praise|நன்றி|இருதய|அன்பு|துதி/i],
    ["shield", /protect|preserv|strength|courage|guard|keep|kept|பாதுகா|காத்த|பெலன்|தைரிய/i],
    ["path", /journey|path|walk|way\b|பயண|பாதை|வழி/i],
    ["people", /people|church|men\b|disciples|galatians|ஜன|மனித|சபை/i]
]
const getIcon = (text: SermonTexts): SermonIcon => (present(text).some((a) => a.trim().endsWith(":")) ? "list" : ICON_WORDS.find(([, words]) => words.test(text.join(" ")))?.[0] || "check")

// LISTS

const NUMBERS: { [word: string]: number } = { two: 2, three: 3, four: 4, five: 5, six: 6, "2": 2, "3": 3, "4": 4, "5": 5, "6": 6, இரண்டு: 2, மூன்று: 3, நான்கு: 4, ஐந்து: 5, ஆறு: 6 }

function getListLength(heading: SermonTexts, next: { text: SermonTexts; isPoint: boolean }[]): number {
    if (!present(heading).some((a) => a.trim().endsWith(":"))) return 0
    const run = next.findIndex((a) => !a.isPoint)
    const points = run < 0 ? next : next.slice(0, run)

    const said = heading
        .join(" ")
        .toLowerCase()
        .split(/[\s:,.-]+/)
        .map((word) => NUMBERS[word])
        .find(Boolean)
    if (said) return points.length >= said && points.slice(0, said).every((a) => shortest(a.text) <= 12) ? said : 0

    const other = points.findIndex((a) => shortest(a.text) > 4)
    const count = other < 0 ? points.length : other
    return count >= 2 && count <= 6 ? count : 0
}

// ALL SLIDES

export function suggestSlides(slides: SourceSlide[]): DraftSlide[] {
    const texts = slides.map(({ texts }) => [texts[0] || "", texts[1] || ""] as SermonTexts)
    const isPoint = slides.map((a) => !a.hidden && !a.reference && a.texts.length > 0 && a.texts.length < 3)
    const numbers = texts.map((text, i) => {
        const found = isPoint[i] ? present(text).map(findNumber) : []
        return found[0] && found.every((a) => a === found[0]) ? found[0] : ""
    })
    const points = [...new Set(numbers.filter(Boolean))].sort((a, b) => Number(a) - Number(b))
    const hasTimeline = points.length > 1 && points.length < 7

    const drafts = slides.map((slide, i): DraftSlide => {
        const text = texts[i]
        const make = (kind: SermonKind, animation?: SermonAnimation, check = false): DraftSlide => ({ text, kind, check, ...(animation ? { animation } : {}) })

        if (slide.hidden) return make("normal")
        if (!slide.texts.length) return slide.art.length && slide.scene ? make("title", { type: "art", scene: slide.scene, art: slide.art, sweep: i > 0 }) : make("normal")
        if (slide.texts.length > 2) return { ...make("normal", undefined, true), text: NONE }
        if (slide.reference) return text[1] ? make("verse", { type: "verse" }) : make("normal", undefined, true)
        if (hasTimeline && numbers[i]) return make("timeline", { type: "timeline", points, at: points.indexOf(numbers[i]), key: firstSentence(text) })

        const compare = getCompare(text)
        if (compare) return make("compare", compare)
        return make("thought", { type: "thought", icon: getIcon(text), key: firstSentence(text) }, true)
    })

    drafts.forEach((draft, i) => {
        if (draft.kind !== "thought") return
        const next = drafts.slice(i + 1).map((a) => ({ text: a.text, isPoint: a.kind === "thought" }))
        const length = getListLength(draft.text, next)
        if (length) makeList(drafts, i + 1, length)
    })

    return drafts
}

export function makeList(drafts: DraftSlide[], start: number, length: number) {
    const items = drafts.slice(start, start + length).map((a) => a.text)
    items.forEach((_, at) => {
        const draft = drafts[start + at]
        drafts[start + at] = { ...draft, kind: "list", check: true, animation: { type: "list", id: `list${start + 1}`, items, at } }
    })
}

// CHANGES

export function setKind(draft: DraftSlide, kind: SermonKind, drafts: DraftSlide[]): DraftSlide {
    const { animation: _old, ...rest } = draft
    const { text } = draft
    const key: SermonTexts = NONE
    const change = (animation?: SermonAnimation): DraftSlide => ({ ...rest, kind, ...(animation ? { animation } : {}) })

    if (kind === draft.kind) return draft
    if (kind === "verse") return change({ type: "verse" })
    if (kind === "thought") return change({ type: "thought", icon: getIcon(text), key: firstSentence(text) })
    if (kind === "timeline") {
        const other = drafts.find((a) => a.animation?.type === "timeline")?.animation
        return change({ type: "timeline", points: other?.type === "timeline" ? other.points : ["1", "2"], at: 0, key })
    }
    if (kind === "list") return change({ type: "list", id: `list${Math.max(0, drafts.indexOf(draft)) + 1}`, items: [text], at: 0 })
    if (kind === "compare") {
        // the middle word when there is no better place, so there is something to move
        const middle = (a: string) => a.indexOf(" ", a.length / 2) + 1 || a.lastIndexOf(" ") + 1
        return change({
            type: "compare",
            icon: "x",
            ...splitTexts(
                text,
                text.map((a) => findSplit(a) || middle(a))
            )
        })
    }
    return change()
}

const sameKey = (a: DraftSlide) => JSON.stringify([a.kind === "title", a.text])

// a presentation that is added again: slides with the same words keep what was chosen
export function keepChoices(before: DraftSlide[], after: DraftSlide[]): DraftSlide[] {
    const left = [...before]
    const kept = after.map((slide) => {
        const index = left.findIndex((a) => sameKey(a) === sameKey(slide))
        if (index < 0) return { ...slide, check: true }
        const [old] = left.splice(index, 1)
        // the pictures can be new
        const animation = slide.kind === "title" ? slide.animation : old.animation
        const { animation: _animation, ...rest } = old
        return { ...rest, ...(animation ? { animation } : {}) }
    })

    // a list shows the words of all its slides
    return kept.map((slide) => {
        const list = slide.animation
        if (list?.type !== "list") return slide
        const items = kept.filter((a) => a.animation?.type === "list" && a.animation.id === list.id)
        const same = items.length === list.items.length && items.every((a, i) => JSON.stringify(a.text) === JSON.stringify(list.items[i]))
        return same ? slide : { ...setKind(slide, "thought", kept), check: true }
    })
}

// SHOTS

const SMALL: SermonLayoutId[] = ["side", "sideL", "stand"]
const LARGE: SermonLayoutId[] = ["halfL", "half"]

// each thought gets another shot than the one before. Both languages of a verse, and a list, are one thought.
export function planShots(drafts: DraftSlide[], fits: (slide: DraftSlide, shot: SermonLayoutId) => boolean): DraftSlide[] {
    const planned = drafts.map((a) => ({ ...a }))
    const used: { [shot: string]: number } = {}
    let last = ""

    for (let i = 0; i < planned.length;) {
        const first = planned[i]
        const together = (a?: DraftSlide) => {
            if (!a || a.kind !== first.kind) return false
            if (a.animation?.type === "list" && first.animation?.type === "list") return a.animation.id === first.animation.id
            return a.kind === "verse" || a.kind === "timeline"
        }
        let end = i + 1
        while (together(planned[end])) end++
        const slides = planned.slice(i, end)

        if (first.animation && first.kind !== "title") {
            const has = (shot: SermonLayoutId) => slides.every((slide) => fits(slide, shot))
            const short = slides.every((a) => a.text.join("").length < 90) && first.kind === "thought"
            const large = [...(short && slides.length === 1 ? (["line"] as SermonLayoutId[]) : []), ...LARGE].filter(has)
            const small = SMALL.filter(has)
            const oldest = (shots: SermonLayoutId[]) => shots.filter((a) => a !== last).sort((a, b) => (used[a] || 0) - (used[b] || 0))[0]
            const shot = oldest(large) || oldest(small) || [...large, ...small][0] || "text"

            used[shot] = i + 1
            last = shot
            slides.forEach((slide) => (slide.shot = shot))
        } else {
            slides.forEach((slide) => delete slide.shot)
        }
        i = end
    }

    return planned
}
