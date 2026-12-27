// Pictures for a Live Sermon file, made from the presentation

const WIDTH = 1920
const HEIGHT = 1080

async function getPixels(url: string, width = WIDTH, height = HEIGHT) {
    // from the data, as a canvas can not be read after drawing a file directly
    const bitmap = await createImageBitmap(await (await fetch(url)).blob())
    const canvas = document.createElement("canvas")
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext("2d", { willReadFrequently: true })!
    context.drawImage(bitmap, 0, 0, width, height)
    bitmap.close()
    return { canvas, context, data: context.getImageData(0, 0, width, height) }
}

const toData = (canvas: HTMLCanvasElement, type: string, quality?: number) => canvas.toDataURL(type, quality).split(",")[1]

// base64 of a full HD jpg
export async function getBackground(url: string) {
    return toData((await getPixels(url)).canvas, "image/jpeg", 0.92)
}

// what is different from the plain background, on transparent
export async function cutSubject(url: string, plainUrl: string): Promise<{ data: string; box: [number, number, number] } | null> {
    const [picture, plain] = await Promise.all([getPixels(url), getPixels(plainUrl)])
    const a = picture.data.data
    const b = plain.data.data
    const size = WIDTH * HEIGHT

    const alpha = new Float32Array(size)
    let covered = 0
    for (let p = 0; p < size; p++) {
        const i = p * 4
        const difference = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]))
        alpha[p] = Math.min(1, Math.max(0, (difference - 8) / 45))
        if (alpha[p] > 0.5) covered++
    }
    // nothing, or another picture
    if (covered < size * 0.002 || covered > size * 0.6) return null

    // parts of the subject can have the color of the background: only what can be reached from the edge is outside
    const outside = new Uint8Array(size)
    const queue: number[] = []
    for (let x = 0; x < WIDTH; x++) queue.push(x, size - WIDTH + x)
    for (let y = 0; y < HEIGHT; y++) queue.push(y * WIDTH, y * WIDTH + WIDTH - 1)
    while (queue.length) {
        const p = queue.pop()!
        if (outside[p] || alpha[p] > 0.55) continue
        outside[p] = 1
        const x = p % WIDTH
        if (x) queue.push(p - 1)
        if (x < WIDTH - 1) queue.push(p + 1)
        if (p >= WIDTH) queue.push(p - WIDTH)
        if (p < size - WIDTH) queue.push(p + WIDTH)
    }

    let left = WIDTH
    let top = HEIGHT
    let right = 0
    let bottom = 0
    for (let p = 0; p < size; p++) {
        if (!outside[p]) alpha[p] = 1
        const i = p * 4
        const part = alpha[p]
        // without the color of the background in the soft edge
        for (let c = 0; c < 3; c++) a[i + c] = part > 0.02 ? (a[i + c] - (1 - part) * b[i + c]) / part : 0
        a[i + 3] = part * 255
        if (part < 0.35) continue
        const x = p % WIDTH
        const y = Math.floor(p / WIDTH)
        left = Math.min(left, x)
        right = Math.max(right, x)
        top = Math.min(top, y)
        bottom = Math.max(bottom, y)
    }
    left = Math.max(0, left - 20)
    top = Math.max(0, top - 20)
    right = Math.min(WIDTH - 1, right + 20)
    bottom = Math.min(HEIGHT - 1, bottom + 14)

    picture.context.putImageData(picture.data, 0, 0)
    const cut = document.createElement("canvas")
    cut.width = right - left + 1
    cut.height = bottom - top + 1
    cut.getContext("2d")!.drawImage(picture.canvas, -left, -top)
    return { data: toData(cut, "image/png"), box: [left, top, cut.width] }
}

// the strongest color of the title lettering
export async function findAccent(urls: string[]): Promise<string> {
    const colors = new Map<number, { weight: number; sum: number[] }>()

    for (const url of urls) {
        const { data } = (await getPixels(url, 240, 135).catch(() => null))?.data || { data: new Uint8ClampedArray() }
        for (let i = 0; i < data.length; i += 4) {
            if (data[i + 3] < 200) continue
            const [r, g, b] = [data[i], data[i + 1], data[i + 2]]
            const strength = Math.max(r, g, b) - Math.min(r, g, b)
            if (strength < 60) continue
            const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5)
            const color = colors.get(key) || { weight: 0, sum: [0, 0, 0] }
            color.weight += strength
            ;[r, g, b].forEach((value, c) => (color.sum[c] += value * strength))
            colors.set(key, color)
        }
    }

    const best = [...colors.values()].sort((x, y) => y.weight - x.weight)[0]
    return best
        ? `#${best.sum
              .map((value) =>
                  Math.round(value / best.weight)
                      .toString(16)
                      .padStart(2, "0")
              )
              .join("")}`
        : ""
}
