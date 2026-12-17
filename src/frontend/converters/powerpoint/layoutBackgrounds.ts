// Sermon PPT: the background of a layout (picture and decoration shapes) is drawn once and used by every text slide on that layout
// Pure logic, so it can be tested

export type BackgroundSlide = { items: any[]; bgImage?: string | null; layoutNumber?: number }

export const MASTER_KEY = "master"

export const getLayoutKey = (slide: { layoutNumber?: number }) => (slide.layoutNumber ? `layout${slide.layoutNumber}` : MASTER_KEY)

const hasBackground = (slide: BackgroundSlide) => !!slide.bgImage || slide.items.some((item) => item.decoration)
const hasText = (slide: BackgroundSlide) => slide.items.some((item) => item.type === "text")

// the slide each layout takes its background from: a text slide has only the layout background (no slide pictures of its own),
// a slide with only pictures is used when no text slide on that layout has one
export function pickBackgroundSources<T extends BackgroundSlide>(slides: (T | undefined)[]): Map<string, T> {
    const sources = new Map<string, T>()
    const add = (slide: T) => {
        const key = getLayoutKey(slide)
        if (!sources.has(key)) sources.set(key, slide)
    }

    const available = slides.filter((slide): slide is T => !!slide && hasBackground(slide))
    available.filter(hasText).forEach(add)
    available.forEach(add)

    return sources
}

// a layout without a background of its own uses the first one found
export function getBackgroundKey(sources: Map<string, unknown>, slide: { layoutNumber?: number }): string | null {
    const key = getLayoutKey(slide)
    if (sources.has(key)) return key
    return sources.keys().next().value ?? null
}
