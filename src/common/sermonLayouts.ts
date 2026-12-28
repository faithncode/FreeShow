// Camera layouts of the Live Sermon animations, on a 1920x1080 picture.
// FreeShow draws the page around the camera, the switcher puts the camera in its box (see getSermonLayoutState in the API).

export type SermonCamera = {
    camera: number // 1 speaker, 2 whole church, 3 stage, 4 both speakers
    from: [number, number, number, number] // the part of the camera picture that is used: left, top, right, bottom
    scale: number
    left: number
    top: number
}
type Box = [number, number, number]
// plain: only the camera, the slide goes away
export type SermonLayout = { name: string; plain?: boolean; camera?: SermonCamera; text?: [number, number, number, number]; title?: Box; subject?: Box }

const under = { title: [75, 858, 800] as Box, subject: [1520, 822, 360] as Box }
const right = { text: [34, 59, 1347, 965] as [number, number, number, number], title: [1420, 646, 460] as Box, subject: [1431, 735, 483] as Box }
const only = (camera: number): SermonLayout => ({ name: `Camera ${camera} only`, plain: true, camera: { camera, from: [0, 0, 1920, 1080], scale: 1, left: 0, top: 0 } })

// "text" has no camera and uses the places in the sermon file
export const SERMON_LAYOUTS = {
    text: { name: "No camera" },
    side: { name: "Close-up right", camera: { camera: 1, from: [740, 0, 1507, 815], scale: 0.6, left: 1420, top: 145 }, ...right },
    stand: { name: "Waist-up right", camera: { camera: 3, from: [900, 60, 1360, 549], scale: 1, left: 1420, top: 145 }, ...right },
    sideL: { name: "Close-up left", camera: { camera: 4, from: [918, 90, 1776, 1000], scale: 0.54, left: 40, top: 60 }, text: [539, 135, 1347, 910], title: [42, 572, 460], subject: [30, 668, 483] },
    half: { name: "Big right", camera: { camera: 1, from: [680, 0, 1560, 815], scale: 1, left: 1040, top: 0 }, text: [55, 45, 935, 990], title: [1055, 893, 470], subject: [1545, 822, 360] },
    halfL: { name: "Big left", camera: { camera: 4, from: [918, 60, 1798, 875], scale: 1, left: 0, top: 0 }, text: [930, 45, 935, 990], title: [40, 893, 470], subject: [510, 822, 360] },
    line: { name: "Both speakers and one line", camera: { camera: 4, from: [0, 0, 1920, 1080], scale: 0.72, left: 75, top: 30 }, text: [75, 828, 1770, 230], title: [1492, 700, 390], subject: [1497, 415, 390] },
    full: { name: "Speaker", camera: { camera: 1, from: [0, 0, 1920, 815], scale: 1, left: 0, top: 0 }, ...under },
    stage: { name: "Both on stage", camera: { camera: 3, from: [0, 60, 1920, 875], scale: 1, left: 0, top: 0 }, ...under },
    cam1: only(1),
    cam2: only(2),
    cam3: only(3),
    cam4: only(4),
    wide: { name: "Whole church", camera: { camera: 2, from: [0, 90, 1920, 905], scale: 1, left: 0, top: 0 }, ...under }
} satisfies { [id: string]: SermonLayout }

export type SermonLayoutId = keyof typeof SERMON_LAYOUTS
export type SermonLayoutChoice = SermonLayoutId | "auto"

export const SERMON_MODES = ["normal", "animated", "camera"] as const
export type SermonMode = (typeof SERMON_MODES)[number]

export const isSermonLayout = (id: unknown): id is SermonLayoutId => typeof id === "string" && Object.prototype.hasOwnProperty.call(SERMON_LAYOUTS, id)
export const getSermonLayout = (id: SermonLayoutId): SermonLayout => SERMON_LAYOUTS[id]

export const isTextLayout = (id: SermonLayoutId) => id === "text" || !!getSermonLayout(id).text

// the first layout with room for the text is used
export function getLayoutOrder(choice: SermonLayoutChoice | undefined, planned: string | undefined): SermonLayoutId[] {
    if (!choice || choice === "text") return ["text"]
    return [...new Set([choice, planned, "side", "text"].filter(isSermonLayout))]
}

export function getCameraBox({ from, scale, left, top }: SermonCamera) {
    return { left, top, width: (from[2] - from[0]) * scale, height: (from[3] - from[1]) * scale }
}

// The camera, its frame, the words and the pictures all move with this time, and slow at both ends (cubic)
export const SERMON_MOVE = 0.9

// how far a camera is from just outside the picture, on the side it is nearest to
export const getWayOut = ({ left, width }: { left: number; width: number }) => (left + width / 2 < 960 ? -(left + width + 40) : 1920 - left + 60)

// SuperSource box in the whole numbers used by ATEM switchers: position x100, size x1000, crop x1000. The picture is 32 x 18 units.
export function getAtemBox({ from, scale, left, top }: SermonCamera) {
    const centerX = left - from[0] * scale + 960 * scale
    const centerY = top - from[1] * scale + 540 * scale
    const crops = { cropLeft: Math.round((from[0] / 60) * 1000), cropTop: Math.round((from[1] / 60) * 1000), cropRight: Math.round(((1920 - from[2]) / 60) * 1000), cropBottom: Math.round(((1080 - from[3]) / 60) * 1000) }

    return { size: Math.round(scale * 1000), x: Math.round(((centerX - 960) / 60) * 100), y: Math.round(((540 - centerY) / 60) * 100), cropped: Object.values(crops).some(Boolean), ...crops }
}

export type SermonLayoutState = {
    mode: SermonMode
    active: boolean // the animations are shown
    layout: SermonLayoutId | "art" | null // what is shown now
    camera: (ReturnType<typeof getCameraBox> & { camera: number }) | null
    atem: ReturnType<typeof getAtemBox> | null
    take?: string // changes each time a slide is chosen, only for the ATEM link
}

export function getLayoutState(mode: SermonMode, shown: SermonLayoutState["layout"]): SermonLayoutState {
    const camera = isSermonLayout(shown) ? getSermonLayout(shown).camera : undefined
    return { mode, active: !!shown, layout: shown, camera: camera ? { camera: camera.camera, ...getCameraBox(camera) } : null, atem: camera ? getAtemBox(camera) : null }
}
