// What can be known from a presentation alone: titles and verses are animated, and get a camera shot.
// A point is a normal slide until the design skill has made its page. The words are never changed.
import type { SermonAnimation, SermonArt, SermonSlide, SermonTexts } from "./sermonFile"
import type { SermonLayoutId } from "./sermonLayouts"

export type SourceSlide = {
    texts: string[] // the top text box first
    reference: string // of a verse
    hidden: boolean
    art: SermonArt[] // title pictures
    scene: string // the background of a title
}
// check: the designer has to look at it. off: the animation that was turned off
export type DraftSlide = SermonSlide & { check: boolean; off?: SermonAnimation }

export function suggestSlides(slides: SourceSlide[]): DraftSlide[] {
    return slides.map(({ texts, reference, hidden, art, scene }, i) => {
        const text: SermonTexts = [texts[0] || "", texts[1] || ""]
        const normal: DraftSlide = { text, check: false }
        if (hidden) return normal
        if (!texts.length) return art.length && scene ? { ...normal, animation: { type: "art", scene, art, sweep: i > 0 } } : normal
        if (texts.length > 2) return { text: ["", ""], check: true }
        if (reference) return text[1] ? { ...normal, animation: { type: "verse" } } : { ...normal, check: true }
        return normal
    })
}

const isTitle = (slide: DraftSlide) => (slide.animation || slide.off)?.type === "art"
const getKey = (slide: DraftSlide) => JSON.stringify([isTitle(slide), slide.text])

// how much of the new slides was there before, 0 to 1
export function getSameShare(before: DraftSlide[], after: DraftSlide[]): number {
    const known = new Set(before.map(getKey))
    const withText = after.filter((a) => a.text[0])
    return withText.length ? withText.filter((a) => known.has(getKey(a))).length / withText.length : 0
}

// a corrected presentation: slides with the same words keep everything, the others have to be looked at
export function keepChoices(before: DraftSlide[], after: DraftSlide[]): DraftSlide[] {
    const left = [...before]
    const kept = after.map((slide) => {
        // title slides have no words to compare, so the pictures always come from the new presentation
        if (isTitle(slide)) return { ...slide, check: true }
        const index = left.findIndex((a) => getKey(a) === getKey(slide))
        if (index < 0) return { ...slide, check: true }
        return left.splice(index, 1)[0]
    })

    // files from before: a list shows the words of all its slides
    return kept.map((slide) => {
        const list = slide.animation
        if (list?.type !== "list") return slide
        const words = kept.filter((a) => a.animation?.type === "list" && a.animation.id === list.id).map((a) => a.text)
        if (JSON.stringify(words) === JSON.stringify(list.items)) return slide
        const { animation: _animation, ...rest } = slide
        return { ...rest, check: true }
    })
}

const SMALL: SermonLayoutId[] = ["side", "sideL", "stand"]
export const PLANNED_SHOTS: SermonLayoutId[] = SMALL

// both languages of a verse have one shot, and the next verse has another one
export function planShots(slides: DraftSlide[], fits: (index: number, shot: SermonLayoutId) => boolean): DraftSlide[] {
    const planned = slides.map((a) => ({ ...a }))
    const needs = (slide?: DraftSlide) => slide?.animation?.type === "verse" && !slide.shot
    let last = ""

    for (let i = 0; i < planned.length;) {
        if (!needs(planned[i])) {
            if (planned[i].shot) last = planned[i].shot!
            i++
            continue
        }
        const end = needs(planned[i + 1]) ? i + 2 : i + 1
        const possible = SMALL.filter((shot) => Array.from({ length: end - i }).every((_, k) => fits(i + k, shot)))
        const shot = possible.find((a) => a !== last) || possible[0] || "text"
        for (; i < end; i++) planned[i].shot = shot
        last = shot
    }

    return planned
}
