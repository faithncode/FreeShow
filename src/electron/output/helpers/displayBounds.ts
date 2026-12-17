// An output remembers the display it was on. When displays are plugged in or out, its old coordinates can land on another display,
// so the saved display (if it is connected) is used again. Pure, so it can be tested.

type Bounds = { x: number; y: number; width: number; height: number }

const isCenterOn = (bounds: Bounds, display: Bounds) => {
    const x = bounds.x + bounds.width / 2
    const y = bounds.y + bounds.height / 2
    return x >= display.x && x < display.x + display.width && y >= display.y && y < display.y + display.height
}

// null: keep the bounds as they are
export function pickSavedDisplayBounds(displays: { id: number | string; bounds: Bounds }[], savedScreen: string | null | undefined, bounds: Bounds, isCoveringMain: (bounds: Bounds) => boolean): Bounds | null {
    if (!savedScreen) return null

    const saved = displays.find((display) => display.id.toString() === savedScreen)
    if (!saved) return null

    // still there (maybe a window smaller than the display)
    if (isCenterOn(bounds, saved.bounds)) return null
    if (isCoveringMain(saved.bounds)) return null

    return { ...saved.bounds }
}
