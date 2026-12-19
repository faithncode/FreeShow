// Which screen an output belongs on. A screen is remembered by its name and size, as the system can give it a new id or
// place, and an output is never moved to another screen when its own is missing. Pure, so it can be tested.

type Bounds = { x: number; y: number; width: number; height: number }
export type DisplayLike = { id: number | string; label?: string; bounds: Bounds; scaleFactor?: number; internal?: boolean }
export type ScreenInfo = { label: string; width: number; height: number; scaleFactor: number; internal: boolean; x: number; y: number }
type Saved = { screen?: string | null; screenInfo?: ScreenInfo; bounds?: Bounds }

export function describeScreen(display: DisplayLike): ScreenInfo {
    const { x, y, width, height } = display.bounds
    return { label: display.label || "", width, height, scaleFactor: display.scaleFactor || 1, internal: !!display.internal, x, y }
}

// the pixels of the screen, those stay when the system scaling is changed
const pixels = (width: number, height: number, scale: number) => `${Math.round(width * scale)}x${Math.round(height * scale)}`

const isCenterOn = (bounds: Bounds, display: Bounds) => {
    const x = bounds.x + bounds.width / 2
    const y = bounds.y + bounds.height / 2
    return x >= display.x && x < display.x + display.width && y >= display.y && y < display.y + display.height
}

// null: it is not connected (or can't be told apart from another one)
export function findScreen<T extends DisplayLike>(saved: Saved, displays: T[], taken: string[] = []): T | null {
    const info = saved.screenInfo
    const byId = displays.find((a) => a.id.toString() === saved.screen)

    // saved before the name was kept
    if (!info) return byId || (saved.bounds && displays.find((a) => isCenterOn(saved.bounds!, a.bounds))) || null

    const named = displays.filter((a) => (a.label || "") === info.label && !!a.internal === info.internal)
    const sameSize = named.filter((a) => pixels(a.bounds.width, a.bounds.height, a.scaleFactor || 1) === pixels(info.width, info.height, info.scaleFactor))
    // without a name only the size tells them apart
    const matches = sameSize.length || !info.label ? sameSize : named

    const own = matches.find((a) => a.id.toString() === saved.screen)
    if (own) return own

    const free = matches.filter((a) => !taken.includes(a.id.toString()))
    if (free.length === 1) return free[0]
    return free.find((a) => a.bounds.x === info.x && a.bounds.y === info.y) || null
}

export function placeOnScreen(saved: Saved & { bounds: Bounds }, display: DisplayLike): Bounds {
    const { bounds, screenInfo: info } = saved
    if (!info) return isCenterOn(bounds, display.bounds) ? bounds : { ...display.bounds }

    // made smaller than the screen on purpose
    if (bounds.width < info.width || bounds.height < info.height) {
        const x = bounds.x - info.x
        const y = bounds.y - info.y
        const isInside = x >= 0 && y >= 0 && x + bounds.width <= display.bounds.width && y + bounds.height <= display.bounds.height
        if (isInside) return { x: display.bounds.x + x, y: display.bounds.y + y, width: bounds.width, height: bounds.height }
    }
    return { ...display.bounds }
}
