// The colors of the animations, from the text color and the main color of a presentation
import { SERMON_COLORS } from "./sermonFile"

type Rgb = [number, number, number]
export type SermonColors = { [key in (typeof SERMON_COLORS)[number]]: string }

const toHex = (rgb: number[]) =>
    `#${rgb
        .map((a) =>
            Math.max(0, Math.min(255, Math.round(a)))
                .toString(16)
                .padStart(2, "0")
        )
        .join("")}`
const mix = (a: Rgb, b: Rgb, part: number) => a.map((value, i) => value + (b[i] - value) * part) as Rgb

function toRgb(color: string, other: Rgb): Rgb {
    const hex = color.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})(?:[0-9a-f]{2})?$/i)?.[1]
    if (hex) return (hex.length === 3 ? [...hex].map((a) => a + a) : hex.match(/../g)!).map((a) => parseInt(a, 16)) as Rgb
    const numbers = color.match(/^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i)
    return numbers ? (numbers.slice(1, 4).map(Number) as Rgb) : other
}

function getLight(rgb: Rgb) {
    const [r, g, b] = rgb.map((a) => (a / 255 <= 0.03928 ? a / 255 / 12.92 : ((a / 255 + 0.055) / 1.055) ** 2.4))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const compare = (a: Rgb, b: Rgb) => {
    const [high, low] = [getLight(a), getLight(b)].sort((x, y) => y - x)
    return (high + 0.05) / (low + 0.05)
}
export const getContrast = (a: string, b: string) => compare(toRgb(a, [0, 0, 0]), toRgb(b, [255, 255, 255]))

const BLACK: Rgb = [0, 0, 0]
const WHITE: Rgb = [255, 255, 255]

// moved towards black or white until it can be read
function readable(color: Rgb, paper: Rgb, target: Rgb, contrast = 4.6): Rgb {
    for (let part = 0; part <= 1; part += 0.05) {
        const mixed = mix(color, target, part)
        if (compare(mixed, paper) >= contrast) return mixed
    }
    return target
}

export function getSermonColors(inkColor: string, accentColor: string): SermonColors {
    const ink = toRgb(inkColor, [38, 28, 22])
    const accent = toRgb(accentColor, [176, 106, 22])
    const isDark = compare(ink, BLACK) > compare(ink, WHITE)

    const paper: Rgb = isDark ? [28, 28, 34] : [255, 250, 241]
    const target = isDark ? WHITE : BLACK
    const on = compare(accent, WHITE) >= 4 ? WHITE : compare(accent, BLACK) >= 4 ? ([22, 20, 18] as Rgb) : WHITE

    return {
        ink: toHex(ink),
        soft: toHex(readable(mix(ink, paper, 0.22), paper, target)),
        mute: toHex(readable(mix(ink, paper, 0.4), paper, target)),
        key: toHex(readable(accent, paper, target)),
        mark: `${toHex(mix(accent, WHITE, isDark ? 0.1 : 0.35))}${isDark ? "55" : "8c"}`,
        card: isDark ? "#101016b3" : "#fffaf1d9",
        line: toHex(isDark ? mix(paper, accent, 0.45) : mix(WHITE, accent, 0.4)),
        accent: toHex(accent),
        on: toHex(on),
        cream: toHex(paper)
    }
}
