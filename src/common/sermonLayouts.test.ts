import { describe, expect, it } from "vitest"
import { getAtemBox, getCameraBox, getLayoutOrder, getLayoutState, getSermonLayout, SERMON_LAYOUTS, type SermonLayoutId } from "./sermonLayouts"

const ids = Object.keys(SERMON_LAYOUTS) as SermonLayoutId[]

// where a switcher draws a SuperSource box, in pixels
function draw(box: ReturnType<typeof getAtemBox>) {
    const size = box.size / 1000
    const unit = 60 * size
    const left = 960 + (box.x / 100) * 60 - 960 * size + (box.cropLeft / 1000) * unit
    const top = 540 - (box.y / 100) * 60 - 540 * size + (box.cropTop / 1000) * unit
    return { left, top, width: 1920 * size - ((box.cropLeft + box.cropRight) / 1000) * unit, height: 1080 * size - ((box.cropTop + box.cropBottom) / 1000) * unit }
}

describe("sermon layouts", () => {
    it("the switcher box is where the page leaves room for the camera", () => {
        for (const id of ids) {
            const { camera } = getSermonLayout(id)
            if (!camera) continue
            const drawn = draw(getAtemBox(camera))
            const page = getCameraBox(camera)
            for (const key of ["left", "top", "width", "height"] as const) expect(Math.abs(drawn[key] - page[key]), `${id} ${key}`).toBeLessThan(1)
        }
    })

    it("the camera never covers the text, the title or the subject, and all is inside the picture", () => {
        for (const id of ids) {
            const { camera, text, title, subject } = getSermonLayout(id)
            if (!camera) continue
            const box = getCameraBox(camera)
            expect(box.left >= 0 && box.top >= 0 && box.left + box.width <= 1921 && box.top + box.height <= 1081, id).toBe(true)
            const places = [text, title && [...title, title[2] * 0.22], subject && [...subject, subject[2] * 0.7]].filter(Boolean) as number[][]
            for (const [x, y, w, h] of places) expect(x < box.left + box.width - 1 && x + w > box.left + 1 && y < box.top + box.height - 1 && y + h > box.top + 1, `${id} ${x},${y}`).toBe(false)
        }
    })

    it("tries the choice, the planned layout, and then those with most room", () => {
        expect(getLayoutOrder(undefined, "half")).toEqual(["text"])
        expect(getLayoutOrder("auto", "half")).toEqual(["half", "side", "text"])
        expect(getLayoutOrder("auto", "unknown")).toEqual(["side", "text"])
        expect(getLayoutOrder("halfL", "side")).toEqual(["halfL", "side", "text"])
    })

    it("has no camera when nothing is shown, or a title slide is", () => {
        expect(getLayoutState("camera", null)).toMatchObject({ active: false, camera: null, atem: null })
        expect(getLayoutState("camera", "art")).toMatchObject({ active: true, camera: null, atem: null })
        expect(getLayoutState("camera", "side")).toMatchObject({ active: true, camera: { camera: 1 }, atem: { size: 600 } })
    })
})
